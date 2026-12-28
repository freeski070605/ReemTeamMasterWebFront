import React from 'react';
import { ArrowRight, Crown, Eye, Lock, Send, Users } from 'lucide-react';
import { RtcAdmissionEligibility } from '../../api/lobby';
import { Table } from '../../types/game';
import { getModeBadge, getStakeDisplay, getTableDisplayName } from '../../branding/modeCopy';
import { getCribIdentity } from '../../utils/cribIdentity';
import { Button } from '../ui/Button';

interface LobbyCribCardProps {
  table: Table;
  recommended: boolean;
  joinable: boolean;
  reconnect: boolean;
  admission?: RtcAdmissionEligibility;
  admissionLoading?: boolean;
  onJoin: () => void;
  onInvite: () => void;
  onSpectate?: () => void;
}

export const LobbyCribCard: React.FC<LobbyCribCardProps> = ({ table, recommended, joinable, reconnect, admission, admissionLoading, onJoin, onInvite, onSpectate }) => {
  const stake = getStakeDisplay(table.stake, table.mode);
  const identity = getCribIdentity(table);
  const privateRoom = Boolean(table.isPrivate || table.mode === 'PRIVATE_USD_TABLE');
  const publicRtc = !privateRoom && table.mode !== 'USD_CONTEST';
  const insufficient = publicRtc && admission?.canAfford === false;
  const available = Math.max(0, table.maxPlayers - table.currentPlayerCount);
  const live = table.status === 'in-game';
  const tone = privateRoom || identity.eventType === 'crown_room'
    ? 'from-amber-950/95 to-black/50'
    : identity.eventType === 'quick_smoke' ? 'from-emerald-950/95 to-black/50' : 'from-slate-900/95 to-black/50';

  return (
    <article className={`rt-panel-strong flex min-w-0 flex-col overflow-hidden rounded-2xl ${recommended ? 'border-amber-300/50' : ''}`}>
      <div className="relative flex min-h-[132px] flex-col justify-between gap-4 overflow-hidden p-4" style={{ backgroundImage: "url('/assets/table-room.webp')", backgroundSize: 'cover', backgroundPosition: 'center' }}>
        <div className={`absolute inset-0 bg-gradient-to-r ${tone}`} />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/60 px-2.5 py-1 text-xs text-white">
            {privateRoom ? <Lock className="h-3 w-3" /> : <Users className="h-3 w-3" />}
            {privateRoom ? 'Private · Invite only' : 'Public'}
          </span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${live ? 'bg-amber-300 text-black' : 'bg-emerald-950 text-emerald-200'}`}>{live ? 'In game' : 'Waiting'}</span>
        </div>
        <div className="relative">
          <div className="text-xs font-semibold text-amber-200">{recommended ? 'Recommended · ' : ''}{getModeBadge(table.mode)}</div>
          <h3 className="mt-1 break-words text-2xl rt-page-title">{getTableDisplayName(table)}</h3>
          <span className="text-xs text-white/70">Crib #{table._id.slice(-4).toUpperCase()}</span>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
          <div><div className="text-xs text-white/55">Stake</div><div className="text-2xl rt-page-title text-amber-300">{publicRtc && admission ? admission.stakeRtc.toLocaleString('en-US') : stake.amount}</div><div className="text-xs text-white/65">{publicRtc ? 'RTC' : stake.unit}</div></div>
          <div className="text-right"><div className="text-xs text-white/55">Occupancy</div><div className="text-xl rt-page-title">{table.currentPlayerCount}/{table.maxPlayers}</div><div className={`text-xs font-semibold ${available ? 'text-emerald-300' : 'text-white/60'}`}>{available ? `${available} seat${available === 1 ? '' : 's'} open` : 'Full'}</div></div>
        </div>
        <div className="flex gap-2" aria-label={`${table.currentPlayerCount} of ${table.maxPlayers} seats occupied`}>
          {Array.from({ length: table.maxPlayers }, (_, index) => <span key={index} className={`h-2 flex-1 rounded-full ${index < table.currentPlayerCount ? 'bg-amber-300' : 'bg-white/10'}`} />)}
        </div>
        {publicRtc && <div className="space-y-1 text-sm" aria-live="polite">
          <div className="text-white/70">Minimum to sit {admission ? `${admission.requiredRtc.toLocaleString('en-US')} RTC` : 'unavailable'}</div>
          <div className={insufficient ? 'text-red-300' : admission?.canAfford ? 'text-emerald-300' : 'text-white/65'}>
            {admissionLoading && admission?.canAfford == null ? 'Checking RTC balance...' : admission?.canAfford === true ? 'You can afford admission' : insufficient ? `Insufficient balance. ${admission?.additionalRtc?.toLocaleString('en-US')} RTC more needed` : 'RTC balance unavailable'}
          </div>
        </div>}
        {table.crownHolder && <div className="flex items-center gap-2 text-sm text-amber-200"><Crown className="h-4 w-4 shrink-0" />{table.crownHolder}</div>}
        {table.hostNote && <p className="break-words text-sm text-white/65">{table.hostNote}</p>}
        <div className="mt-auto grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button className={onSpectate ? '' : 'sm:col-span-2'} disabled={(!joinable || insufficient) && !reconnect} onClick={onJoin}>{reconnect ? 'Reconnect' : insufficient ? 'Insufficient RTC' : joinable ? 'Join Crib' : available ? 'Seat Unavailable' : 'Crib Full'}<ArrowRight className="ml-1 h-4 w-4" /></Button>
          {onSpectate && <Button variant="secondary" onClick={onSpectate}><Eye className="mr-1 h-4 w-4" />Spectate</Button>}
          <Button className="sm:col-span-2" variant="ghost" onClick={onInvite}><Send className="mr-2 h-4 w-4" />Invite Crew</Button>
        </div>
      </div>
    </article>
  );
};
