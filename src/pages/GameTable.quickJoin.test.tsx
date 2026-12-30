import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TextDecoder, TextEncoder } from 'util';
import { io } from 'socket.io-client';
import { useGameStore } from '../store/gameStore';
import { useAuthStore } from '../store/authStore';
import { Table } from '../types/game';

Object.assign(globalThis, { TextEncoder, TextDecoder });
const { MemoryRouter, Route, Routes, useLocation, useNavigate } = require('react-router-dom');
const GameTable = require('./GameTable').default;
const QuickPlay = require('./QuickPlay').default;
const TableSelect = require('./TableSelect').default;
const { quickSeat, getMyPrivateTables } = require('../api/tables');
const { getLobbyActivationState } = require('../api/lobby');
const client = require('../api/client').default;

// CRA's Jest 27 resolver cannot load React Router 7's package exports.
jest.mock('react-router-dom', () => require('../../node_modules/react-router/dist/development/index.js'), { virtual: true });
jest.mock('socket.io-client', () => ({ io: jest.fn() }));
jest.mock('../api/client', () => ({ __esModule: true, default: { get: jest.fn() }, refreshAccessToken: jest.fn() }));
jest.mock('../api/analytics', () => ({ trackEvent: jest.fn(), trackEventOncePerSession: jest.fn() }));
jest.mock('../api/tables', () => ({ quickSeat: jest.fn(), getMyPrivateTables: jest.fn().mockResolvedValue([]) }));
jest.mock('../api/lobby', () => ({ getLobbyActivationState: jest.fn() }));
jest.mock('../api/invites', () => ({ createInvite: jest.fn() }));
jest.mock('../hooks/useWalletBalance', () => {
  const refresh = jest.fn();
  return { useWalletBalance: () => ({ balance: 1000, loading: false, refresh }) };
});

const preferredId = 'a'.repeat(24);
const fallbackId = 'b'.repeat(24);
const userId = 'c'.repeat(24);
const user = { _id: userId, username: 'Player', email: 'player@example.invalid', role: 'user' as const };

class MockSocket {
  connected = false;
  listeners = new Map<string, Set<(...args: any[]) => void>>();
  emit = jest.fn();
  connect = jest.fn();
  disconnect = jest.fn(() => {
    if (!this.connected) return;
    this.connected = false;
    this.receive('disconnect', 'io client disconnect');
  });
  on = (event: string, listener: (...args: any[]) => void) => {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return this;
  };
  off = (event: string, listener: (...args: any[]) => void) => {
    this.listeners.get(event)?.delete(listener);
    return this;
  };
  receive(event: string, ...args: any[]) {
    this.listeners.get(event)?.forEach(listener => listener(...args));
  }
  open() {
    this.connected = true;
    this.receive('connect');
  }
}

const sockets: MockSocket[] = [];
const joinRequests = (socket: MockSocket) => socket.emit.mock.calls.filter(([event]) => event === 'joinTable');
const crib = (id: string): Table => ({
  _id: id, name: 'Test Crib', stake: 5, mode: 'FREE_RTC_TABLE', status: 'waiting',
  minPlayers: 2, maxPlayers: 4, currentPlayerCount: 1,
  players: [{ userId, isAI: false, seat: 0 }],
});

function LocationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <><output data-testid="location">{location.pathname + location.search}:{String(location.state?.quickJoin === true)}</output>
    <button onClick={() => navigate(`/game/${preferredId}?entry=browse-cribs`)}>Choose original crib</button></>;
}

function renderTable(entry: string, quickJoin = false) {
  render(<React.StrictMode><MemoryRouter initialEntries={[{ pathname: `/game/${preferredId}`, search: entry,
    state: quickJoin ? { quickJoin: true } : null }]}>
    <LocationProbe />
    <Routes><Route path="/game/:tableId" element={<GameTable />} /></Routes>
  </MemoryRouter></React.StrictMode>);
  const socket = sockets[sockets.length - 1];
  act(() => socket.open());
  return socket;
}

beforeEach(() => {
  jest.clearAllMocks();
  sockets.length = 0;
  localStorage.clear();
  useAuthStore.setState({ user, isAuthenticated: true, authReady: true });
  getLobbyActivationState.mockResolvedValue({ playerState: { hasPlayedGame: true }, summary: { onlinePlayers: 1 }, recommendedTables: [] });
  client.get.mockResolvedValue({ data: [crib(preferredId)] });
  getMyPrivateTables.mockResolvedValue([]);
  quickSeat.mockResolvedValue({ tableId: preferredId, reason: 'filling_fast' });
  Object.defineProperty(window, 'matchMedia', { writable: true, value: jest.fn().mockImplementation(() => ({
    matches: false, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn(),
  })) });
  (io as jest.Mock).mockImplementation(() => {
    const socket = new MockSocket();
    sockets.push(socket);
    return socket;
  });
});

