import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { LobbyCribCard } from './LobbyCribCard';
import { Table } from '../../types/game';

const table: Table = {
  _id: 'crib1234', stake: 5, mode: 'FREE_RTC_TABLE', minPlayers: 2,
  maxPlayers: 4, currentPlayerCount: 1, status: 'waiting',
};
const admission = { stakeTier: 5, mode: 'FREE_RTC_TABLE' as const, stakeRtc: 5000, requiredRtc: 20000, canAfford: false, additionalRtc: 1 };

test('shows exact RTC amounts and preserves spectator access through balance refreshes', () => {
  const onJoin = jest.fn();
  const onSpectate = jest.fn();
  const props = { table, recommended: false, joinable: true, reconnect: false, onJoin, onSpectate, onInvite: jest.fn() };
  const { rerender } = render(<LobbyCribCard {...props} admission={admission} />);
  expect(screen.getByText('5,000')).toBeInTheDocument();
  expect(screen.getByText('Minimum to sit 20,000 RTC')).toBeInTheDocument();
  expect(screen.getByText(/1 RTC more needed/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Insufficient RTC' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Spectate' }));
  expect(onSpectate).toHaveBeenCalledTimes(1);
  rerender(<LobbyCribCard {...props} admission={admission} admissionLoading />);
  expect(screen.getByRole('button', { name: 'Insufficient RTC' })).toBeDisabled();
  rerender(<LobbyCribCard {...props} admission={{ ...admission, canAfford: true, additionalRtc: 0 }} />);
  expect(screen.getByText('You can afford admission')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Join Crib' }));
  expect(onJoin).toHaveBeenCalledTimes(1);
  rerender(<LobbyCribCard {...props} admission={{ ...admission, canAfford: null, additionalRtc: null }} />);
  expect(screen.getByText('RTC balance unavailable')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Join Crib' })).toBeEnabled();
  rerender(<LobbyCribCard {...props} admissionLoading />);
  expect(screen.getByText('Checking RTC balance...')).toBeInTheDocument();
  rerender(<LobbyCribCard {...props} admission={admission} reconnect />);
  expect(screen.getByRole('button', { name: 'Reconnect' })).toBeEnabled();
});
