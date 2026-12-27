import React, { useEffect, useState } from 'react';
import { getHomeOverview, HomeOverview } from '../../api/home';
import { getRecentPlayers, RecentPlayer } from '../../api/users';
import { AccountStats, getTransactionHistory } from '../../api/wallet';
import { Transaction } from '../../types/transaction';
import { getPlayerReputationTag } from '../../utils/crewCribs';
import { formatRTCCompactAmount } from '../../utils/rtcCurrency';

const present = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const usd = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const dateLabel = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString() : 'Date unavailable';

export function PlayerRecord({ stats, loading = false, playerId }: { stats: AccountStats | null; loading?: boolean; playerId?: string }) {
  const [opponents, setOpponents] = useState<RecentPlayer[] | null>(null);
  const [overview, setOverview] = useState<HomeOverview | null>(null);
  const [results, setResults] = useState<Transaction[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    setHistoryLoading(true);
    setOpponents(null);
    setOverview(null);
    setResults(null);
    Promise.allSettled([getRecentPlayers(), getHomeOverview(), getTransactionHistory()]).then(([recent, home, history]) => {
      if (!current) return;
      if (recent.status === 'fulfilled') setOpponents(recent.value);
      if (home.status === 'fulfilled') setOverview(home.value);
      if (history.status === 'fulfilled') {
        setResults(history.value.filter(tx => tx.status === 'Completed' && ['Win', 'Loss', 'RtcWin'].includes(tx.type))
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date)));
      }
      setHistoryLoading(false);
    });
    return () => { current = false; };
  }, [playerId, revision]);

  const format = (value: number | undefined, formatter = (n: number) => n.toLocaleString('en-US')) =>
    loading ? '…' : present(value) ? formatter(value) : 'Unavailable';
  const winRate = stats?.winRate;
  const canShowRate = present(winRate) && winRate >= 0 && winRate <= 100 && present(stats?.matchesPlayed) && stats.matchesPlayed > 0;
  const streakBoard = overview?.leaderboards.longestStreak;
  const streak = streakBoard?.rankings.find(row => row.playerId === playerId);
  const rankings = overview?.leaderboards.mostReems;
  const hasReputation = stats && present(stats.matchesPlayed) && stats.matchesPlayed > 0 &&
    present(stats.totalWins) && present(stats.totalReems) && present(stats.biggestRtcPayout);
  const tiles = [
    ['Matches played', format(stats?.matchesPlayed)],
    ['Total wins', format(stats?.totalWins)],
    ['Win rate', stats?.matchesPlayed === 0 ? '—' : format(winRate, n => `${n.toFixed(1)}%`)],
    ['Total Reems', format(stats?.totalReems)],
  ];
  const recentResults = results?.slice(0, 10) ?? [];

  return <div className="space-y-5">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([label, value]) => <div key={label} className="rounded-2xl border border-amber-300/20 bg-neutral-950/80 p-4 sm:p-5">
        <p className="text-xs uppercase tracking-wider text-white/65">{label}</p>
        <p className="mt-3 break-words text-xl font-semibold text-amber-100 sm:text-3xl">{value}</p>
      </div>)}
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rt-panel-strong min-w-0 rounded-2xl p-5">
        <h3 className="text-xl rt-page-title">Career performance</h3>
        <p className="mt-2 text-sm text-white/65">Lifetime win rate</p>
        {canShowRate ? <div className="mt-5">
          <div className="mb-2 text-3xl font-semibold text-emerald-300">{winRate.toFixed(1)}%</div>
          <div role="meter" aria-label="Lifetime win rate" aria-valuenow={winRate} aria-valuemin={0} aria-valuemax={100}
            className="h-3 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400" style={{ width: `${winRate}%` }} />
          </div>
        </div> : <p className="mt-4 text-sm text-white/60">{loading ? 'Loading performance…' : stats?.matchesPlayed === 0 ? 'Play your first match to start your career record.' : 'Win rate unavailable.'}</p>}
        <p className="mt-5 text-sm text-white/65">Recent recorded settlement results</p>
        {historyLoading ? <p role="status" className="mt-3 text-sm text-white/60">Loading results…</p> : recentResults.length ? <>
          <ol className="mt-3 flex flex-wrap gap-2" aria-label="Recent settlement results, oldest first">
            {[...recentResults].reverse().map(tx => <li key={tx._id}
              title={`${dateLabel(tx.date)} · ${tx.type}`}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-bold ${tx.type === 'Loss' ? 'border-rose-300/30 bg-rose-950 text-rose-200' : 'border-emerald-300/30 bg-emerald-950 text-emerald-200'}`}>
              {tx.type === 'Loss' ? 'L' : 'W'}
            </li>)}
          </ol>
          <p className="mt-2 text-xs text-white/55">W = win, L = loss · oldest to newest. Settlement records may cover only part of your career.</p>
        </> : <p className="mt-3 text-sm text-white/60">{results ? 'No recorded results yet.' : 'Result history unavailable.'}</p>}
      </section>
      <section className="rt-panel-strong min-w-0 rounded-2xl p-5">
        <h3 className="text-xl rt-page-title">Reputation & records</h3>
        <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/5 p-4">
          <p className="text-xs uppercase tracking-wider text-amber-200">Table reputation</p>
          <p className="mt-2 text-lg font-semibold">{hasReputation ? getPlayerReputationTag({
            handsPlayed: stats.matchesPlayed, handsWon: stats.totalWins, reems: stats.totalReems, biggestPayoutRtc: stats.biggestRtcPayout
          }) : loading ? 'Loading…' : stats?.matchesPlayed === 0 ? 'Play your first match' : 'Unavailable'}</p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div><p className="text-sm text-white/65">Biggest USD payout</p><p className="mt-1 font-semibold">{format(stats?.biggestUsdPayout, usd)}</p></div>
          <div><p className="text-sm text-white/65">Biggest RTC payout</p><p className="mt-1 font-semibold">{format(stats?.biggestRtcPayout, formatRTCCompactAmount)}</p></div>
          <div><p className="text-sm text-white/65">Leaderboard streak {streakBoard?.window ? `(${streakBoard.window})` : ''}</p><p className="mt-1 font-semibold">{historyLoading ? 'Loading…' : streak ? format(streak.value) : 'Unavailable'}</p></div>
          <div><p className="text-sm text-white/65">Achievements</p><p className="mt-1 text-sm">Unavailable</p></div>
        </div>
        <p className="mt-4 text-xs text-white/55">Individual hands and lifetime or current streaks are unavailable.</p>
      </section>
    </div>
    <section className="rt-panel-strong rounded-2xl p-5">
      <h3 className="text-xl rt-page-title">Career earnings</h3>
      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['USD earned', format(stats?.usdEarned, usd)], ['RTC earned', format(stats?.rtcEarned, formatRTCCompactAmount)],
          ['Net USD', format(stats?.usdNet, usd)], ['Net RTC', format(stats?.rtcNet, formatRTCCompactAmount)]
        ].map(([label, value]) => <div key={label}><p className="text-sm text-white/65">{label}</p><p className="mt-1 break-words text-lg font-semibold">{value}</p></div>)}
      </div>
    </section>
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rt-panel-strong min-w-0 rounded-2xl p-5">
        <h3 className="text-xl rt-page-title">Recent match results</h3>
        <p className="mt-1 text-xs text-white/60">Completed win/loss settlement records</p>
        {historyLoading ? <p role="status" className="mt-4">Loading match results…</p> : recentResults.length ? <ul className="mt-3">
          {recentResults.map(tx => <li key={tx._id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-3">
            <div className="min-w-0">
              <p className={tx.type === 'Loss' ? 'font-semibold text-rose-200' : 'font-semibold text-emerald-300'}>{tx.type === 'Loss' ? 'Loss' : 'Win'} · {tx.currency}</p>
              <p className="break-all text-xs text-white/60">{tx.details?.matchId ? `Match ${tx.details.matchId}` : 'Match ID unavailable'}</p>
            </div>
            <time dateTime={tx.date} className="text-sm text-white/70">{dateLabel(tx.date)}</time>
          </li>)}
        </ul> : <p className="mt-4 text-sm text-white/65">{results ? 'No recorded match settlements yet.' : 'Match results unavailable.'}</p>}
      </section>
      <section className="rt-panel-strong min-w-0 rounded-2xl p-5">
        <h3 className="text-xl rt-page-title">Recently played with</h3>
        {historyLoading ? <p role="status" className="mt-4">Loading opponents…</p> : opponents?.length ? <ul className="mt-3">
          {opponents.map(player => <li className="rt-record-row flex-wrap" key={player._id}>
            <span className="break-all">{player.recentUsername}</span><time dateTime={player.lastPlayedAt} className="text-sm text-white/65">{dateLabel(player.lastPlayedAt)}</time>
          </li>)}
        </ul> : <p className="mt-4 text-sm text-white/65">{opponents ? 'No recent opponents.' : 'Opponent history unavailable.'}</p>}
        <details className="mt-5 border-t border-white/10 pt-4">
          <summary className="cursor-pointer text-sm font-semibold text-amber-200">Most Reems · {rankings?.window || 'Leaderboard'}</summary>
          {historyLoading ? <p role="status">Loading rankings…</p> : rankings?.rankings.length ? <ol>{rankings.rankings.map(row => <li className="rt-record-row" key={row.playerId}>
            <span className="break-all">#{row.rank} {row.username}</span><strong>{row.value}</strong>
          </li>)}</ol> : <p className="mt-3 text-sm text-white/65">{rankings ? 'No ranked players yet.' : 'Rankings unavailable.'}</p>}
        </details>
      </section>
    </div>
    {!historyLoading && (!results || !opponents || !overview) && <button className="rt-check" onClick={() => setRevision(value => value + 1)}>Retry career history</button>}
  </div>;
}
