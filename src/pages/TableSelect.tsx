import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Lock, Shield, Sparkles, Users, Search, Plus, RefreshCw, ArrowRight } from 'lucide-react';
import { toast } from 'react-toastify';
import client from '../api/client';
import { adminApi, AdminTable } from '../api/admin';
import { ANALYTICS_EVENTS } from '../analytics/events';
import { trackEvent } from '../api/analytics';
import { createInvite } from '../api/invites';
import { getLobbyActivationState, LobbyActivationState } from '../api/lobby';
import { createPrivateTable, getMyPrivateTables, ManagedPrivateTable, quickSeat } from '../api/tables';
import { createVipCheckout } from '../api/vip';
import { getStakeDisplay, getTableDisplayName } from '../branding/modeCopy';
import { LobbyCribCard } from '../components/activation/LobbyCribCard';
import { CrewCribSummary } from '../components/cribs/CrewCribSummary';
import { Button } from '../components/ui/Button';
import { Loader } from '../components/ui/Loader';
import { Modal } from '../components/ui/Modal';
import { useAuthStore } from '../store/authStore';
import { Table } from '../types/game';
import { roleAtLeast } from '../types/roles';
import { getCribIdentity } from '../utils/cribIdentity';
import { tableToCrewCrib } from '../utils/crewCribs';
import { getFillFirstCribIds, hasOpenCribSeat, isFillFirstPublicCrib } from '../utils/lobbyExperience';
import { buildGamePath } from '../utils/gamePath';
import { EVENT_CONFIGS } from '../utils/reemEvents';

type PrivateTableMode = 'FREE_RTC_TABLE' | 'PRIVATE_USD_TABLE';

const RTC_STAKES = [1, 5, 10, 25, 50];
const USD_STAKES = [5, 10, 20, 50, 100];
const EVENT_SLUG_BY_TYPE = {
  quick_smoke: 'quick-smoke-late-table',
  friday_night_reem: 'friday-night-reem',
  crown_room: 'crown-room-invite',
} as const;

