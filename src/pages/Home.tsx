import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Crown, DoorOpen, Play, Trophy, Users } from 'lucide-react';
import { ANALYTICS_EVENTS } from '../analytics/events';
import { trackEvent, trackEventOncePerSession } from '../api/analytics';
import { getHomeOverview, HomeOverview } from '../api/home';
import { getLobbyActivationState, LobbyActivationState } from '../api/lobby';
import { getContestDisplayName, getContestStatusLabel } from '../branding/modeCopy';
import { Button } from '../components/ui/Button';
import { experienceFlags } from '../config/experienceFlags';
import { useAuthStore } from '../store/authStore';
import {
  getResumeGamePath,
  markPostFirstGamePromptSeen,
  markQuickPlayIntroSeen,
  resolveActivationExperience,
} from '../utils/activationExperience';
import { eventRepository, formatEventStatus } from '../utils/reemEventAdmin';

const Home: React.FC = () => {
  const navigate = useNavigate();
  const { authReady, isAuthenticated, user } = useAuthStore();
  const [overview, setOverview] = useState<HomeOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [playerState, setPlayerState] = useState<LobbyActivationState['playerState'] | null>(null);
  const [, setActivationRevision] = useState(0);

  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    setLoading(true);
    setOverview(null);
    setPlayerState(null);

    void getHomeOverview()
      .then((data) => { if (!cancelled) setOverview(data); })
      .catch((error) => console.error('Failed to load home overview', error))
      .finally(() => { if (!cancelled) setLoading(false); });

    if (isAuthenticated && experienceFlags.newPreGameLayout) {
      void getLobbyActivationState()
        .then((data) => { if (!cancelled) setPlayerState(data.playerState); })
        .catch((error) => console.error('Failed to load player state', error));
    }

    return () => { cancelled = true; };
  }, [authReady, isAuthenticated, user?._id]);

  const activationState = resolveActivationExperience(user?._id, playerState);
  const isFirstTimeUser = experienceFlags.firstTimeUserSimplifiedFlow && !activationState.hasPlayedGame;
  const resumePath = isAuthenticated ? getResumeGamePath() : null;

  useEffect(() => {
    if (!isAuthenticated || !playerState) return;
    void trackEventOncePerSession(ANALYTICS_EVENTS.quickPlayImpression,
      { source: 'home', firstTimeUser: isFirstTimeUser }, `quick-play-impression:${user?._id ?? 'anon'}`);
    if (isFirstTimeUser) {
      void trackEventOncePerSession(ANALYTICS_EVENTS.firstTimeUserDetected,
        { source: 'home' }, `first-time-user:${user?._id ?? 'anon'}`);
      if (!activationState.hasSeenQuickPlayIntro) {
        markQuickPlayIntroSeen(user?._id);
        setActivationRevision((revision) => revision + 1);
      }
    }
    if (activationState.hasCompletedGame) {
      void trackEventOncePerSession(ANALYTICS_EVENTS.returnAfterFirstGame,
        { source: 'home' }, `return-after-first-game:${user?._id ?? 'anon'}`);
    }
  }, [activationState.hasCompletedGame, activationState.hasSeenQuickPlayIntro, isAuthenticated, isFirstTimeUser, playerState, user?._id]);

  const handleQuickPlayClick = () => {
    void trackEvent(ANALYTICS_EVENTS.quickPlayClick, { source: 'home', firstTimeUser: isFirstTimeUser });
    navigate('/quick-play');
  };

  const handleLobbyClick = () => {
    void trackEvent(ANALYTICS_EVENTS.browseCribsClick, { source: 'home' });
    navigate('/tables');
  };

  const handleHowToPlayClick = () => {
    void trackEvent(ANALYTICS_EVENTS.howToPlayClick, { source: 'home' });
  };

  const upcomingEvents = useMemo(() => {
    try {
      return eventRepository.list()
        .filter((event) => event.isPublic && !event.isPrivate && event.createdBy !== 'seed-admin')
        .filter((event) => event.adminId !== 'seed-admin')
        .filter((event) => event.status === 'scheduled' || event.status === 'registration_open')
        .filter((event) => !event.startTime || new Date(event.startTime).getTime() >= Date.now())
        .sort((a, b) => (a.startTime || '9999').localeCompare(b.startTime || '9999'))
        .slice(0, 3);
    } catch {
      return [];
    }
  }, []);

  const featuredContest = overview?.featuredContest;
  const achievements = [
    { leaderboard: overview?.leaderboards.mostReems, unit: ' reems' },
    { leaderboard: overview?.leaderboards.bestWinRate, unit: '%' },
    { leaderboard: overview?.leaderboards.longestStreak, unit: ' wins' },
  ];
  const hasAchievements = achievements.some(({ leaderboard }) => !!leaderboard?.rankings.length);

  return (
    <div className="rt-home">
      <section className="rt-home-hero" aria-labelledby="home-title" style={{ "--rt-home-room": "url('/assets/table-room.webp')" } as React.CSSProperties}>
        <div className="rt-home-hero-content">
          <img className="rt-home-logo" src="/assets/logo.png" alt="ReemTeam" />
          <h1 id="home-title" className="rt-page-title">Every hand.<br /><span>Earn your crown.</span></h1>
          <p>Welcome to ReemTeam, the home of competitive card play. Pull up, sharpen your game and make your mark.</p>
          <div className="rt-home-actions">
            <Button size="lg" type="button" onClick={handleQuickPlayClick}><Play aria-hidden="true" size={19} /> Quick Play</Button>
            <Button size="lg" type="button" variant="secondary" onClick={handleLobbyClick}><DoorOpen aria-hidden="true" size={19} /> Enter Lobby</Button>
          </div>
          <div className="rt-home-hero-links">
            <Link to="/how-to-play" onClick={handleHowToPlayClick}><BookOpen aria-hidden="true" size={18} /> How to Play <ArrowRight aria-hidden="true" size={16} /></Link>
            {resumePath && <Link to={resumePath}>Rejoin Last Table <ArrowRight aria-hidden="true" size={16} /></Link>}
          </div>
        </div>
      </section>

      {isAuthenticated && playerState && activationState.hasCompletedGame && !activationState.hasSeenPostFirstGamePrompt && (
        <section className="rt-home-milestone rt-home-panel" aria-labelledby="milestone-title">
          <Trophy aria-hidden="true" size={28} />
          <div><h2 id="milestone-title" className="rt-page-title">First crib complete.</h2><p>Congratulations on finishing your first game.</p></div>
          <Button variant="ghost" type="button" onClick={() => {
            markPostFirstGamePromptSeen(user?._id);
            setActivationRevision((revision) => revision + 1);
          }}>Dismiss</Button>
        </section>
      )}

      <section aria-labelledby="experiences-title">
        <div className="rt-home-section-heading">
          <h2 id="experiences-title" className="rt-page-title">Choose your game</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <article className="rt-home-panel flex flex-col gap-3">
            <DoorOpen aria-hidden="true" size={26} className="text-amber-200" />
            <h3 className="rt-page-title text-xl">The Cribs</h3>
            <p className="flex-1 text-sm text-white/70">Play hands using Reem Team Cash (RTC), our virtual gameplay currency.</p>
            <Link className="rt-home-link" to="/tables">Browse Cribs <ArrowRight aria-hidden="true" size={17} /></Link>
          </article>
          <article className="rt-home-panel flex flex-col gap-3">
            <Trophy aria-hidden="true" size={26} className="text-amber-200" />
            <h3 className="rt-page-title text-xl">Cash Crown</h3>
            <p className="flex-1 text-sm text-white/70">Compete against human players for USD prizes with a cash buy-in or eligible Satellite ticket.</p>
            <Link className="rt-home-link" to="/contests">View competitions <ArrowRight aria-hidden="true" size={17} /></Link>
          </article>
          <article className="rt-home-panel flex flex-col gap-3">
            <Crown aria-hidden="true" size={26} className="text-amber-200" />
            <h3 className="rt-page-title text-xl">VIP</h3>
            <p className="flex-1 text-sm text-white/70">Become a member to host private RTC or USD Cribs with invite-only, human-only seats.</p>
            <Link className="rt-home-link" to="/account#vip">Explore VIP <ArrowRight aria-hidden="true" size={17} /></Link>
          </article>
        </div>
        <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">
          <h3 className="mb-2 font-semibold text-white">RTC &amp; USD</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <p><strong className="text-amber-200">RTC</strong> is virtual currency for Cribs and RTC tournaments. It cannot be withdrawn or converted directly to USD.</p>
            <p><strong className="text-amber-200">USD</strong> is real money used in Cash Crown and private USD tables. Cash prizes are credited to your USD wallet.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="competition-title">
        <div className="rt-home-section-heading">
          <h2 id="competition-title" className="rt-page-title">Tournaments &amp; Events</h2>
          <Link className="rt-home-link" to="/contests">Explore tournaments <ArrowRight aria-hidden="true" size={17} /></Link>
        </div>
        <div className="rt-home-competition-grid">
          <article className="rt-home-panel rt-home-feature">
            <Crown className="rt-home-feature-icon" aria-hidden="true" />
            <div className="rt-home-eyebrow"><Trophy aria-hidden="true" size={17} /> Featured tournament</div>
            <h3 className="rt-page-title">{featuredContest ? getContestDisplayName(featuredContest.contestId) : 'Cash Crown'}</h3>
            {featuredContest ? (
              <>
                <span className="rt-home-status">{getContestStatusLabel(featuredContest.status)}</span>
                <dl className="rt-home-prize"><dt>Prize pool</dt><dd>{featuredContest.prizePool.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</dd></dl>
              </>
            ) : <p>{loading ? 'Loading featured tournament...' : overview ? 'No featured tournament right now. Explore Cash Crown for the latest competitions.' : 'Tournament information is temporarily unavailable.'}</p>}
            <Link className="rt-home-link" to="/contests">View tournaments <ArrowRight aria-hidden="true" size={17} /></Link>
          </article>
          <article className="rt-home-panel rt-home-events">
            <div className="rt-home-eyebrow"><CalendarDays aria-hidden="true" size={17} /> Upcoming events</div>
            {upcomingEvents.length ? (
              <ul className="rt-home-event-list">
                {upcomingEvents.map((event) => (
                  <li key={event.id}>
                    <Link to={`/events/${encodeURIComponent(event.slug)}`}>
                      <div><h3>{event.name}</h3><p>{event.startTime ? new Date(event.startTime).toLocaleString() : 'Date to be announced'} · {formatEventStatus(event.status)}</p></div>
                      <ArrowRight aria-hidden="true" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <div className="rt-home-empty"><h3 className="rt-page-title">Stay ready for the next event.</h3><p>No public upcoming events are available on this device.</p></div>}
          </article>
        </div>
      </section>

      <section aria-labelledby="community-title">
        <div className="rt-home-section-heading">
          <div><div className="rt-home-eyebrow"><Users aria-hidden="true" size={17} /> Community highlights</div><h2 id="community-title" className="rt-page-title">Players to watch</h2></div>
          {isAuthenticated && <Link className="rt-home-link" to="/account#stats">Your player stats <ArrowRight aria-hidden="true" size={17} /></Link>}
        </div>
        {hasAchievements ? (
          <div className="rt-home-achievements">
            {achievements.map(({ leaderboard, unit }) => {
              const leader = leaderboard?.rankings[0];
              if (!leader || !leaderboard) return null;
              return (
                <article className="rt-home-panel rt-home-achievement" key={leaderboard.metric}>
                  <Trophy aria-hidden="true" size={24} />
                  <div><h3>{leaderboard.title}</h3><p className="rt-home-player">{leader.username}</p><p className="rt-home-period">Past 7 days</p></div>
                  <strong>{leader.value.toLocaleString()}{unit}</strong>
                </article>
              );
            })}
          </div>
        ) : <div className="rt-home-panel rt-home-empty"><p role="status">{loading ? 'Loading player achievements...' : overview ? 'Player achievements will appear here as qualifying results are recorded.' : 'Player achievements are temporarily unavailable.'}</p></div>}
      </section>

      <section className="rt-home-panel rt-home-guide" aria-labelledby="guide-title">
        <BookOpen aria-hidden="true" size={32} />
        <div><h2 id="guide-title" className="rt-page-title">New to ReemTeam?</h2><p>Learn the rules, scoring and game basics before your first hand.</p></div>
        <Link className="rt-home-link" to="/how-to-play" onClick={handleHowToPlayClick}>How to Play <ArrowRight aria-hidden="true" size={17} /></Link>
      </section>
    </div>
  );
};

export default Home;
