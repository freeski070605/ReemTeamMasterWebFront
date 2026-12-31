import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Crown, Trophy, Users, Ticket, CalendarDays, RefreshCw, CheckCircle2 } from 'lucide-react';
import { toast } from 'react-toastify';
import client from '../api/client';
import { Button } from '../components/ui/Button';
import { Loader } from '../components/ui/Loader';
import { useAuthStore } from '../store/authStore';
import { Contest, Table, TournamentTicket } from '../types/game';
import {
  getContestDisplayName,
  getContestStatusLabel,
} from '../branding/modeCopy';

const getContestPayouts = (contest: Contest) => {
  const payoutRules = [...(contest.payoutStructure ?? [])]
    .filter((rule) => rule.amount > 0)
    .sort((a, b) => a.rank - b.rank);
  if (!payoutRules.length) return [{ rank: 1, amount: contest.prizePool }];

  const payouts = new Map<number, number>();
  let remaining = contest.prizePool;
  for (const rule of payoutRules) {
    const amount = Math.min(remaining, Math.round(rule.amount * 100) / 100);
    if (amount <= 0) continue;
    payouts.set(rule.rank, (payouts.get(rule.rank) ?? 0) + amount);
    remaining = Math.round((remaining - amount) * 100) / 100;
  }
  if (remaining > 0) payouts.set(1, (payouts.get(1) ?? 0) + remaining);
  const payoutRows: Array<{ rank: number; amount: number }> = [];
  payouts.forEach((amount, rank) => payoutRows.push({ rank, amount }));
  return payoutRows.sort((a, b) => a.rank - b.rank);
};