const TableSelect: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshVipStatus } = useAuthStore();
  const isAdmin = !!user?.role && roleAtLeast(user.role, 'admin');

  const [tables, setTables] = useState<Table[]>([]);
  const [launchpad, setLaunchpad] = useState<LobbyActivationState | null>(null);
  const [admissionLoading, setAdmissionLoading] = useState(true);
  const [admissionUser, setAdmissionUser] = useState<string | undefined>();
  const launchpadRequest = useRef(0);
  const invalidateLaunchpad = useCallback(() => { ++launchpadRequest.current; }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quickSeatLoading, setQuickSeatLoading] = useState(false);
  const quickSeatRequest = useRef<symbol | null>(null);
  useEffect(() => () => { quickSeatRequest.current = null; }, []);
  const [inviteLink, setInviteLink] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [vipOpen, setVipOpen] = useState(false);
  const [vipLoading, setVipLoading] = useState(false);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privateMode, setPrivateMode] = useState<PrivateTableMode>('FREE_RTC_TABLE');
  const [privateStake, setPrivateStake] = useState(1);
  const [privateMaxPlayers, setPrivateMaxPlayers] = useState(4);
  const [privateHostNote, setPrivateHostNote] = useState('');
  const [privateLoading, setPrivateLoading] = useState(false);
  const [myPrivateTables, setMyPrivateTables] = useState<ManagedPrivateTable[]>([]);
  const [privateManagerOpen, setPrivateManagerOpen] = useState(false);
  const [privateManagerLoading, setPrivateManagerLoading] = useState(false);
  const [promoTable, setPromoTable] = useState<AdminTable | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoRevealAll, setPromoRevealAll] = useState(false);
  const [promoCleanRecording, setPromoCleanRecording] = useState(false);
  const [promoActionDelayMs, setPromoActionDelayMs] = useState(1800);

  const fetchTables = useCallback(async () => {
    try {
      const response = await client.get<Table[]>('/tables');
      setTables(
        [...response.data].sort((a, b) => {
          if (a.stake !== b.stake) return a.stake - b.stake;
          return b.currentPlayerCount - a.currentPlayerCount;
        })
      );
      setError('');
    } catch (err) {
      console.error(err);
      setError('Could not load crib tables. Try again.');
    }
  }, []);

  const fetchLaunchpad = useCallback(async () => {
    const request = ++launchpadRequest.current;
    setAdmissionLoading(true);
    try {
      const state = await getLobbyActivationState();
      if (request === launchpadRequest.current) {
        setLaunchpad(state);
        setAdmissionUser(user?._id);
      }
    } catch (err) {
      console.error(err);
      if (request === launchpadRequest.current) setLaunchpad(null);
    } finally {
      if (request === launchpadRequest.current) setAdmissionLoading(false);
    }
  }, [user?._id]);

  const fetchPrivateTables = useCallback(async () => {
    if (!user?._id) {
      setMyPrivateTables([]);
      return;
    }
    setPrivateManagerLoading(true);
    try {
      setMyPrivateTables(await getMyPrivateTables());
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not load your private tables.');
    } finally {
      setPrivateManagerLoading(false);
    }
  }, [user?._id]);

  const fetchPromoTable = useCallback(async () => {
    if (!isAdmin) {
      setPromoTable(null);
      return;
    }
    try {
      const table = await adminApi.getPromoTable();
      setPromoTable(table);
    } catch {
      setPromoTable(null);
    }
  }, [isAdmin]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      await Promise.all([fetchTables(), fetchLaunchpad(), fetchPromoTable()]);
      setLoading(false);
    };
    void load();
    void trackEvent('lobby_view', { source: 'tables' });
    const refresh = window.setInterval(() => { void fetchTables(); void fetchLaunchpad(); }, 10000);
    const refreshBalance = () => { void fetchLaunchpad(); };
    window.addEventListener('wallet-balance-refresh', refreshBalance);
    return () => {
      invalidateLaunchpad();
      window.clearInterval(refresh);
      window.removeEventListener('wallet-balance-refresh', refreshBalance);
    };
  }, [fetchLaunchpad, fetchPromoTable, fetchTables, invalidateLaunchpad]);

  useEffect(() => {
    if (user?._id) {
      void fetchPrivateTables();
    }
  }, [fetchPrivateTables, user?._id]);

  const rtcTables = useMemo(() => tables.filter((table) => table.mode !== 'USD_CONTEST'), [tables]);
  const preferredCribIds = useMemo(() => getFillFirstCribIds(rtcTables), [rtcTables]);
  const visibleTables = useMemo(() => rtcTables.filter(table => !isFillFirstPublicCrib(table) ||
    table.currentPlayerCount > 0 || table.status === 'in-game' || preferredCribIds.has(table._id)), [rtcTables, preferredCribIds]);
  const admissionFor = (table: Table) => {
    const admission = user?._id && admissionUser === user._id ? launchpad?.rtcAdmission?.[table._id] : undefined;
    return admission?.stakeTier === table.stake && admission.mode === (table.mode ?? 'FREE_RTC_TABLE') ? admission : undefined;
  };
  const canJoin = (table: Table) => hasOpenCribSeat(table) &&
    (!isFillFirstPublicCrib(table) || preferredCribIds.has(table._id));
  const canReconnect = (table: Table) => Boolean(user?._id && table.players?.some(player => !player.isAI && player.userId === user._id));
  const [availability, setAvailability] = useState('all');
  const [stakeChoice, setStakeChoice] = useState('all');
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState('all');
  const stakeChoices = useMemo(() => Array.from(new Map(rtcTables.map(table => {
    const stake = getStakeDisplay(table.stake, table.mode);
    return [`${stake.amount} ${stake.unit}`, table.stake] as const;
  })).entries()).sort((a, b) => a[1] - b[1]), [rtcTables]);
  const filteredTables = useMemo(() => visibleTables.filter(table => {
    const stake = getStakeDisplay(table.stake, table.mode);
    const privateRoom = Boolean(table.isPrivate || table.mode === 'PRIVATE_USD_TABLE');
    if (stakeChoice !== 'all' && `${stake.amount} ${stake.unit}` !== stakeChoice) return false;
    if (availability === 'open' && (!hasOpenCribSeat(table) || (isFillFirstPublicCrib(table) && !preferredCribIds.has(table._id)))) return false;
    if (availability === 'playing' && table.status !== 'in-game') return false;
    if (availability === 'waiting' && table.status !== 'waiting') return false;
    if (access === 'private' && !privateRoom) return false;
    if (access === 'public' && privateRoom) return false;
    return [getTableDisplayName(table), getCribIdentity(table).name, table._id.slice(-4), stake.amount, stake.unit]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase());
  }), [visibleTables, preferredCribIds, availability, stakeChoice, query, access]);

  const recommendedTable = launchpad?.quickPlay?.table;
  const recommendedTableId = recommendedTable ? rtcTables.find(table =>
    preferredCribIds.has(table._id) && table._id === recommendedTable._id &&
    table.stake === recommendedTable.stake && isFillFirstPublicCrib(table))?._id ?? null : null;
  const waitingTables = rtcTables.filter((table) => table.status === 'waiting').length;
  const liveTables = rtcTables.filter((table) => table.status === 'in-game').length;
  const openSeats = rtcTables.reduce((sum, table) => sum + Math.max(0, table.maxPlayers - table.currentPlayerCount), 0);
  const activePrivateStakeOptions = privateMode === 'PRIVATE_USD_TABLE' ? USD_STAKES : RTC_STAKES;
  const featuredCrewCribs = useMemo(() => visibleTables.slice(0, 3).map((table) => tableToCrewCrib(table)), [visibleTables]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  };

  const handleQuickSeat = async () => {
    if (quickSeatRequest.current) return;
    const request = Symbol();
    quickSeatRequest.current = request;
    const firstTimeUser = !launchpad?.playerState.hasPlayedGame;
    setQuickSeatLoading(true);
    void trackEvent(ANALYTICS_EVENTS.quickPlayClick, { source: 'browse-cribs', firstTimeUser });
    void trackEvent(ANALYTICS_EVENTS.joinTableAttempt, { source: 'browse-cribs-quick-play' });
    try {
      const result = await quickSeat({ beginnerMode: firstTimeUser });
      if (quickSeatRequest.current !== request) return;
      navigate(buildGamePath(result.tableId, { entry: 'browse-cribs-quick-play', quickPlayReason: result.reason }), { state: { quickJoin: true } });
    } catch (err: any) {
      if (quickSeatRequest.current !== request) return;
      void trackEvent(ANALYTICS_EVENTS.joinTableFail, { source: 'browse-cribs-quick-play', reason: err?.response?.data?.message || 'quick_play_failed' });
      toast.error(err?.response?.data?.message || 'No open seats available.');
      if (err?.response?.status === 403) void fetchLaunchpad();
    } finally {
      if (quickSeatRequest.current === request) {
        quickSeatRequest.current = null;
        setQuickSeatLoading(false);
      }
    }
  };

  const handleEnterTable = (table: Table, source: string) => {
    quickSeatRequest.current = null;
    void trackEvent(ANALYTICS_EVENTS.tableCardClick, { source, tableId: table._id });
    void trackEvent(ANALYTICS_EVENTS.joinTableAttempt, { source, tableId: table._id });
    navigate(buildGamePath(table._id, { entry: source }));
  };

  const handleCreateInvite = async (table: Table) => {
    try {
      const invite = await createInvite({ tableId: table._id });
      const copied = await copyText(invite.inviteUrl);
      setInviteLink(invite.inviteUrl);
      setInviteOpen(true);
      toast.success(copied ? 'Invite link copied.' : 'Invite link ready.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create invite.');
    }
  };

  const handlePrivateEntry = useCallback(async () => {
    if (!user?.isVip) {
      await refreshVipStatus(true);
      if (!useAuthStore.getState().user?.isVip) {
        setVipOpen(true);
        return;
      }
    }
    setPrivateOpen(true);
  }, [refreshVipStatus, user?.isVip]);

  useEffect(() => {
    const panel = searchParams.get('panel');
    if (!panel) return;
    if (panel === 'private') {
      void handlePrivateEntry();
    }
    if (panel === 'manage-private') {
      setPrivateManagerOpen(true);
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('panel');
      return next;
    }, { replace: true });
  }, [handlePrivateEntry, searchParams, setSearchParams]);

  const handleCreatePrivate = async () => {
    setPrivateLoading(true);
    try {
      const result = await createPrivateTable({ mode: privateMode, stake: privateStake, maxPlayers: privateMaxPlayers, hostNote: privateHostNote.trim() || undefined });
      const copied = await copyText(result.inviteUrl);
      setInviteLink(result.inviteUrl);
      setInviteOpen(true);
      toast.success(copied ? 'Private table created. Invite copied.' : 'Private table created.');
      setPrivateOpen(false);
      navigate(buildGamePath(result.table._id, { inviteCode: result.inviteCode, entry: 'private-table-host' }));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create private table.');
    } finally {
      setPrivateLoading(false);
    }
  };

  const handleVipCheckout = async () => {
    setVipLoading(true);
    try {
      const checkoutUrl = await createVipCheckout();
      if (checkoutUrl) window.location.href = checkoutUrl;
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not start VIP checkout.');
    } finally {
      setVipLoading(false);
    }
  };

  const handleOpenPromoTable = async () => {
    setPromoLoading(true);
    try {
      const table = await adminApi.ensurePromoTable(false, { promoRevealAll, promoCleanRecording, promoActionDelayMs });
      setPromoTable(table);
      navigate(buildGamePath(table.tableId, { entry: 'admin-promo', spectator: true, promo: true }));
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not open the promo table.');
    } finally {
      setPromoLoading(false);
    }
  };

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center"><Loader /></div>;
  if (error) return <div className="rt-panel-strong rounded-2xl p-8 text-center text-red-300">{error}</div>;

  return (
    <div className="rt-lobby space-y-6">
      <header className="rt-panel-strong overflow-hidden rounded-3xl">
        <div className="flex flex-col gap-5 border-b border-white/10 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300"><Users className="h-4 w-4" /> Multiplayer clubhouse</div>
            <h1 className="mt-2 text-4xl rt-page-title sm:text-5xl">The Cribs</h1>
            <p className="mt-2 text-sm text-white/65">Find your table, pull up with your crew, and run hands.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleQuickSeat} isLoading={quickSeatLoading}><Sparkles className="mr-2 h-4 w-4" />Quick Join</Button>
            <Button variant="secondary" onClick={handlePrivateEntry}><Plus className="mr-2 h-4 w-4" />Create Crib</Button>
            <Button variant="ghost" onClick={() => { void fetchTables(); void fetchLaunchpad(); }}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
          </div>
        </div>
        <div className="grid grid-cols-3 divide-x divide-white/10 bg-black/20">
          {[[openSeats, 'Open seats'], [waitingTables, 'Waiting cribs'], [liveTables, 'In game']].map(([count, label]) => (
            <div key={label} className="p-3 text-center sm:p-4">
              <div className="text-2xl rt-page-title sm:text-3xl">{count}</div>
              <div className="text-xs text-white/60 sm:text-sm">{label}</div>
            </div>
          ))}
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-2xl rt-page-title">Find a crib</h2><p className="mt-1 text-sm text-white/60">{filteredTables.length} of {visibleTables.length} cribs{launchpad ? ` ? ${launchpad.summary.onlinePlayers} online` : ''}</p></div>
          <Link to="/contests" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-amber-200 lg:min-h-0">Cash Crown tournaments <ArrowRight className="h-4 w-4" /></Link>
        </div>
        <div className="rt-panel-strong grid gap-3 rounded-2xl p-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]">
          <label className="grid min-w-0 gap-1 text-sm text-white/70">Search cribs
            <span className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-white/50" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, stake or crib ID" className="h-10 w-full rounded-xl border border-white/15 bg-black/30 pl-9 pr-3 text-white placeholder:text-white/40 focus:ring-2 focus:ring-amber-300" /></span>
          </label>
          <label className="grid min-w-0 gap-1 text-sm text-white/70">Status<select className="h-10 w-full rounded-xl border border-white/15 bg-[#101713] px-3 text-white focus:ring-2 focus:ring-amber-300" value={availability} onChange={event => setAvailability(event.target.value)}>
            <option value="all">All statuses</option><option value="open">Open seats</option><option value="playing">In game</option><option value="waiting">Waiting</option>
          </select></label>
          <label className="grid min-w-0 gap-1 text-sm text-white/70">Stake<select className="h-10 w-full rounded-xl border border-white/15 bg-[#101713] px-3 text-white focus:ring-2 focus:ring-amber-300" value={stakeChoice} onChange={event => setStakeChoice(event.target.value)}>
            <option value="all">All stakes</option>{stakeChoices.map(([stake]) => <option value={stake} key={stake}>{stake}</option>)}
          </select></label>
          <label className="grid min-w-0 gap-1 text-sm text-white/70">Access<select className="h-10 w-full rounded-xl border border-white/15 bg-[#101713] px-3 text-white focus:ring-2 focus:ring-amber-300" value={access} onChange={event => setAccess(event.target.value)}>
            <option value="all">All cribs</option><option value="public">Public</option><option value="private">Invite only</option>
          </select></label>
        </div>
        {filteredTables.length === 0 ? (
          <div className="rt-panel-strong rounded-2xl p-8 text-center" role="status">
            <p className="text-white/75">No cribs match these filters.</p>
            <Button className="mt-3" variant="secondary" onClick={() => { setQuery(''); setAvailability('all'); setStakeChoice('all'); setAccess('all'); }}>Clear filters</Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTables.map(table => (
              <LobbyCribCard key={table._id} table={table} recommended={table._id === recommendedTableId}
                joinable={canJoin(table)} reconnect={canReconnect(table)}
                admission={admissionFor(table)} admissionLoading={admissionLoading}
                onJoin={() => handleEnterTable(table, 'browse-table-card')}
                onInvite={() => void handleCreateInvite(table)}
                onSpectate={!table.isPrivate && table.mode !== 'PRIVATE_USD_TABLE' && (table.status === 'in-game' || table.currentPlayerCount > 0) ? () => navigate(buildGamePath(table._id, { entry: 'browse-spectator', spectator: true, promo: table.isPromo })) : undefined}
              />
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {Object.values(EVENT_CONFIGS).map((eventConfig) => (
          <article key={eventConfig.type} className="rt-panel-strong rounded-[24px] border border-white/10 p-5">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-white/50">
              <CalendarDays className="h-4 w-4" />
              Event format preview
            </div>
            <h2 className="mt-3 text-2xl rt-page-title">{eventConfig.label}</h2>
            <p className="mt-2 text-sm text-white/72">{eventConfig.handLimit} hands. Top stack wins.</p>
            <p className="mt-1 text-sm text-amber-100/80">{eventConfig.tagline}</p>
            <Link to={`/events/${EVENT_SLUG_BY_TYPE[eventConfig.type]}`}>
              <Button size="sm" variant="secondary" className="mt-4">Open Event</Button>
            </Link>
          </article>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-white/48">Permanent Crew Cribs</div>
            <h2 className="mt-2 text-3xl rt-page-title">History lives here.</h2>
          </div>
          <Button variant="secondary" disabled={!visibleTables.length} onClick={() => void handleCreateInvite(visibleTables[0])}>
            Copy Crib Link
          </Button>
        </div>
        <div className="grid gap-4 xl:grid-cols-3 md:grid-cols-2">
          {featuredCrewCribs.map((crib) => {
            const table = rtcTables.find((candidate) => candidate._id === crib.id);
            return (
              <CrewCribSummary
                key={crib.id}
                crib={crib}
                onTakeSeat={table && ((canJoin(table) && admissionFor(table)?.canAfford !== false) || canReconnect(table)) ? () => handleEnterTable(table, 'crew-crib-summary') : undefined}
                onInvite={table ? () => void handleCreateInvite(table) : undefined}
                onViewReceipts={() => toast.info('Receipts unlock after hands finish at the crib.')}
              />
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rt-panel-strong rounded-[28px] border border-white/10 p-6">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-white/50"><Lock className="h-4 w-4" />Private Rooms</div>
          <h2 className="mt-3 text-3xl rt-page-title">Invite-only cribs.</h2>
          <p className="mt-2 text-sm text-white/68">Host a private table, choose the stake, and bring players in with an invite link.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={handlePrivateEntry}>Create Private Crib</Button>
            <Button variant="secondary" onClick={() => setPrivateManagerOpen(true)}>Manage Private Tables</Button>
          </div>
        </article>
        <article className="rt-panel-strong rounded-[28px] border border-white/10 p-6">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-white/50"><Shield className="h-4 w-4" />Account Tools</div>
          <h2 className="mt-3 text-3xl rt-page-title">Wallet, rules, and profile.</h2>
          <p className="mt-2 text-sm text-white/68">Manage funds, review rules, and keep your account ready for the next table.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/account"><Button variant="secondary">Open Account</Button></Link>
            <Link to="/how-to-play"><Button variant="ghost">How to Play</Button></Link>
            {isAdmin && <div className="w-full space-y-2 text-sm text-white/80">
              <label className="flex items-center gap-2"><input type="checkbox" checked={promoCleanRecording} onChange={e => setPromoCleanRecording(e.target.checked)} /> Clean recording (hide controls and messages)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={promoRevealAll} onChange={e => setPromoRevealAll(e.target.checked)} /> Reveal all bot hands</label>
              <label className="flex items-center gap-2">AI action pacing
                <select className="rounded bg-slate-900 p-2" value={promoActionDelayMs} onChange={e => setPromoActionDelayMs(Number(e.target.value))}>
                  <option value={500}>Fast (0.5s)</option>
                  <option value={1800}>Normal (1.8s)</option>
                  <option value={3000}>Slow (3s)</option>
                  <option value={5000}>Tutorial (5s)</option>
                </select>
              </label>
            </div>}
            {isAdmin ? <Button onClick={handleOpenPromoTable} isLoading={promoLoading}>{promoTable ? 'Open Promo Table' : 'Create Promo Table'}</Button> : null}
          </div>
        </article>
      </section>

      <Modal isOpen={privateOpen} onClose={() => setPrivateOpen(false)} onConfirm={handleCreatePrivate} title="Create Private Table" confirmLabel={privateLoading ? 'Creating...' : 'Create Table'}>
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {(['FREE_RTC_TABLE', 'PRIVATE_USD_TABLE'] as PrivateTableMode[]).map((mode) => (
              <button key={mode} type="button" onClick={() => setPrivateMode(mode)} className={`rounded-2xl border px-4 py-3 text-left ${privateMode === mode ? 'border-amber-300/55 bg-amber-300/10 text-white' : 'border-white/12 bg-white/[0.03] text-white/78'}`}>
                <div className="text-sm font-semibold">{mode === 'PRIVATE_USD_TABLE' ? 'USD Private Table' : 'RTC Private Table'}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {activePrivateStakeOptions.map((stake) => (
              <button key={`${privateMode}-${stake}`} type="button" onClick={() => setPrivateStake(stake)} className={`rounded-full border px-4 py-2 text-sm ${privateStake === stake ? 'border-amber-300/55 bg-amber-300/12 text-amber-100' : 'border-white/15 bg-white/[0.04] text-white/75'}`}>
                {getStakeDisplay(stake, privateMode).amount}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {[2, 3, 4].map((seatCount) => (
              <button key={seatCount} type="button" onClick={() => setPrivateMaxPlayers(seatCount)} className={`rounded-full border px-4 py-2 text-sm ${privateMaxPlayers === seatCount ? 'border-amber-300/55 bg-amber-300/12 text-amber-100' : 'border-white/15 bg-white/[0.04] text-white/75'}`}>
                {seatCount} Players
              </button>
            ))}
          </div>
          <textarea value={privateHostNote} onChange={(event) => setPrivateHostNote(event.target.value.slice(0, 160))} rows={3} placeholder="Host note (optional)" className="w-full rounded-2xl border border-white/14 bg-black/35 px-3 py-3 text-sm text-white placeholder:text-white/40" />
        </div>
      </Modal>

      <Modal isOpen={privateManagerOpen} onClose={() => setPrivateManagerOpen(false)} onConfirm={() => setPrivateManagerOpen(false)} title="Manage Private Tables" confirmLabel="Done">
        <div className="space-y-3">
          {privateManagerLoading ? <p className="text-sm text-white/60">Loading your private tables...</p> : null}
          {!privateManagerLoading && myPrivateTables.length === 0 ? <div className="rounded-2xl border border-dashed border-white/12 bg-black/15 p-4 text-sm text-white/60">You haven&apos;t created any private tables yet.</div> : null}
          {myPrivateTables.map((table) => (
            <article key={table._id} className="rounded-2xl border border-white/12 bg-black/20 p-4">
              <div className="text-base font-semibold text-white">{table.name || 'Private Table'}</div>
              <div className="mt-1 text-xs text-white/55">{getStakeDisplay(table.stake, table.mode).amount} | {table.currentPlayerCount}/{table.maxPlayers} seats</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => navigate(buildGamePath(table._id, { entry: 'managed-private-table' }))}>Open Table</Button>
                <Button size="sm" variant="secondary" onClick={() => void handleCreateInvite(table as Table)}>Copy Invite</Button>
              </div>
            </article>
          ))}
        </div>
      </Modal>

      <Modal isOpen={vipOpen} onClose={() => setVipOpen(false)} onConfirm={handleVipCheckout} title="VIP Subscription Required" confirmLabel={vipLoading ? 'Starting VIP...' : 'Start VIP'}>
        <div className="space-y-3"><p>Private tables are reserved for VIP members.</p><p className="text-sm text-white/70">$4.99/mo. Cancel anytime.</p></div>
      </Modal>

      <Modal isOpen={inviteOpen} onClose={() => setInviteOpen(false)} onConfirm={() => { if (inviteLink) void copyText(inviteLink); }} title="Invite Link Ready" confirmLabel="Copy Link">
        <div className="space-y-4">
          <input readOnly value={inviteLink} className="h-11 w-full rounded-xl border border-white/14 bg-black/35 px-3 text-sm text-white" />
          <p className="text-xs text-white/55">The link opens the invite page first, then takes the player into the table.</p>
        </div>
      </Modal>
    </div>
  );
};

export default TableSelect;
