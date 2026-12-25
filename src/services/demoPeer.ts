import type { Participant, WirePayload } from '../types/chat';
import { createParticipant } from '../lib/identity';

const DEMO_GREETINGS = [
  'Hey! Connected over the encrypted room. Everything we send stays in memory only.',
  'Good to see the handshake went through. Try replying, reacting with an emoji, or testing Shift+Enter for a multiline note.',
];

const DEMO_REPLIES = [
  'Got it — message came through cleanly.',
  'Makes sense. Once either of us leaves, this session key is wiped immediately.',
  'Looks crisp and responsive. You can also open the invite link in a second browser tab to test real cross-tab AES-256-GCM messaging.',
  'Confirmed. Let me know when you want to wrap up and close the room.',
  'Good point! I added a quick reaction on your last message so you can see the state update.',
];

export interface DemoPeerController {
  peer: Participant;
  start: () => void;
  notifyOutgoing: (messageId: string, text: string) => void;
  dispose: () => void;
}

export function createDemoPeer(
  onWirePayload: (payload: WirePayload) => void
): DemoPeerController {
  const peer = createParticipant('QuietOwl', 'demo_peer_owl');
  const timers = new Set<number>();
  let replyIndex = 0;
  let disposed = false;

  const schedule = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) {
        fn();
      }
    }, delayMs);
    timers.add(id);
  };

  return {
    peer,
    start: () => {
      schedule(() => {
        onWirePayload({ type: 'hello', sender: peer, sentAt: Date.now() });
      }, 250);

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: true });
      }, 900);

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: false });
        onWirePayload({
          type: 'message',
          messageId: `demo_${Date.now()}_1`,
          senderId: peer.id,
          senderName: peer.name,
          text: DEMO_GREETINGS[0],
          timestamp: Date.now(),
        });
      }, 2100);

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: true });
      }, 2800);

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: false });
        onWirePayload({
          type: 'message',
          messageId: `demo_${Date.now()}_2`,
          senderId: peer.id,
          senderName: peer.name,
          text: DEMO_GREETINGS[1],
          timestamp: Date.now(),
        });
      }, 4200);
    },
    notifyOutgoing: (messageId: string, text: string) => {
      schedule(() => {
        onWirePayload({ type: 'delivered', messageId, senderId: peer.id });
      }, 280);

      schedule(() => {
        onWirePayload({ type: 'read', messageIds: [messageId], senderId: peer.id });
      }, 780);

      const lower = text.toLowerCase();
      if (lower.includes('thanks') || lower.includes('nice') || lower.includes('great')) {
        schedule(() => {
          onWirePayload({
            type: 'reaction',
            messageId,
            emoji: '👍',
            senderId: peer.id,
          });
        }, 1200);
      }

      const replyText = DEMO_REPLIES[replyIndex % DEMO_REPLIES.length];
      replyIndex += 1;

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: true });
      }, 1150);

      schedule(() => {
        onWirePayload({ type: 'typing', senderId: peer.id, isTyping: false });
        onWirePayload({
          type: 'message',
          messageId: `demo_${Date.now()}_${replyIndex}`,
          senderId: peer.id,
          senderName: peer.name,
          text: replyText,
          timestamp: Date.now(),
          replyTo:
            replyIndex % 2 === 0
              ? {
                  messageId,
                  senderId: 'self',
                  senderName: 'You',
                  text: text.slice(0, 120),
                }
              : undefined,
        });
      }, 2400);
    },
    dispose: () => {
      disposed = true;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    },
  };
}