const ContestLobby: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuthStore();

  const stakeParam = Number(searchParams.get('stake'));
  const initialStakeFilter = Number.isFinite(stakeParam) && stakeParam > 0 ? stakeParam : 'all';

  const [contests, setContests] = useState<Contest[]>([]);
  const [tickets, setTickets] = useState<TournamentTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [joiningContestId, setJoiningContestId] = useState<string | null>(null);
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [stakeFilter, setStakeFilter] = useState<number | 'all'>(initialStakeFilter);
  const [selectedTicketByContest, setSelectedTicketByContest] = useState<Record<string, string>>({});
  const lobbyRequestId = useRef(0);
  const lastAutoRefreshAt = useRef(0);
  const currentUserId = user?._id ?? null;

  const getParticipantCount = (contest: Contest): number => {
    return Array.isArray(contest.participants) ? contest.participants.length : 0;
  };

  const isContestFull = (contest: Contest): boolean => {
    return getParticipantCount(contest) >= contest.playerCount;
  };

  const isUserJoined = (contest: Contest): boolean => {
    if (!currentUserId) {
      return false;
    }
    return (contest.participants ?? []).some((participantId) => participantId === currentUserId);
  };

  const availableTickets = useMemo(() => {
    const now = Date.now();
    return tickets
      .filter((ticket) => !ticket.used && ticket.targetMode === 'USD_CONTEST')
      .filter((ticket) => new Date(ticket.expiresAt).getTime() > now)
      .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());
  }, [tickets]);

  const filteredContests = useMemo(() => {
    return contests
      .filter((contest) => contest.mode === 'USD_CONTEST')
      .filter((contest) => {
        const joined = currentUserId
          ? (contest.participants ?? []).some((participantId) => participantId === currentUserId)
          : false;
        if (joinedOnly && !joined) return false;
        if (joined) {
          return contest.status === 'open' || contest.status === 'locked' || contest.status === 'in-progress';
        }
        return contest.status === 'open';
      })
      .filter((contest) => (stakeFilter === 'all' ? true : contest.entryFee === stakeFilter))
      .sort((a, b) => {
        if (a.entryFee !== b.entryFee) return a.entryFee - b.entryFee;
        return getParticipantCount(b) - getParticipantCount(a);
      });
  }, [contests, stakeFilter, currentUserId, joinedOnly]);

  const stakeOptions = useMemo(() => {
    return Array.from(new Set(contests.map((contest) => contest.entryFee))).sort((a, b) => a - b);
  }, [contests]);

  const getPreferredTicketId = (contestId: string): string => {
    const selected = selectedTicketByContest[contestId];
    if (selected && availableTickets.some((ticket) => ticket._id === selected)) {
      return selected;
    }
    return availableTickets[0]?._id ?? '';
  };

  const fetchLobbyData = useCallback(async (backgroundRefresh = false) => {
    const requestId = ++lobbyRequestId.current;
    try {
      if (!backgroundRefresh) setLoading(true);
      setError('');

      const [contestResponse, ticketResponse] = await Promise.all([
        client.get<Contest[]>('/contests'),
        client.get<TournamentTicket[]>('/tickets/my'),
      ]);

      if (requestId !== lobbyRequestId.current) return;
      const contestData = Array.isArray(contestResponse.data) ? contestResponse.data : [];
      setContests(contestData.filter((contest) => contest.mode === 'USD_CONTEST'));
      setTickets(Array.isArray(ticketResponse.data) ? ticketResponse.data : []);
    } catch (err: any) {
      if (requestId !== lobbyRequestId.current) return;
      setError(err?.response?.data?.message || 'Could not load Cash Crown tournaments.');
      setContests([]);
      setTickets([]);
    } finally {
      if (requestId === lobbyRequestId.current) setLoading(false);
    }
  }, []);

  const resolveTableForContest = async (contest: Contest): Promise<string> => {
    const tableResponse = await client.get<Table[]>('/tables');
    const allTables = Array.isArray(tableResponse.data) ? tableResponse.data : [];

    const candidates = allTables
      .filter((table) => table.mode === 'USD_CONTEST')
      .filter((table) => table.stake === contest.entryFee)
      .filter((table) => table.currentPlayerCount < table.maxPlayers)
      .filter((table) => !table.activeContestId || table.activeContestId === contest.contestId)
      .sort((a, b) => {
        const aBound = a.activeContestId === contest.contestId ? 1 : 0;
        const bBound = b.activeContestId === contest.contestId ? 1 : 0;
        if (aBound !== bBound) return bBound - aBound;
        if (a.status !== b.status) return a.status === 'waiting' ? -1 : 1;
        return b.currentPlayerCount - a.currentPlayerCount;
      });

    if (candidates.length === 0) {
      throw new Error('No joinable Cash Crown tournament table is open for this tier.');
    }

    return candidates[0]._id;
  };

  const handleContestJoin = async (contest: Contest, joinMethod: 'usd' | 'ticket') => {
    if (!user?._id) {
      toast.error('Sign in to join Cash Crown tournaments.');
      return;
    }

    try {
      setJoiningContestId(contest.contestId);
      let activeContest = contest;
      const alreadyJoined = isUserJoined(contest);

      if (!alreadyJoined) {
        if (isContestFull(contest)) {
          throw new Error('This Cash Crown tournament is already full.');
        }

        if (joinMethod === 'ticket') {
          const ticketId = getPreferredTicketId(contest.contestId);
          if (!ticketId) {
            throw new Error('No eligible ticket is available for this Cash Crown tournament.');
          }

          const response = await client.post(`/contests/${contest.contestId}/join`, {
            joinMethod: 'ticket',
            ticketId,
          });

          activeContest = response.data?.contest ?? activeContest;
          setTickets((prev) => prev.filter((ticket) => ticket._id !== ticketId));
        } else {
          const response = await client.post(`/contests/${contest.contestId}/join`, {
            joinMethod: 'usd',
          });
          activeContest = response.data?.contest ?? activeContest;
        }

        setContests((prev) =>
          prev.map((current) =>
            current.contestId === activeContest.contestId ? activeContest : current
          )
        );
      }

      const tableId = await resolveTableForContest(activeContest);
      navigate(`/game/${tableId}?contestId=${encodeURIComponent(activeContest.contestId)}`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not join this Cash Crown tournament.');
    } finally {
      setJoiningContestId(null);
    }
  };

  const getStatusClasses = (status: Contest['status']): string => {
    if (status === 'open') {
      return 'bg-emerald-500/20 text-emerald-200';
    }
    if (status === 'locked') {
      return 'bg-amber-500/20 text-amber-100';
    }
    if (status === 'in-progress') {
      return 'bg-sky-500/20 text-sky-100';
    }
    return 'bg-white/10 text-white/70';
  };

  useEffect(() => {
    void fetchLobbyData();
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastAutoRefreshAt.current < 750) return;
      lastAutoRefreshAt.current = Date.now();
      void fetchLobbyData(true);
    };
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      lobbyRequestId.current += 1;
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [fetchLobbyData]);

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rt-panel-strong rounded-2xl p-8 text-center text-red-300">
        <h1 className="rt-page-title text-2xl">Cash Crown unavailable</h1>
        <p className="my-4" role="alert">{error}</p>
        <Button onClick={() => void fetchLobbyData()}>Try again</Button>
      </div>
    );
  }

  const featuredContest = filteredContests.find((contest) => contest.status === 'open' && !isContestFull(contest));
  const usd = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

  return (
    <div className="rt-tournaments mx-auto max-w-7xl space-y-6">
      <header className="rt-landscape-compact-card rt-panel-strong relative overflow-hidden rounded-3xl border border-amber-300/30 bg-gradient-to-br from-amber-950/70 via-black/40 to-black/70 p-6 md:p-9">
        <Crown aria-hidden="true" className="absolute right-6 top-6 h-24 w-24 text-amber-300/10 md:h-40 md:w-40" />
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-200"><Crown className="h-4 w-4" /> Cash Crown Tournament Lobby</div>
        <h1 className="mt-2 text-4xl rt-page-title font-semibold">Join Cash Crown Tournaments</h1>
        <p className="mt-2 text-white/65">
          Compete against human players for USD prizes in Cash Crown tournaments. Register with a USD buy-in
          or redeem an eligible RTC Satellite ticket. Prizes depend on your finishing position.
        </p>
        <p className="mt-2 text-sm text-white/65">Entry fees are at risk, and prizes are never guaranteed.</p>
        <div className="mt-5">
          <Button variant="secondary" onClick={() => navigate('/tables')}>
            Back to Cribs
          </Button>
        </div>
      </header>

      <details className="rt-panel-strong rounded-2xl p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold text-amber-100">How Cash Crown works &amp; tournament rules</summary>
        <div className="mt-4 grid gap-4 border-t border-white/10 pt-4 text-sm text-white/70 md:grid-cols-2">
          <div>
            <h2 className="mb-1 font-semibold text-white">Buy-ins, fees and prizes</h2>
            <p>USD entry is charged to your USD wallet. The fixed prize pool is the buy-in multiplied by the tournament's registration capacity, minus its configured platform fee. Payouts follow the tournament's configured finishing-position rules. If no payout structure is set, first place receives the pool. Any undistributed remainder also goes to first place.</p>
          </div>
          <div>
            <h2 className="mb-1 font-semibold text-white">Registration and start</h2>
            <p>Each tournament has a set capacity. Registration locks when all seats are filled. Gameplay begins with the full field of registered human players at the table, with no AI opponents.</p>
          </div>
          <div>
            <h2 className="mb-1 font-semibold text-white">RTC Satellite tickets</h2>
            <p>Finish first in an RTC Satellite to earn a Cash Crown entry ticket. Your eligible ticket can be redeemed in place of the USD buy-in for an open tournament with room. Tickets belong to the earning player, expire seven days after issuance and can be redeemed once, unless restored after cancellation. RTC cannot be converted directly to USD.</p>
          </div>
          <div>
            <h2 className="mb-1 font-semibold text-white">Prize credits and withdrawals</h2>
            <p>Cash prizes are credited to your USD wallet after tournament settlement. You can submit a withdrawal request through your <Link className="text-amber-100 underline underline-offset-4" to="/account#wallet">account wallet</Link>, subject to manual review.</p>
          </div>
          <div className="md:col-span-2">
            <h2 className="mb-1 font-semibold text-white">Cancellation and refunds</h2>
            <p>If a tournament is canceled and refunded by an administrator, paid buy-ins are returned to the USD wallet and redeemed tickets are restored with their original expiration date. Completed tournaments cannot be automatically refunded.</p>
          </div>
        </div>
      </details>

      {featuredContest && (
        <section className="rt-panel-strong rounded-3xl border border-amber-300/30 bg-gradient-to-r from-amber-900/30 to-transparent p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-amber-200"><Trophy className="h-4 w-4" /> Featured open tournament</div>
              <h2 className="mt-2 text-2xl rt-page-title">{getContestDisplayName(featuredContest.contestId)}</h2>
              <p className="mt-2 text-sm text-white/70">{usd(featuredContest.entryFee)} USD buy-in | {getParticipantCount(featuredContest)}/{featuredContest.playerCount} registered</p>
            </div>
            <div>
              <div className="text-xs uppercase tracking-widest text-amber-100/70">Prize pool | USD</div>
              <div className="mt-1 text-3xl font-bold text-amber-200">{usd(featuredContest.prizePool)}</div>
              <a href="#featured-cash-crown" className="mt-2 inline-flex min-h-[44px] items-center text-sm font-semibold text-amber-100 underline lg:min-h-0">View entry options</a>
            </div>
          </div>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rt-landscape-compact-card rt-glass rounded-2xl p-4">
          <div className="text-xs uppercase tracking-[0.2em] text-white/50"><Users className="mb-2 h-5 w-5 text-amber-200" /> Matching tournaments</div>
          <div className="mt-2 text-3xl rt-page-title">{filteredContests.length}</div>
        </div>
        <div className="rt-landscape-compact-card rt-glass rounded-2xl p-4">
          <div className="text-xs uppercase tracking-[0.2em] text-white/50"><Ticket className="mb-2 h-5 w-5 text-amber-200" /> Redeemable Tickets</div>
          <div className="mt-2 text-3xl rt-page-title">{availableTickets.length}</div>
        </div>
        <div className="rt-landscape-compact-card rt-glass rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs uppercase tracking-[0.2em] text-white/50">Sync</div>
          <Button size="sm" variant="secondary" disabled={loading} aria-busy={loading} onClick={() => void fetchLobbyData()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh Tournaments
          </Button>
        </div>
      </section>

      <section className="rt-landscape-compact-card rt-panel-strong rounded-2xl p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={stakeFilter === 'all' ? 'primary' : 'secondary'}
            onClick={() => setStakeFilter('all')}
          >
            All Buy-Ins
          </Button>
          <label className="rt-check"><input type="checkbox" checked={joinedOnly} onChange={event => setJoinedOnly(event.target.checked)} />My registrations</label>
          {stakeOptions.map((stake) => (
            <Button
              key={stake}
              size="sm"
              variant={stakeFilter === stake ? 'primary' : 'secondary'}
              onClick={() => setStakeFilter(stake)}
            >
              ${stake} Tournament
            </Button>
          ))}
        </div>
      </section>

      {filteredContests.length === 0 ? (
        <div className="rt-panel-strong rounded-2xl p-8 text-center text-white/70">
          <Trophy className="mx-auto mb-3 h-9 w-9 text-amber-200/70" />
          <h2 className="rt-page-title text-xl">{contests.length === 0 ? 'No tournaments available' : 'No matching tournaments'}</h2>
          <p className="mt-2">Check back for new Cash Crown registrations or adjust your filters.</p>
          <Button className="mt-4" variant="secondary" onClick={() => { setStakeFilter('all'); setJoinedOnly(false); }}>Clear filters</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredContests.map((contest) => {
            const participantCount = getParticipantCount(contest);
            const contestFull = isContestFull(contest);
            const joined = isUserJoined(contest);
            const joining = joiningContestId === contest.contestId;
            const preferredTicketId = getPreferredTicketId(contest.contestId);

            return (
              <article key={contest.contestId} id={featuredContest?.contestId === contest.contestId ? "featured-cash-crown" : undefined} className="rt-landscape-compact-card rt-panel-strong flex flex-col rounded-3xl border border-white/10 p-5 scroll-mt-6">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-2 sm:flex-nowrap">
                  <div>
                    <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-amber-200"><Crown className="h-4 w-4" /> Cash Crown</div>
                    <h2 className="mt-1 text-xl rt-page-title">{getContestDisplayName(contest.contestId)}</h2>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusClasses(contest.status)}`}>
                    {contest.status === "open" && contestFull ? "Full" : getContestStatusLabel(contest.status)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm mb-5">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-white/50 text-xs uppercase tracking-[0.14em]">Buy-In</div>
                    <div className="mt-1 text-white rt-page-title text-lg">{usd(contest.entryFee)} <span className="text-xs text-white/60">USD</span></div>
                  </div>
                  <div className="rounded-xl border border-amber-300/20 bg-amber-500/10 p-3">
                    <div className="text-amber-100/70 text-xs uppercase tracking-[0.14em]">Prize Pool</div>
                    <div className="mt-1 text-amber-200 text-xl font-bold">{usd(contest.prizePool)} <span className="text-xs">USD</span></div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-white/50 text-xs uppercase tracking-[0.14em]">Platform fee</div>
                    <div className="mt-1 text-white rt-page-title text-lg">{usd(contest.platformFee)} <span className="text-xs text-white/60">USD</span></div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3 col-span-2">
                    <div className="text-white/50 text-xs uppercase tracking-[0.14em]">Registration</div>
                    <div className="mt-1 text-white rt-page-title text-lg">
                      {participantCount}/{contest.playerCount}
                    </div>
                    <progress aria-label="Registered seats" className="rt-seat-progress" value={participantCount} max={contest.playerCount || 1} />
                    <p className="mt-2 text-xs text-white/60">{Math.max(0, contest.playerCount - participantCount)} seats remaining</p>
                    {joined && (
                      <div className="mt-2 text-xs text-emerald-300"><CheckCircle2 className="mr-1 inline h-4 w-4" /> You are registered.</div>
                    )}
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3 col-span-2">
                    <div className="text-white/50 text-xs uppercase tracking-[0.14em]">Payout structure | USD</div>
                    <div className="mt-2 space-y-1 text-sm text-white/80">
                      {getContestPayouts(contest).map((rule) => (
                        <div key={rule.rank}>Rank {rule.rank}: {usd(rule.amount)}</div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mb-4 flex items-center gap-2 text-xs text-white/60"><CalendarDays className="h-4 w-4 shrink-0" /> Schedule unavailable</div>
                {!joined && <div className="mb-3 text-xs text-white/70">{!currentUserId ? 'Sign in required' : contestFull ? 'Registration full' : availableTickets.length ? 'USD or eligible ticket entry' : 'USD entry | no eligible tickets'}</div>}
                <div className="mt-auto space-y-3">
                  <Button
                    className="w-full"
                    disabled={joining || (!joined && contestFull)}
                    aria-busy={joining}
                    onClick={() => void handleContestJoin(contest, 'usd')}
                  >
                    {joining ? 'Joining...' : joined ? 'Enter Tournament Table' : contestFull ? 'Tournament Full' : 'Buy In with USD'}
                  </Button>

                  {!joined && (
                    <>
                      <select
                        className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-300"
                        aria-label="Tournament entry ticket"
                        value={preferredTicketId}
                        onChange={(event) => {
                          const nextTicketId = event.target.value;
                          setSelectedTicketByContest((prev) => ({
                            ...prev,
                            [contest.contestId]: nextTicketId,
                          }));
                        }}
                        disabled={joining || availableTickets.length === 0}
                      >
                        <option value="">
                          {availableTickets.length === 0 ? 'No eligible tickets' : 'Pick a ticket to redeem'}
                        </option>
                        {availableTickets.map((ticket) => (
                          <option key={ticket._id} value={ticket._id}>
                            {`${ticket._id.slice(-6)} | expires ${new Date(ticket.expiresAt).toLocaleDateString()}`}
                          </option>
                        ))}
                      </select>

                      <Button
                        className="w-full"
                        variant="secondary"
                        disabled={joining || contestFull || !preferredTicketId}
                        onClick={() => void handleContestJoin(contest, 'ticket')}
                      >
                        Redeem Ticket
                      </Button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {contests.some(contest => isUserJoined(contest) && contest.status === 'completed') && (
        <section className="rt-panel-strong rounded-2xl p-5">
          <h2 className="rt-page-title text-2xl"><Trophy className="mr-2 inline h-6 w-6 text-amber-200" /> Completed tournaments</h2>
          {contests.filter(contest => isUserJoined(contest) && contest.status === 'completed').map(contest =>
            <div key={contest.contestId} className="rt-record-row">
              <span>{getContestDisplayName(contest.contestId)}</span>
              <span>{getParticipantCount(contest)} entrants | {usd(contest.prizePool)} USD pool</span>
            </div>)}
          <Link to="/account#activity" className="mt-3 inline-block underline">Review wallet activity</Link>
        </section>
      )}
    </div>
  );
};

export default ContestLobby;