afterEach(() => { cleanup(); useGameStore.getState().disconnect(); });

test.each(['quick-play', 'browse-cribs-quick-play'])('automatic %s adopts a waiting fallback without a second join', entry => {
  localStorage.setItem('last_table_id', 'old-private-room');
  localStorage.setItem('last_table_invite_code', 'old-invite');
  const socket = renderTable(`?entry=${entry}&quickPlayReason=filling_fast`, true);
  expect(joinRequests(socket)).toEqual([['joinTable', expect.objectContaining({ tableId: preferredId, quickJoin: true })]]);
  act(() => socket.receive('connect'));
  expect(joinRequests(socket)).toHaveLength(1);
  const beforeFallback = sockets.length;
  act(() => socket.receive('tableUpdate', { table: { ...crib(preferredId), players: [] } }));
  expect(useGameStore.getState().joinedTableId).toBeNull();
  expect(localStorage.getItem('last_table_id')).toBe('old-private-room');
  act(() => socket.receive('tableUpdate', { table: crib(fallbackId) }));
  expect(screen.getByTestId('location').textContent).toBe(`/game/${fallbackId}?entry=${entry}&quickPlayReason=filling_fast:false`);
  expect(useGameStore.getState().socket).toBe(socket);
  expect(useGameStore.getState().tableInfo?._id).toBe(fallbackId);
  expect(localStorage.getItem('last_table_id')).toBe(fallbackId);
  expect(localStorage.getItem('last_table_invite_code')).toBeNull();
  expect(sockets).toHaveLength(beforeFallback);
  expect(joinRequests(socket)).toHaveLength(1);
  act(() => socket.receive('tableUpdate', { table: crib(preferredId) }));
  expect(useGameStore.getState().tableInfo?._id).toBe(fallbackId);
  act(() => { socket.connected = false; socket.receive('disconnect', 'transport close'); socket.open(); });
  expect(joinRequests(socket)).toHaveLength(2);
  expect(joinRequests(socket)[1][1]).toEqual(expect.objectContaining({ tableId: fallbackId }));
  expect(joinRequests(socket)[1][1]).not.toHaveProperty('quickJoin');
});

test.each([
  ['?entry=browse-cribs', false],
  ['?entry=quick-play-fallback', false],
  ['?entry=resume', false],
  ['?entry=quick-play', false],
  ['?entry=quick-play&inviteCode=private-invite', true],
  ['?entry=quick-play&spectator=1&promo=1', true],
  ['?entry=quick-play&contestId=contest', true],
])('fixed-room entry %s does not request automatic matchmaking', (entry, quickJoin) => {
  const socket = renderTable(entry, quickJoin);
  expect(joinRequests(socket)).toHaveLength(1);
  expect(joinRequests(socket)[0][1]).not.toHaveProperty('quickJoin');
  act(() => socket.receive('tableUpdate', { table: crib(fallbackId) }));
  expect(useGameStore.getState().tableInfo).toBeNull();
  expect(screen.getByTestId('location').textContent).toContain(`/game/${preferredId}`);
});

test('automatic join preserves the server error and clears the matchmaking intent', () => {
  const socket = renderTable('?entry=quick-play', true);
  act(() => socket.receive('gameError', { message: 'Insufficient RTC balance to join this table.' }));
  expect(screen.getByText('Insufficient RTC balance to join this table.')).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe(`/game/${preferredId}?entry=quick-play:false`);
  expect(joinRequests(socket)).toHaveLength(1);
  expect(localStorage.getItem('last_table_id')).toBeNull();
  act(() => socket.receive('tableUpdate', { table: crib(preferredId) }));
  expect(useGameStore.getState().joinedTableId).toBeNull();
  expect(localStorage.getItem('last_table_id')).toBeNull();
});


test('a new explicit choice of the original crib opens a fixed-room connection after fallback', () => {
  const socket = renderTable('?entry=quick-play', true);
  act(() => socket.receive('tableUpdate', { table: crib(fallbackId) }));
  fireEvent.click(screen.getByRole('button', { name: 'Choose original crib' }));
  const nextSocket = sockets[sockets.length - 1];
  expect(nextSocket).not.toBe(socket);
  act(() => nextSocket.open());
  expect(joinRequests(nextSocket)[0][1]).toEqual(expect.objectContaining({ tableId: preferredId }));
  expect(joinRequests(nextSocket)[0][1]).not.toHaveProperty('quickJoin');
});

