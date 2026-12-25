/**
 * Minimal, zero-dependency MQTT 3.1.1 client over WebSocket (WSS).
 * Supports proper multi-frame buffering, variable-length encoding, keepalive pings,
 * stale-connection recovery, outbox flush on connect, and exponential backoff reconnect.
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const PACKET_CONNECT = 0x10;
const PACKET_CONNACK = 2;
const PACKET_PUBLISH_TYPE = 3;
const PACKET_PUBLISH = 0x30;
const PACKET_SUBSCRIBE = 0x82;
const PACKET_SUBACK = 9;
const PACKET_PINGREQ = 0xc0;
const PACKET_PINGRESP = 13;
const PACKET_DISCONNECT = 0xe0;

const KEEPALIVE_SECONDS = 25;
const PING_INTERVAL_MS = 20_000;
const PING_TIMEOUT_MS = 10_000;
const MAX_BACKOFF_MS = 12_000;
const MAX_OUTBOX_SIZE = 40;

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let value = length;
  do {
    let digit = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) digit |= 128;
    bytes.push(digit);
  } while (value > 0);
  return bytes;
}

function encodeUtf8String(value: string): Uint8Array {
  const body = textEncoder.encode(value);
  const out = new Uint8Array(2 + body.byteLength);
  out[0] = (body.byteLength >> 8) & 0xff;
  out[1] = body.byteLength & 0xff;
  out.set(body, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (let i = 0; i < parts.length; i += 1) {
    total += parts[i].byteLength;
  }
  const buffer = new ArrayBuffer(total);
  const out = new Uint8Array(buffer);
  let offset = 0;
  for (let i = 0; i < parts.length; i += 1) {
    out.set(parts[i], offset);
    offset += parts[i].byteLength;
  }
  return out;
}

function buildPacket(headerByte: number, payloadParts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let remaining = 0;
  for (let i = 0; i < payloadParts.length; i += 1) {
    remaining += payloadParts[i].byteLength;
  }
  const header = new Uint8Array([headerByte, ...encodeRemainingLength(remaining)]);
  return concatBytes([header, ...payloadParts]);
}

function buildConnectPacket(clientId: string): Uint8Array<ArrayBuffer> {
  const protoName = encodeUtf8String('MQTT');
  // Protocol Level 4 (3.1.1), Clean Session (0x02), Keep Alive
  const meta = new Uint8Array([4, 0x02, (KEEPALIVE_SECONDS >> 8) & 0xff, KEEPALIVE_SECONDS & 0xff]);
  const clientIdBytes = encodeUtf8String(clientId);
  return buildPacket(PACKET_CONNECT, [protoName, meta, clientIdBytes]);
}

function buildSubscribePacket(packetId: number, topic: string): Uint8Array<ArrayBuffer> {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0]);
  return buildPacket(PACKET_SUBSCRIBE, [pid, topicBytes, qos]);
}

function buildPublishPacket(topic: string, payload: string): Uint8Array<ArrayBuffer> {
  const topicBytes = encodeUtf8String(topic);
  const body = textEncoder.encode(payload);
  return buildPacket(PACKET_PUBLISH, [topicBytes, body]);
}

function generateClientId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += bytes[i].toString(16).padStart(2, '0');
  }
  return `gc_${suffix}`;
}

export interface MqttRelayClient {
  publish: (payload: string) => boolean;
  isConnected: () => boolean;
  reconnectNow: () => void;
  close: () => void;
}

interface MqttRelayOptions {
  url: string;
  topic: string;
  onMessage: (payload: string) => void;
  onStatusChange: (connected: boolean) => void;
}

export function createMqttRelayClient({
  url,
  topic,
  onMessage,
  onStatusChange,
}: MqttRelayOptions): MqttRelayClient {
  let ws: WebSocket | null = null;
  let closed = false;
  let ready = false;
  let packetId = 1;
  let attempt = 0;
  let reconnectTimer: number | null = null;
  let pingInterval: number | null = null;
  let pingTimeout: number | null = null;
  let rxBuffer: Uint8Array = new Uint8Array(0);
  const outbox: string[] = [];

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingInterval !== null) {
      window.clearInterval(pingInterval);
      pingInterval = null;
    }
    if (pingTimeout !== null) {
      window.clearTimeout(pingTimeout);
      pingTimeout = null;
    }
  };

  const setReady = (next: boolean) => {
    if (ready !== next) {
      ready = next;
      onStatusChange(next);
    }
  };

  const flushOutbox = () => {
    if (!ready || !ws || ws.readyState !== WebSocket.OPEN) return;
    while (outbox.length > 0) {
      const next = outbox.shift();
      if (next !== undefined) {
        try {
          ws.send(buildPublishPacket(topic, next));
        } catch {
          break;
        }
      }
    }
  };

  const startKeepalive = () => {
    if (pingInterval !== null) {
      window.clearInterval(pingInterval);
    }
    pingInterval = window.setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      try {
        ws.send(new Uint8Array([PACKET_PINGREQ, 0x00]));
      } catch {
        ws.close();
        return;
      }
      if (pingTimeout !== null) {
        window.clearTimeout(pingTimeout);
      }
      pingTimeout = window.setTimeout(() => {
        // Stale socket: force reconnect
        if (ws) {
          ws.close();
        }
      }, PING_TIMEOUT_MS);
    }, PING_INTERVAL_MS);
  };

  const handlePacket = (headerByte: number, body: Uint8Array) => {
    const packetType = headerByte >> 4;

    if (packetType === PACKET_CONNACK) {
      const returnCode = body.byteLength >= 2 ? body[1] : 1;
      if (returnCode === 0 && ws && ws.readyState === WebSocket.OPEN) {
        const id = packetId;
        packetId = (packetId % 65530) + 1;
        ws.send(buildSubscribePacket(id, topic));
        startKeepalive();
      } else if (ws) {
        ws.close();
      }
      return;
    }

    if (packetType === PACKET_SUBACK) {
      attempt = 0;
      setReady(true);
      flushOutbox();
      return;
    }

    if (packetType === PACKET_PINGRESP) {
      if (pingTimeout !== null) {
        window.clearTimeout(pingTimeout);
        pingTimeout = null;
      }
      return;
    }

    if (packetType === PACKET_PUBLISH_TYPE) {
      if (body.byteLength < 2) return;
      const qos = (headerByte >> 1) & 0x03;
      const topicLength = (body[0] << 8) | body[1];
      let offset = 2 + topicLength;
      if (qos > 0) {
        offset += 2;
      }
      if (offset > body.byteLength) return;
      const payloadText = textDecoder.decode(body.subarray(offset));
      onMessage(payloadText);
    }
  };

  const processBuffer = () => {
    while (rxBuffer.byteLength >= 2) {
      let multiplier = 1;
      let remainingLength = 0;
      let index = 1;
      let hasLength = false;

      while (index < rxBuffer.byteLength && index <= 4) {
        const encodedByte = rxBuffer[index];
        remainingLength += (encodedByte & 0x7f) * multiplier;
        index += 1;
        if ((encodedByte & 0x80) === 0) {
          hasLength = true;
          break;
        }
        multiplier *= 128;
      }

      if (!hasLength) return;

      const totalPacketLength = index + remainingLength;
      if (rxBuffer.byteLength < totalPacketLength) return;

      const headerByte = rxBuffer[0];
      const body = rxBuffer.subarray(index, totalPacketLength);
      rxBuffer = rxBuffer.subarray(totalPacketLength);
      handlePacket(headerByte, body);
    }
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const delay = Math.min(800 * Math.pow(1.6, attempt), MAX_BACKOFF_MS);
    attempt += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (closed) return;
    clearTimers();
    rxBuffer = new Uint8Array(0);

    let socket: WebSocket;
    try {
      socket = new WebSocket(url, 'mqtt');
    } catch {
      setReady(false);
      scheduleReconnect();
      return;
    }

    socket.binaryType = 'arraybuffer';
    ws = socket;

    socket.onopen = () => {
      if (closed || ws !== socket) return;
      try {
        socket.send(buildConnectPacket(generateClientId()));
      } catch {
        socket.close();
      }
    };

    socket.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (closed || ws !== socket) return;
      const chunk = new Uint8Array(event.data);
      if (rxBuffer.byteLength === 0) {
        rxBuffer = chunk;
      } else {
        rxBuffer = concatBytes([rxBuffer, chunk]);
      }
      processBuffer();
    };

    socket.onerror = () => {
      if (ws === socket) {
        socket.close();
      }
    };

    socket.onclose = () => {
      if (ws !== socket) return;
      ws = null;
      if (pingInterval !== null) {
        window.clearInterval(pingInterval);
        pingInterval = null;
      }
      if (pingTimeout !== null) {
        window.clearTimeout(pingTimeout);
        pingTimeout = null;
      }
      setReady(false);
      scheduleReconnect();
    };
  };

  connect();

  return {
    publish: (payload: string) => {
      if (closed) return false;
      if (ready && ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(buildPublishPacket(topic, payload));
          return true;
        } catch {
          return false;
        }
      }
      if (outbox.length >= MAX_OUTBOX_SIZE) {
        outbox.shift();
      }
      outbox.push(payload);
      return false;
    },
    isConnected: () => ready,
    reconnectNow: () => {
      if (closed || ready) return;
      attempt = 0;
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
      } else {
        connect();
      }
    },
    close: () => {
      closed = true;
      clearTimers();
      setReady(false);
      outbox.length = 0;
      const current = ws;
      ws = null;
      if (current) {
        try {
          if (current.readyState === WebSocket.OPEN) {
            current.send(new Uint8Array([PACKET_DISCONNECT, 0x00]));
          }
          current.close();
        } catch {
          // Ignore close errors
        }
      }
    },
  };
}
