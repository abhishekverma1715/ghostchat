import { ArrowLeft, Info, LogOut, Phone, UserPlus, Video } from 'lucide-react';
import type { ConnectionState, Participant, RelayStatus } from '../../types/chat';
import type { CallType } from '../../types/call';
import { ConnectionStatus } from './ConnectionStatus';
import { EncryptionBadge } from './EncryptionBadge';

interface ChatHeaderProps {
  peer: Participant | null;
  roomId: string;
  connectionState: ConnectionState;
  relayStatus: RelayStatus;
  peerTyping: boolean;
  canStartCall: boolean;
  inActiveCall: boolean;
  onStartCall: (type: CallType) => void;
  onOpenInfo: () => void;
  onOpenInvite: () => void;
  onLeave: () => void;
}

export function ChatHeader({
  peer,
  roomId,
  connectionState,
  relayStatus,
  peerTyping,
  canStartCall,
  inActiveCall,
  onStartCall,
  onOpenInfo,
  onOpenInvite,
  onLeave,
}: ChatHeaderProps) {
  const displayName = peer?.name ?? `Room ${roomId}`;
  const initials = peer?.initials ?? 'GC';
  const avatarColor = peer?.avatarColor ?? '#64748B';

  return (
    <header className="relative z-10 shrink-0 h-[58px] px-2.5 sm:px-4 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-surface)]">
      {/* Left: Back (mobile) + Avatar + Peer info */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave chat"
          className="md:hidden h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenInfo}
          aria-label="Open session information"
          className="flex items-center gap-2.5 min-w-0 rounded-lg py-1 px-1.5 -mx-1.5 hover:bg-[var(--bg-surface-hover)] transition-colors text-left"
        >
          <span className="relative shrink-0">
            <span
              className="h-9 w-9 rounded-full inline-flex items-center justify-center text-[12px] font-semibold text-white select-none"
              style={{ backgroundColor: avatarColor }}
              aria-hidden="true"
            >
              {initials}
            </span>
            {peer?.online && (
              <span
                className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[var(--online)] ring-2 ring-[var(--bg-surface)]"
                aria-hidden="true"
              />
            )}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                {displayName}
              </h1>
            </div>
            <ConnectionStatus
              state={connectionState}
              relayStatus={relayStatus}
              peerOnline={peer?.online}
              isTyping={peerTyping}
              compact
              className="mt-0.5"
            />
          </div>
        </button>
      </div>

      {/* Right: Call actions + Encryption badge + Actions */}
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        {peer && (
          <>
            <button
              type="button"
              disabled={!canStartCall && !inActiveCall}
              onClick={() => onStartCall('audio')}
              aria-label="Start encrypted audio call"
              title={
                inActiveCall
                  ? 'Call active'
                  : canStartCall
                    ? 'Audio call'
                    : 'Calls require exactly two online participants'
              }
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors disabled:opacity-40"
            >
              <Phone className="h-[17px] w-[17px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canStartCall && !inActiveCall}
              onClick={() => onStartCall('video')}
              aria-label="Start encrypted video call"
              title={
                inActiveCall
                  ? 'Call active'
                  : canStartCall
                    ? 'Video call'
                    : 'Calls require exactly two online participants'
              }
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors disabled:opacity-40"
            >
              <Video className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </>
        )}

        <EncryptionBadge compact label="E2EE" className="hidden lg:inline-flex mx-1" />

        {!peer && (
          <button
            type="button"
            onClick={onOpenInvite}
            aria-label="Share invite link"
            title="Invite participant"
            className="h-9 w-9 sm:w-auto sm:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
          >
            <UserPlus className="h-[17px] w-[17px]" aria-hidden="true" />
            <span className="hidden lg:inline">Invite</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenInfo}
          aria-label="Session details"
          title="Session details"
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors md:hidden"
        >
          <Info className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave chat and end session"
          title="Leave Chat"
          className="hidden md:inline-flex h-9 px-3 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-[var(--danger)] border border-transparent hover:bg-[var(--danger-soft)] transition-colors"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Leave Chat</span>
        </button>
      </div>
    </header>
  );
}