test('an initial game snapshot can confirm a live fallback and subsequent revisions are scoped to that crib', () => {
  const store = useGameStore.getState();
  store.connect(preferredId, userId, user.username, undefined, undefined, undefined, false, true);
  const socket = sockets[sockets.length - 1];
  socket.open();
  const state = { tableId: fallbackId, revision: 1, status: 'in-progress', players: [{ userId, isAI: false, hand: [] }] };
  socket.receive('initialGameState', state);
  expect(useGameStore.getState().joinedTableId).toBe(fallbackId);
  expect(useGameStore.getState().gameState?.tableId).toBe(fallbackId);
  socket.receive('gameStateUpdate', { ...state, tableId: preferredId, revision: 10 });
  expect(useGameStore.getState().gameState?.revision).toBe(1);
  socket.receive('gameStateUpdate', { ...state, revision: 2 });
  expect(useGameStore.getState().gameState?.revision).toBe(2);
});

test('a reconnect to a waiting crib cannot retain the previous active hand', () => {
  useGameStore.getState().connect(preferredId, userId, user.username);
  const socket = sockets[sockets.length - 1];
  socket.open();
  const state = { tableId: preferredId, revision: 10, status: 'in-progress', players: [{ userId, isAI: false, hand: [] }] };
  socket.receive('initialGameState', state);
  socket.connected = false;
  socket.receive('disconnect', 'transport close');
  socket.open();
  socket.receive('tableUpdate', { table: crib(preferredId) });
  expect(useGameStore.getState().gameState).toBeNull();
  expect(useGameStore.getState().tableInfo?._id).toBe(preferredId);
  socket.receive('initialGameState', { ...state, revision: 11 });
  socket.receive('gameStateUpdate', state);
  expect(useGameStore.getState().gameState?.revision).toBe(11);
});

test('the Quick Play routing page passes automatic intent after a successful recommendation', async () => {
  render(<React.StrictMode><MemoryRouter initialEntries={['/quick-play']}><LocationProbe />
    <Routes><Route path="/quick-play" element={<QuickPlay />} /><Route path="/game/:tableId" element={<div>Game</div>} /></Routes>
  </MemoryRouter></React.StrictMode>);
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(`/game/${preferredId}?entry=quick-play&quickPlayReason=filling_fast:true`));
  expect(quickSeat).toHaveBeenCalledTimes(1);
});

test('insufficient RTC balance keeps Quick Play on the routing page and shows the server message', async () => {
  const message = 'Insufficient RTC balance to join an available crib.';
  quickSeat.mockRejectedValueOnce({ response: { status: 403, data: { message } } });
  render(<MemoryRouter initialEntries={['/quick-play']}><LocationProbe />
    <Routes><Route path="/quick-play" element={<QuickPlay />} /><Route path="/game/:tableId" element={<div>Game</div>} /></Routes>
  </MemoryRouter>);
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.getByTestId('location').textContent).toBe('/quick-play:false');
  expect(sockets).toHaveLength(0);
});

