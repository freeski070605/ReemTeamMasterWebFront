import React, { useEffect, useState } from 'react';
import { getHomeOverview, HomeLeaderboard } from '../../api/home';
import { getRecentPlayers, RecentPlayer } from '../../api/users';
import { AccountStats } from '../../api/wallet';
import { getPlayerReputationTag } from '../../utils/crewCribs';

export function PlayerRecord({ stats }: { stats: AccountStats | null }) {
  const [expanded, setExpanded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [opponents, setOpponents] = useState<RecentPlayer[] | null>(null);
  const [ranking, setRanking] = useState<HomeLeaderboard | null>(null);

  useEffect(() => {
    if (!expanded || loaded) return;
    let current = true;
    Promise.allSettled([getRecentPlayers(), getHomeOverview()]).then(([recent, overview]) => {
      if (!current) return;
      if (recent.status === 'fulfilled') setOpponents(recent.value);
      if (overview.status === 'fulfilled') setRanking(overview.value.leaderboards.mostReems);
      setLoaded(true);
    });
    return () => { current = false; };
  }, [expanded, loaded]);

  return <div className="mt-5 border-t border-white/15 pt-4">
    {stats && stats.matchesPlayed > 0 && <p className="mb-3 text-amber-100">Table reputation / {getPlayerReputationTag({
      handsPlayed: stats.matchesPlayed, handsWon: stats.totalWins, reems: stats.totalReems, biggestPayoutRtc: stats.biggestRtcPayout
    })}</p>}
    <button className="rt-check" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Hide' : 'Show'} recent opponents and rankings
    </button>
    {expanded && (!loaded ? <p role="status">Loading player records...</p> :
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <section><h3 className="font-semibold">Recently played with</h3>
          {opponents?.length ? <ul>{opponents.map(player => <li className="rt-record-row" key={player._id}>
            <span>{player.recentUsername}</span><time dateTime={player.lastPlayedAt}>{new Date(player.lastPlayedAt).toLocaleDateString()}</time>
          </li>)}</ul> : <p>{opponents ? 'No recent opponents.' : 'Opponent history unavailable.'}</p>}
        </section>
        <section><h3 className="font-semibold">Most Reems / Last 7 days</h3>
          {ranking?.rankings.length ? <ol>{ranking.rankings.map(row => <li className="rt-record-row" key={row.playerId}>
            <span>#{row.rank} {row.username}</span><strong>{row.value}</strong>
          </li>)}</ol> : <p>{ranking ? 'No ranked players yet.' : 'Rankings unavailable.'}</p>}
        </section>
      </div>)}
  </div>;
}
