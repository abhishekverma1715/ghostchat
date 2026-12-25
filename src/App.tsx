import { useCallback, useEffect, useState } from 'react';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { useChatSession } from './hooks/useChatSession';
import { LandingPage } from './components/landing/LandingPage';
import { ChatLayout } from './components/chat/ChatLayout';
import { SessionEndedScreen } from './components/chat/SessionEndedScreen';
import { CreateRoomDialog } from './components/dialogs/CreateRoomDialog';
import { InviteLinkDialog } from './components/dialogs/InviteLinkDialog';
import { JoinRoomDialog } from './components/dialogs/JoinRoomDialog';
import { LeaveConfirmDialog } from './components/dialogs/LeaveConfirmDialog';
import { ToastContainer } from './components/ui/ToastContainer';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const { toasts, showToast, dismissToast } = useToast();
  const chat = useChatSession({ onNotify: showToast });

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const { showInviteOnEnter, view: chatView, session: chatSession, consumeInviteFlag } = chat;

  useEffect(() => {
    if (showInviteOnEnter && chatView === 'chat' && chatSession) {
      setInviteOpen(true);
      consumeInviteFlag();
    }
  }, [showInviteOnEnter, chatView, chatSession, consumeInviteFlag]);

  const handleCopyMessage = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      showToast('Message copied', 'success');
    },
    [showToast]
  );

  const handleConfirmLeave = useCallback(() => {
    setLeaveOpen(false);
    setInviteOpen(false);
    chat.leaveSession();
  }, [chat]);

  return (
    <>
      {chat.view === 'landing' && (
        <LandingPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onCreateRoom={() => setCreateOpen(true)}
          onOpenJoin={() => setJoinOpen(true)}
        />
      )}

      {chat.view === 'chat' && chat.session && chat.self && (
        <ChatLayout
          session={chat.session}
          self={chat.self}
          peer={chat.peer}
          peerCount={chat.peerCount}
          messages={chat.messages}
          connectionState={chat.connectionState}
          relayStatus={chat.relayStatus}
          peerTyping={chat.peerTyping}
          replyTarget={chat.replyTarget}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSend={chat.sendMessage}
          onTyping={chat.notifyTyping}
          onReply={chat.setReplyTarget}
          onReact={chat.toggleReaction}
          onCopy={(text) => void handleCopyMessage(text)}
          onOpenInvite={() => setInviteOpen(true)}
          onStartDemoPeer={chat.startDemoPeer}
          onRequestLeave={() => setLeaveOpen(true)}
          onCopied={(msg) => showToast(msg, 'success')}
        />
      )}

      {chat.view === 'ended' && chat.endedSummary && (
        <SessionEndedScreen
          summary={chat.endedSummary}
          theme={theme}
          onToggleTheme={toggleTheme}
          onCreateNew={() => setCreateOpen(true)}
          onReturnHome={chat.returnHome}
        />
      )}

      <CreateRoomDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={chat.createRoom}
      />

      <JoinRoomDialog
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoin={chat.joinRoom}
      />

      <InviteLinkDialog
        open={inviteOpen}
        session={chat.session}
        onClose={() => setInviteOpen(false)}
        onCopied={(msg) => showToast(msg, 'success')}
      />

      <LeaveConfirmDialog
        open={leaveOpen}
        roomId={chat.session?.roomId ?? ''}
        onClose={() => setLeaveOpen(false)}
        onConfirm={handleConfirmLeave}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
