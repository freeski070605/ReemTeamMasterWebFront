import client from '../api/client';
import { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { RoundReceipt } from "./reemEvents";

export type ReemEventType = "quick_smoke" | "friday_night_reem" | "crown_room" | "custom";
export type ReemEventStatus =
  | "draft"
  | "scheduled"
  | "registration_open"
  | "live"
  | "paused"
  | "completed"
  | "canceled";

export type EventWinnerRule = "net_rtc_profit";
export type EventTiebreaker =
  | "most_hands_won"
  | "most_reems"
  | "lowest_final_hand_score"
  | "sudden_death_or_shared_crown";

export type EventPlayerStats = {
  playerId: string;
  playerName: string;
  startingStackRtc: number;
  currentStackRtc: number;
  netRtc: number;
  handsWon: number;
  reems: number;
  successfulDrops: number;
  failedDrops: number;
  biggestPayoutRtc: number;
  finalHandScore?: number;
  averagePoints?: number;
};

export type ReemEventSession = {
  eventId: string;
  tableId: string;
  players: EventPlayerStats[];
  currentHandNumber: number;
  status: ReemEventStatus;
  leaderboard: EventPlayerStats[];
  receipts: RoundReceipt[];
  completedAt?: string | null;
};

export type ReemEvent = {
  id: string;
  name: string;
  slug: string;
  inviteCode: string;
  eventType: ReemEventType;
  status: ReemEventStatus;
  cribId?: string | null;
  cribName: string;
  isPublic: boolean;
  isPrivate: boolean;
  handLimit: number;
  startingStackRtc: number;
  stakeRtc: number;
  maxPlayers: number;
  maxTables?: number;
  startTime?: string | null;
  registrationOpenAt?: string | null;
  registrationCloseAt?: string | null;
  prizeLabel?: string;
  rewardText?: string;
  winnerBadgeLabel?: string;
  crownDurationText?: string;
  tagline?: string;
  winnerRule: EventWinnerRule;
  tiebreakers: EventTiebreaker[];
  createdBy?: string | null;
  adminId?: string | null;
  createdAt: string;
  updatedAt: string;
  registeredPlayers: EventPlayerStats[];
  sessions: ReemEventSession[];
  receipts: RoundReceipt[];
};

export type EventAwards = {
  cribWinner?: EventPlayerStats;
  reemKing?: EventPlayerStats;
  dropDemon?: EventPlayerStats;
  crashOut?: EventPlayerStats;
  biggestHand?: EventPlayerStats;
  survivor?: EventPlayerStats;
};

export const EVENT_TIEBREAKERS: EventTiebreaker[] = [
  "most_hands_won",
  "most_reems",
  "lowest_final_hand_score",
  "sudden_death_or_shared_crown",
];

export const EVENT_TYPE_LABELS: Record<ReemEventType, string> = {
  quick_smoke: "Quick Smoke",
  friday_night_reem: "Friday Night Reem",
  crown_room: "Crown Room",
  custom: "Custom",
};

export const EVENT_DEFAULTS: Record<ReemEventType, Pick<ReemEvent, "handLimit" | "startingStackRtc" | "stakeRtc" | "maxPlayers" | "maxTables" | "tagline" | "rewardText" | "crownDurationText">> = {
  quick_smoke: {
    handLimit: 8,
    startingStackRtc: 10000,
    stakeRtc: 1000,
    maxPlayers: 4,
    maxTables: 1,
    tagline: "Get in. Run 8. Crown somebody.",
    rewardText: "Quick Smoke crown",
    crownDurationText: "Crown lasts until the next run.",
  },
  friday_night_reem: {
    handLimit: 12,
    startingStackRtc: 10000,
    stakeRtc: 5000,
    maxPlayers: 4,
    maxTables: 4,
    tagline: "12 hands. Top stack owns the crib.",
    rewardText: "Friday crown",
    crownDurationText: "Crown stays until next week.",
  },
  crown_room: {
    handLimit: 16,
    startingStackRtc: 50000,
    stakeRtc: 10000,
    maxPlayers: 4,
    maxTables: 2,
    tagline: "No excuses after 16.",
    rewardText: "Crown Room badge",
    crownDurationText: "Crown stays until challenged.",
  },
  custom: {
    handLimit: 12,
    startingStackRtc: 10000,
    stakeRtc: 1000,
    maxPlayers: 4,
    maxTables: 1,
    tagline: "Custom crib event.",
    rewardText: "Crew crown",
    crownDurationText: "Crown duration set by host.",
  },
};



const nowIso = () => new Date().toISOString();
const fallbackRandom = () => Math.random().toString(36).slice(2, 8);

export const slugifyEvent = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || `event-${fallbackRandom()}`;

export const makeInviteCode = (name: string) => `${slugifyEvent(name).replace(/-/g, "").slice(0, 8)}${fallbackRandom()}`.toUpperCase();

export const createEmptyEvent = (adminId?: string | null, eventType: ReemEventType = "friday_night_reem"): ReemEvent => {
  const defaults = EVENT_DEFAULTS[eventType];
  const createdAt = nowIso();
  const name = EVENT_TYPE_LABELS[eventType];

  return {
    id: `evt_${Date.now()}_${fallbackRandom()}`,
    name,
    slug: slugifyEvent(name) + "-" + fallbackRandom(),
    inviteCode: makeInviteCode(name),
    eventType,
    status: "draft",
    cribName: "Free's Crib",
    isPublic: true,
    isPrivate: false,
    handLimit: defaults.handLimit,
    startingStackRtc: defaults.startingStackRtc,
    stakeRtc: defaults.stakeRtc,
    maxPlayers: defaults.maxPlayers,
    maxTables: defaults.maxTables,
    startTime: "",
    registrationOpenAt: "",
    registrationCloseAt: "",
    prizeLabel: defaults.rewardText,
    rewardText: defaults.rewardText,
    winnerBadgeLabel: "Crib Winner",
    crownDurationText: defaults.crownDurationText,
    tagline: defaults.tagline,
    winnerRule: "net_rtc_profit",
    tiebreakers: EVENT_TIEBREAKERS,
    createdBy: adminId,
    adminId,
    createdAt,
    updatedAt: createdAt,
    registeredPlayers: [],
    sessions: [],
    receipts: [],
  };
};

export const validateEventDraft = (event: ReemEvent): string | null => {
  if (!event.name.trim()) return "Enter an event name.";
  if (!event.cribName.trim()) return "Enter a crib name.";
  if (!/^[a-z0-9-]{1,64}$/.test(event.slug)) return "Use a valid invite slug (letters, numbers, and hyphens).";
  if (!/^[A-Z0-9-]{3,64}$/.test(event.inviteCode)) return "Use a valid invite code (3-64 letters, numbers, or hyphens).";

  const positiveIntegers = [
    ["Hand limit", event.handLimit],
    ["Starting stack", event.startingStackRtc],
    ["Stake", event.stakeRtc],
    ["Max players", event.maxPlayers],
    ["Max tables", event.maxTables ?? 1],
  ] as const;
  for (const [label, value] of positiveIntegers) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000_000) {
      return `${label} must be a positive whole number.`;
    }
  }

  const dates = [event.startTime, event.registrationOpenAt, event.registrationCloseAt]
    .filter((value): value is string => Boolean(value));
  if (dates.some((value) => Number.isNaN(Date.parse(value)))) return "Enter valid event dates and times.";
  if (event.registrationOpenAt && event.registrationCloseAt
    && Date.parse(event.registrationCloseAt) < Date.parse(event.registrationOpenAt)) {
    return "Registration close must be after registration opens.";
  }

  return null;
};