test('the Browse Cribs Quick Join button makes one recommendation request and passes automatic intent', async () => {
  let resolveRecommendation: (value: unknown) => void = () => {};
  quickSeat.mockReturnValueOnce(new Promise(resolve => { resolveRecommendation = resolve; }));
  render(<MemoryRouter initialEntries={['/tables']}><LocationProbe />
    <Routes><Route path="/tables" element={<TableSelect />} /><Route path="/game/:tableId" element={<div>Game</div>} /></Routes>
  </MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Quick Join' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(quickSeat).toHaveBeenCalledTimes(1);
  await act(async () => resolveRecommendation({ tableId: preferredId, reason: 'filling_fast' }));
  expect(screen.getByTestId('location').textContent).toBe(`/game/${preferredId}?entry=browse-cribs-quick-play&quickPlayReason=filling_fast:true`);
});

test('an explicit crib selection cancels a pending Browse Cribs Quick Join recommendation', async () => {
  let resolveRecommendation: (value: unknown) => void = () => {};
  quickSeat.mockReturnValueOnce(new Promise(resolve => { resolveRecommendation = resolve; }));
  render(<MemoryRouter initialEntries={['/tables']}><LocationProbe />
    <Routes><Route path="/tables" element={<TableSelect />} /><Route path="/game/:tableId" element={<div>Game</div>} /></Routes>
  </MemoryRouter>);
  const button = await screen.findByRole('button', { name: 'Quick Join' });
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
  await act(async () => resolveRecommendation({ tableId: fallbackId, reason: 'filling_fast' }));
  expect(screen.getByTestId('location').textContent).toBe(`/game/${preferredId}?entry=browse-table-card:false`);
});

test.each([false, true])('deck drawing respects turn eligibility in portrait=%s even when the displayed count is zero', portrait => {
  (window.matchMedia as jest.Mock).mockImplementation((query: string) => ({
    matches: portrait && query.includes('orientation: portrait'),
    addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn(),
  }));
  const socket = renderTable('?entry=browse-cribs');
  const player = {
    userId, username: user.username, hand: [], handCount: 5, isAI: false,
    spreads: [], hasDrawnThisTurn: false, hasTakenActionThisTurn: false,
    hasDiscardedThisTurn: false, currentBuyIn: 5,
  };
  const state = {
    tableId: preferredId, revision: 1, status: 'in-progress', players: [player, {
      ...player, userId: fallbackId, username: 'Opponent', isAI: true,
    }], currentPlayerIndex: 0, currentDealerIndex: 1, deckCount: 0, discardPile: [],
    turn: 2, turnDurationMs: 60000, turnExpiresAt: Date.now() + 60000,
    baseStake: 5, pot: 10, lockedAntes: {}, lastAction: null, roundEndedBy: null,
  };
  act(() => socket.receive('initialGameState', state));
  const deck = screen.getByRole('button', { name: 'Draw from deck' });
  expect(Boolean(deck.closest('.rt-portrait'))).toBe(portrait);
  const draws = () => socket.emit.mock.calls.filter(([event]) => event === 'drawCard');
  fireEvent.click(deck);
  expect(draws()).toEqual([['drawCard', { tableId: preferredId, userId, source: 'deck', expectedRevision: 1 }]]);

  act(() => socket.receive('gameStateUpdate', { ...state, revision: 2, currentPlayerIndex: 1, deckCount: 12 }));
  fireEvent.click(deck);
  expect(draws()).toHaveLength(1);

  act(() => socket.receive('gameStateUpdate', { ...state, revision: 3, deckCount: 12,
    players: [{ ...player, hasDrawnThisTurn: true }, state.players[1]],
  }));
  fireEvent.click(deck);
  expect(draws()).toHaveLength(1);

  act(() => socket.receive('gameStateUpdate', { ...state, revision: 4, deckCount: 12 }));
  fireEvent.click(deck);
  expect(draws()).toHaveLength(2);
  expect(draws()[1][1]).toEqual({ tableId: preferredId, userId, source: 'deck', expectedRevision: 4 });
});

test('Run It Back counts each settled hand once across readiness and socket resync', () => {
  const socket = renderTable('?entry=browse-cribs');
  const player = {
    userId, username: user.username, hand: [], handCount: 5, isAI: false,
    spreads: [], hasDrawnThisTurn: false, hasTakenActionThisTurn: false,
    hasDiscardedThisTurn: false, currentBuyIn: 1000,
  };
  const state = {
    tableId: preferredId, roundId: 'hand-one', revision: 1, status: 'in-progress',
    players: [player, { ...player, userId: fallbackId, username: 'Opponent', isAI: true }],
    currentPlayerIndex: 0, currentDealerIndex: 1, deckCount: 1, discardPile: [],
    turn: 2, turnDurationMs: 60000, turnExpiresAt: Date.now() + 60000,
    baseStake: 1000, pot: 2000, lockedAntes: {}, lastAction: null, roundEndedBy: null,
  };
  act(() => socket.receive('initialGameState', state));
  expect(screen.getByText(/Hand 1 of \d+/)).toBeTruthy();
  const finished = { ...state, revision: 2, status: 'round-end', deckCount: 0,
    roundEndedBy: 'DECK_EMPTY', roundWinnerId: userId, roundSettlementStatus: 'settled',
    lastAction: { type: 'deckEmpty', timestamp: Date.now(), payload: { winnerId: userId } },
    handScores: { [userId]: 10, [fallbackId]: 20 }, payouts: { [userId]: 2000 },
  };
  act(() => socket.receive('gameStateUpdate', finished));
  expect(screen.getByText(/Hand 1\/\d+ Complete/)).toBeTruthy();
  const ready = { ...finished, revision: 3, roundReadyDeadline: Date.now() + 25000,
    roundReadyPlayerIds: [fallbackId] };
  act(() => socket.receive('gameStateUpdate', ready));
  expect(screen.getByText(/Hand 1\/\d+ Complete/)).toBeTruthy();
  act(() => socket.receive('gameStateUpdate', { ...ready, revision: 4, roundReadyPlayerIds: [fallbackId, userId] }));
  expect(screen.getByText(/Hand 1\/\d+ Complete/)).toBeTruthy();
  const next = { ...state, revision: 5, roundId: 'hand-two', turn: 1, deckCount: 30 };
  act(() => socket.receive('initialGameState', next));
  expect(screen.getByText(/Hand 2 of \d+/)).toBeTruthy();
  act(() => socket.receive('gameStateUpdate', next));
  act(() => socket.receive('gameStateUpdate', ready));
  expect(screen.getByText(/Hand 2 of \d+/)).toBeTruthy();
  act(() => socket.receive('gameStateUpdate', { ...finished, revision: 6, roundId: 'hand-two' }));
  expect(screen.getByText(/Hand 2\/\d+ Complete/)).toBeTruthy();
});
