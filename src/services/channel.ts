import type { EncryptedEnvelope, WirePayload } from '../types/chat';
import { decryptPayload, encryptPayload } from '../lib/crypto';

export interface EncryptedTransport {
  send: (payload: WirePayload) => Promise<void>;
  close: () => void;
}

export function createBroadcastTransport(
  roomId: string,
  participantId: string,
  key: CryptoKey,
  onMessage: (payload: WirePayload) => void,
  onDecryptError?: () => void
): EncryptedTransport {
  if (typeof BroadcastChannel === 'undefined') {
    return {
      send: async () => undefined,
      close: () => undefined,
    };
  }

  const channel = new BroadcastChannel(`ghostchat:${roomId}`);
  let closed = false;

  const handleMessage = (event: MessageEvent<EncryptedEnvelope>) => {
    if (closed) return;
    const envelope = event.data;
    if (
      !envelope ||
      envelope.roomId !== roomId ||
      envelope.from === participantId ||
      typeof envelope.iv !== 'string' ||
      typeof envelope.ciphertext !== 'string'
    ) {
      return;
    }

    void decryptPayload(key, envelope)
      .then((payload) => {
        if (!closed) {
          onMessage(payload);
        }
      })
      .catch(() => {
        if (!closed && onDecryptError) {
          onDecryptError();
        }
      });
  };

  channel.addEventListener('message', handleMessage);

  return {
    send: async (payload: WirePayload) => {
      if (closed) return;
      const envelope = await encryptPayload(key, roomId, participantId, payload);
      if (!closed) {
        channel.postMessage(envelope);
      }
    },
    close: () => {
      closed = true;
      channel.removeEventListener('message', handleMessage);
      channel.close();
    },
  };
}