const normalizeOptionalEventDate = (value?: string | null) => value?.trim() || null;
const normalizeEventDates = (event: ReemEvent): ReemEvent => ({
  ...event,
  startTime: normalizeOptionalEventDate(event.startTime),
  registrationOpenAt: normalizeOptionalEventDate(event.registrationOpenAt),
  registrationCloseAt: normalizeOptionalEventDate(event.registrationCloseAt),
});

const adminPath = '/admin/rtc-events';
const publicPath = '/rtc-events';

export const eventRepository = {
  list: async (admin = false) => (await client.get<ReemEvent[]>(admin ? adminPath : publicPath)).data,
  get: async (key: string, admin = false) => (await client.get<ReemEvent>((admin ? adminPath : publicPath) + '/' + encodeURIComponent(key))).data,
  save: async (event: ReemEvent, create: boolean) => (create
    ? await client.post<ReemEvent>(adminPath, normalizeEventDates(event))
    : await client.patch<ReemEvent>(adminPath + '/' + event.id, normalizeEventDates(event))).data,
  updateStatus: async (event: ReemEvent, status: ReemEventStatus) =>
    (await client.patch<ReemEvent>(adminPath + '/' + event.id, { status, updatedAt: event.updatedAt })).data,
  registerPlayer: async (key: string) =>
    (await client.post<ReemEvent>(publicPath + '/' + encodeURIComponent(key) + '/register')).data,
};

