import { useCallback, useEffect, useState } from 'react';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { useChatSession } from './hooks/useChatSession';
import { useCallSession } from './hooks/useCallSession';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { shareInviteLink } from './lib/share';
import { LandingPage } from './components/landing/LandingPage';
import { ChatLayout } from './components/chat/ChatLayout';
import { SessionEndedScreen } from './components/chat/SessionEndedScreen';
import { CreateRoomDialog } from './components/dialogs/CreateRoomDialog';
import { InviteLinkDialog } from './components/dialogs/InviteLinkDialog';
import { JoinRoomDialog } from './components/dialogs/JoinRoomDialog';
import { LeaveConfirmDialog } from './components/dialogs/LeaveConfirmDialog';
import { InstallAppDialog } from './components/dialogs/InstallAppDialog';
import { ToastContainer } from './components/ui/ToastContainer';

export function App() {
  const { theme, toggleTheme } = useTheme();
  const { toasts, showToast, dismissToast } = useToast();
  const install = useInstallPrompt();
  const chat = useChatSession({ onNotify: showToast });
  const call = useCallSession({
    session: chat.session,
    self: chat.self,
    peer: chat.peer,
    peerCount: chat.peerCount,
    sendSignal: chat.sendCallSignal,
    onNotify: showToast,
  });

  const { setCallSignalHandler } = chat;
  const { handleCallSignal } = call;

  useEffect(() => {
    setCallSignalHandler((signal) => {
      void handleCallSignal(signal);
    });
    return () => {
      setCallSignalHandler(null);
    };
  }, [handleCallSignal, setCallSignalHandler]);

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [shareAfterCreate, setShareAfterCreate] = useState(false);

  // Support PWA home-screen shortcut (/?action=new)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'new' && !window.location.hash) {
      setCreateOpen(true);
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const { showInviteOnEnter, view: chatView, session: chatSession, consumeInviteFlag } = chat;

  useEffect(() => {
    if (showInviteOnEnter && chatView === 'chat' && chatSession) {
      setInviteOpen(true);
      consumeInviteFlag();
      if (shareAfterCreate) {
        setShareAfterCreate(false);
        void shareInviteLink(chatSession.inviteUrl);
      }
    }
  }, [showInviteOnEnter, chatView, chatSession, consumeInviteFlag, shareAfterCreate]);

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

  const { forceTerminateForRoomExit } = call;
  const { leaveSession } = chat;

  const handleConfirmLeave = useCallback(() => {
    setLeaveOpen(false);
    setInviteOpen(false);
    forceTerminateForRoomExit();
    leaveSession();
  }, [forceTerminateForRoomExit, leaveSession]);

  return (
    <>
      {chat.view === 'landing' && (
        <LandingPage
          theme={theme}
          showInstallButton={!install.isInstalled}
          onToggleTheme={toggleTheme}
          onInstallApp={() => setInstallOpen(true)}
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
          call={{
            callState: call.callState,
            callType: call.callType,
            incomingCall: call.incomingCall,
            statusMessage: call.statusMessage,
            localStream: call.localStream,
            remoteStream: call.remoteStream,
            audioMuted: call.audioMuted,
            videoMuted: call.videoMuted,
            remoteMedia: call.remoteMedia,
            facingMode: call.facingMode,
            elapsedMs: call.elapsedMs,
            stats: call.stats,
            dtlsVerified: call.dtlsVerified,
            minimized: call.minimized,
            devices: call.devices,
            selectedAudioIn: call.selectedAudioIn,
            selectedVideoIn: call.selectedVideoIn,
            selectedAudioOut: call.selectedAudioOut,
            iceInfo: call.iceInfo,
            maximumPrivacyMode: call.maximumPrivacyMode,
            onSetMinimized: call.setMinimized,
            onSetMaximumPrivacyMode: call.setMaximumPrivacyMode,
            onStartCall: (type) => void call.startCall(type),
            onAcceptIncoming: () => void call.acceptIncomingCall(),
            onRejectIncoming: call.rejectIncomingCall,
            onEndCall: call.endOrCancelCall,
            onToggleMute: call.toggleMute,
            onToggleVideo: call.toggleVideo,
            onSwitchCamera: () => void call.switchCamera(),
            onSelectDevice: (kind, id) => void call.selectDevice(kind, id),
          }}
          onToggleTheme={toggleTheme}
          onSend={chat.sendMessage}
          onImageError={(msg) => showToast(msg, 'danger')}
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
        onCreate={async (displayName, shareImmediately) => {
          setShareAfterCreate(Boolean(shareImmediately));
          await chat.createRoom(displayName);
        }}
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

      <InstallAppDialog
        open={installOpen}
        isIos={install.isIos}
        canPromptDirectly={install.canPromptDirectly}
        onInstallNow={async () => {
          const outcome = await install.promptInstall();
          if (outcome === 'accepted') {
            setInstallOpen(false);
            showToast('GhostChat installed!', 'success');
          }
        }}
        onClose={() => setInstallOpen(false)}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
