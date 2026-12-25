import type { EncryptedEnvelope, RelayStatus, WirePayload } from '../types/chat';
import {
  decryptPayload,
  deriveRelayTopic,
  encodeRoomIdAad,
  encryptPayload,
} from '../lib/crypto';
import { createMqttRelayClient, type MqttRelayClient } from './mqttClient';

/**
 * Dual redundant global TLS WebSocket relays (zero config, zero rate limits).
 * Every envelope is encrypted ONCE with AES-256-GCM before fan-out and deduplicated
 * by its unique 96-bit IV, so whichever path delivers first wins instantly:
 *   - BroadcastChannel: <1ms across tabs in the same browser
 *   - EMQX + HiveMQ WSS: fastest cross-device/cross-network path (~100-130ms one-way)
 */
const RELAY_URLS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
] as const;

const MAX_SEEN_IVS = 2500;

export interface EncryptedTransport {
  send: (payload: WirePayload) => Promise<void>;
  reconnectNow: () => void;
  close: () => void;
}

interface HybridTransportOptions {
  roomId: string;
  keyString: string;
  participantId: string;
  key: CryptoKey;
  onMessage: (payload: WirePayload) => void;
  onRelayStatusChange: (status: RelayStatus) => void;
  onDecryptError?: () => void;
}

export async function createHybridTransport({
  roomId,
  keyString,
  participantId,
  key,
  onMessage,
  onRelayStatusChange,
  onDecryptError,
}: HybridTransportOptions): Promise<EncryptedTransport> {
  const roomIdBytes = encodeRoomIdAad(roomId);
  const relayTopic = await deriveRelayTopic(roomId, keyString);

  let closed = false;
  const seenIvs = new Set<string>();
  const ivOrder: string[] = [];

  const markSeen = (iv: string): boolean => {
    if (seenIvs.has(iv)) return false;
    seenIvs.add(iv);
    ivOrder.push(iv);
    if (ivOrder.length > MAX_SEEN_IVS) {
      const oldest = ivOrder.shift();
      if (oldest) seenIvs.delete(oldest);
    }
    return true;
  };

  const handleRawEnvelope = (envelope: unknown) => {
    if (closed || !envelope || typeof envelope !== 'object') return;
    const candidate = envelope as Partial<EncryptedEnvelope>;
    if (typeof candidate.i !== 'string' || typeof candidate.c !== 'string') return;
    if (!markSeen(candidate.i)) return;

    void decryptPayload(key, roomIdBytes, { i: candidate.i, c: candidate.c })
      .then((payload) => {
        if (closed) return;
        const senderId =
          payload.type === 'hello' || payload.type === 'hello_ack'
            ? payload.sender.id
            : payload.senderId;
        if (senderId === participantId) return;
        onMessage(payload);
      })
      .catch(() => {
        if (!closed && onDecryptError) {
          onDecryptError();
        }
      });
  };

  // 1) Local same-browser fast path (<1ms)
  const localChannel =
    typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`ghostchat:${roomId}`)
      : null;

  const handleLocalMessage = (event: MessageEvent<EncryptedEnvelope>) => {
    handleRawEnvelope(event.data);
  };
  localChannel?.addEventListener('message', handleLocalMessage);

  // 2) Parallel cross-device TLS WebSocket relays
  const relayStatuses = new Map<string, boolean>();
  const relays: MqttRelayClient[] = [];
  let hasConnectedOnce = false;

  const reportRelayStatus = () => {
    if (closed) return;
    let onlineCount = 0;
    relayStatuses.forEach((isUp) => {
      if (isUp) onlineCount += 1;
    });
    if (onlineCount > 0) {
      hasConnectedOnce = true;
      onRelayStatusChange('online');
    } else if (hasConnectedOnce) {
      onRelayStatusChange('offline');
    } else {
      onRelayStatusChange('connecting');
    }
  };

  onRelayStatusChange('connecting');

  for (const url of RELAY_URLS) {
    relayStatuses.set(url, false);
    const client = createMqttRelayClient({
      url,
      topic: relayTopic,
      onMessage: (rawText) => {
        try {
          handleRawEnvelope(JSON.parse(rawText) as unknown);
        } catch {
          // Ignore malformed JSON frames
        }
      },
      onStatusChange: (connected) => {
        relayStatuses.set(url, connected);
        reportRelayStatus();
      },
    });
    relays.push(client);
  }

  return {
    send: async (payload: WirePayload) => {
      if (closed) return;
      const envelope = await encryptPayload(key, roomIdBytes, payload);
      if (closed) return;

      // Record IV before fan-out so self-echoes drop in O(1)
      markSeen(envelope.i);

      // Instant local same-browser delivery (<1ms)
      try {
        localChannel?.postMessage(envelope);
      } catch {
        // Ignore closed channel
      }

      // Parallel cross-device relay fan-out (serialized once)
      const serialized = JSON.stringify(envelope);
      for (let i = 0; i < relays.length; i += 1) {
        relays[i].publish(serialized);
      }
    },
    reconnectNow: () => {
      for (let i = 0; i < relays.length; i += 1) {
        relays[i].reconnectNow();
      }
    },
    close: () => {
      closed = true;
      if (localChannel) {
        localChannel.removeEventListener('message', handleLocalMessage);
        localChannel.close();
      }
      for (let i = 0; i < relays.length; i += 1) {
        relays[i].close();
      }
      relays.length = 0;
      seenIvs.clear();
      ivOrder.length = 0;
    },
  };
}