export const eventLinkKey = (event: ReemEvent) => event.isPrivate ? event.inviteCode : event.slug;

export function useRtcEvent(key: string | undefined, admin = false) {
  const [event, setEvent] = useState<ReemEvent | null>(null);
  const [state, setState] = useState('Loading event…');
  useEffect(() => {
    let active = true;
    if (!key || key === 'new') { setState(''); return; }
    setState('Loading event…');
    eventRepository.get(key, admin).then(value => {
      if (active) { setEvent(value); setState(''); }
    }).catch(error => {
      if (active) { setEvent(null); setState(error.response?.status === 404 ? '' : 'Unable to load event. Refresh to retry.'); }
    });
    return () => { active = false; };
  }, [key, admin]);
  return { event, setEvent, state };
}

export async function eventAction(action: () => Promise<void>) {
  try { await action(); }
  catch (error: unknown) {
    const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
    toast.error(message || 'Event request failed. Refresh and try again.');
  }
}

export const calculateEventLeaderboard = (eventPlayers: EventPlayerStats[]): EventPlayerStats[] =>
  [...eventPlayers].sort((a, b) => {
    if (b.netRtc !== a.netRtc) return b.netRtc - a.netRtc;
    if (b.handsWon !== a.handsWon) return b.handsWon - a.handsWon;
    if (b.reems !== a.reems) return b.reems - a.reems;
    return (a.finalHandScore ?? Number.MAX_SAFE_INTEGER) - (b.finalHandScore ?? Number.MAX_SAFE_INTEGER);
  });

export const resolveEventWinner = (eventPlayers: EventPlayerStats[]) => calculateEventLeaderboard(eventPlayers)[0] ?? null;

const topBy = (players: EventPlayerStats[], score: (player: EventPlayerStats) => number) =>
  [...players].sort((a, b) => score(b) - score(a))[0];

const lowBy = (players: EventPlayerStats[], score: (player: EventPlayerStats) => number | undefined) =>
  [...players].sort((a, b) => (score(a) ?? Number.MAX_SAFE_INTEGER) - (score(b) ?? Number.MAX_SAFE_INTEGER))[0];

export const calculateEventAwards = (eventStats: EventPlayerStats[]): EventAwards => ({
  cribWinner: resolveEventWinner(eventStats) ?? undefined,
  reemKing: topBy(eventStats, (player) => player.reems),
  dropDemon: topBy(eventStats, (player) => player.successfulDrops),
  crashOut: topBy(eventStats, (player) => player.failedDrops),
  biggestHand: topBy(eventStats, (player) => player.biggestPayoutRtc),
  survivor: lowBy(eventStats, (player) => player.averagePoints),
});

export const buildEventInviteCopy = (event: Pick<ReemEvent, "name" | "handLimit" | "isPrivate" | "cribName">) =>
  event.isPrivate
    ? `Pull up to ${event.cribName}. Invite-only ReemTeam event. Run hands tonight.`
    : `Pull up to ${event.name} on ReemTeam. ${event.handLimit} hands. Top stack takes the crown. Seat open now.`;

export const buildEventRecapCopy = (event: ReemEvent) => {
  const winner = resolveEventWinner(event.registeredPlayers);
  const delta = winner ? `${winner.netRtc >= 0 ? "+" : ""}${winner.netRtc.toLocaleString("en-US")} RTC` : "crown open";
  return winner
    ? `${winner.playerName} won ${event.name}. ${event.handLimit} hands. ${delta}. ${event.crownDurationText || "Crown stays until next week."}`
    : `${event.name} results are live. ${event.handLimit} hands. ${event.crownDurationText || "Crown stays until next week."}`;
};

export const formatEventStatus = (status: ReemEventStatus) =>
  status
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
