import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallSignalPayload } from '../types/call';
import type {
  AppView,
  ChatMessage,
  ConnectionState,
  ImageAttachment,
  MessageReaction,
  Participant,
  RelayStatus,
  ReplyReference,
  SessionEndedSummary,
  SessionInfo,
  WirePayload,
} from '../types/chat';
import { isValidImageAttachment } from '../lib/image';
import {
  generateId,
  generateRoomCode,
  generateRoomKey,
  importRoomKey,
  isWebCryptoAvailable,
} from '../lib/crypto';
import { createParticipant } from '../lib/identity';
import { buildInviteUrl, clearRoomHash, parseRoomFromHash, setRoomHash } from '../lib/roomUrl';
import { createHybridTransport, type EncryptedTransport } from '../services/channel';
import { createDemoPeer, type DemoPeerController } from '../services/demoPeer';

const HELLO_RETRY_INTERVAL_MS = 3000;
const HELLO_ACK_COOLDOWN_MS = 4000;
const HEARTBEAT_INTERVAL_MS = 15_000;
const PEER_STALE_TIMEOUT_MS = 45_000;
const PEER_PRUNE_TIMEOUT_MS = 90_000;
const MAX_MESSAGE_LENGTH = 8000;

function toggleReactionList(
  reactions: MessageReaction[],
  emoji: string,
  userId: string
): MessageReaction[] {
  const existing = reactions.find((item) => item.emoji === emoji);
  if (!existing) {
    return [...reactions, { emoji, userIds: [userId] }];
  }
  const hasUser = existing.userIds.includes(userId);
  const nextUsers = hasUser
    ? existing.userIds.filter((id) => id !== userId)
    : [...existing.userIds, userId];

  if (nextUsers.length === 0) {
    return reactions.filter((item) => item.emoji !== emoji);
  }
  return reactions.map((item) =>
    item.emoji === emoji ? { ...item, userIds: nextUsers } : item
  );
}

interface UseChatSessionOptions {
  onNotify: (message: string, tone?: 'default' | 'success' | 'warning' | 'danger') => void;
}

export function useChatSession({ onNotify }: UseChatSessionOptions) {
  const [view, setView] = useState<AppView>('landing');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [self, setSelf] = useState<Participant | null>(null);
  const [peer, setPeer] = useState<Participant | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connectionState, setConnectionState] = useState<ConnectionState>('initializing');
  const [relayStatus, setRelayStatus] = useState<RelayStatus>('connecting');
  const [peerTyping, setPeerTyping] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyReference | null>(null);
  const [endedSummary, setEndedSummary] = useState<SessionEndedSummary | null>(null);
  const [showInviteOnEnter, setShowInviteOnEnter] = useState(false);

  const keyRef = useRef<CryptoKey | null>(null);
  const transportRef = useRef<EncryptedTransport | null>(null);
  const demoPeerRef = useRef<DemoPeerController | null>(null);
  const sessionRef = useRef<SessionInfo | null>(null);
  const selfRef = useRef<Participant | null>(null);
  const peersMapRef = useRef<Map<string, Participant>>(new Map());
  const primaryPeerIdRef = useRef<string | null>(null);
  const lastAckSentRef = useRef<Map<string, number>>(new Map());
  const messagesRef = useRef<ChatMessage[]>([]);
  const typingActiveRef = useRef(false);
  const typingTimeoutRef = useRef<number | null>(null);
  const peerTypingTimeoutRef = useRef<number | null>(null);
  const helloIntervalRef = useRef<number | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef(0);
  const autoHashCheckedRef = useRef(false);
  const sessionGenRef = useRef(0);
  const callSignalHandlerRef = useRef<((signal: CallSignalPayload) => void) | null>(null);

  sessionRef.current = session;
  selfRef.current = self;
  messagesRef.current = messages;

  const stopPresenceTimers = useCallback(() => {
    if (helloIntervalRef.current !== null) {
      window.clearInterval(helloIntervalRef.current);
      helloIntervalRef.current = null;
    }
    if (heartbeatIntervalRef.current !== null) {
      window.clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
  }, []);

  const teardownConnections = useCallback(() => {
    sessionGenRef.current += 1;
    stopPresenceTimers();
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (peerTypingTimeoutRef.current !== null) {
      window.clearTimeout(peerTypingTimeoutRef.current);
      peerTypingTimeoutRef.current = null;
    }
    typingActiveRef.current = false;
    demoPeerRef.current?.dispose();
    demoPeerRef.current = null;
    transportRef.current?.close();
    transportRef.current = null;
    keyRef.current = null;
    peersMapRef.current.clear();
    primaryPeerIdRef.current = null;
    lastAckSentRef.current.clear();
  }, [stopPresenceTimers]);

  const syncPrimaryPeer = useCallback(() => {
    const map = peersMapRef.current;
    let onlineCount = 0;
    map.forEach((p) => {
      if (p.online) onlineCount += 1;
    });
    setPeerCount(onlineCount);
    if (map.size === 0) {
      primaryPeerIdRef.current = null;
      setPeer(null);
      return;
    }

    // Stick stably to the first peer to avoid flipping names if >2 tabs join
    let chosen: Participant | undefined;
    if (primaryPeerIdRef.current) {
      chosen = map.get(primaryPeerIdRef.current);
    }
    if (!chosen || !chosen.online) {
      for (const candidate of map.values()) {
        if (candidate.online) {
          chosen = candidate;
          primaryPeerIdRef.current = candidate.id;
          break;
        }
      }
    }
    if (!chosen) {
      chosen = map.values().next().value;
      primaryPeerIdRef.current = chosen?.id ?? null;
    }
    if (chosen) {
      setPeer({ ...chosen });
      setConnectionState('connected');
    }
  }, []);

  const finalizeSession = useCallback(
    (reason: SessionEndedSummary['reason']) => {
      const currentSession = sessionRef.current;
      const userMessageCount = messagesRef.current.filter((m) => m.kind !== 'system').length;
      const durationMs = currentSession ? Date.now() - currentSession.createdAt : 0;

      teardownConnections();
      clearRoomHash();
      setPeerTyping(false);
      setReplyTarget(null);
      setConnectionState('ended');
      setRelayStatus('offline');
      setShowInviteOnEnter(false);
      setEndedSummary({
        roomId: currentSession?.roomId ?? '—',
        reason,
        durationMs,
        messageCount: userMessageCount,
        endedAt: Date.now(),
      });
      setMessages([]);
      setPeer(null);
      setPeerCount(0);
      setSession(null);
      setView('ended');
    },
    [teardownConnections]
  );

  const markMessagesRead = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setMessages((prev) =>
      prev.map((msg) =>
        idSet.has(msg.id) && msg.status !== 'read' ? { ...msg, status: 'read' } : msg
      )
    );
  }, []);

  const registerPeer = useCallback(
    (incomingPeer: Participant) => {
      peersMapRef.current.set(incomingPeer.id, {
        ...incomingPeer,
        online: true,
        lastSeen: Date.now(),
      });
      syncPrimaryPeer();
    },
    [syncPrimaryPeer]
  );

  const handleIncomingPayload = useCallback(
    (payload: WirePayload) => {
      const currentSelf = selfRef.current;
      if (!currentSelf) return;

      switch (payload.type) {
        case 'hello': {
          registerPeer(payload.sender);
          if (!demoPeerRef.current) {
            const now = Date.now();
            const lastAck = lastAckSentRef.current.get(payload.sender.id) ?? 0;
            if (now - lastAck >= HELLO_ACK_COOLDOWN_MS) {
              lastAckSentRef.current.set(payload.sender.id, now);
              void transportRef.current?.send({
                type: 'hello_ack',
                sender: currentSelf,
                sentAt: now,
              });
            }
          }
          break;
        }
        case 'hello_ack': {
          registerPeer(payload.sender);
          break;
        }
        case 'heartbeat': {
          const existing = peersMapRef.current.get(payload.senderId);
          if (existing) {
            peersMapRef.current.set(payload.senderId, {
              ...existing,
              online: true,
              lastSeen: Date.now(),
            });
            syncPrimaryPeer();
          }
          break;
        }
        case 'message': {
          setPeerTyping(false);
          if (peerTypingTimeoutRef.current !== null) {
            window.clearTimeout(peerTypingTimeoutRef.current);
            peerTypingTimeoutRef.current = null;
          }

          const existing = peersMapRef.current.get(payload.senderId);
          if (existing) {
            peersMapRef.current.set(payload.senderId, {
              ...existing,
              online: true,
              lastSeen: Date.now(),
            });
            syncPrimaryPeer();
          }

          const resolvedReply = payload.replyTo
            ? {
                ...payload.replyTo,
                senderName:
                  payload.replyTo.senderId === 'self'
                    ? currentSelf.name
                    : payload.replyTo.senderName,
                senderId:
                  payload.replyTo.senderId === 'self'
                    ? currentSelf.id
                    : payload.replyTo.senderId,
              }
            : undefined;

          const validatedImage = payload.image
            ? isValidImageAttachment(payload.image)
              ? payload.image
              : undefined
            : undefined;

          if (payload.image && !validatedImage) {
            break;
          }

          const incoming: ChatMessage = {
            id: payload.messageId,
            kind: validatedImage ? 'image' : 'text',
            senderId: payload.senderId,
            senderName: payload.senderName,
            text: payload.text,
            image: validatedImage,
            timestamp: payload.timestamp,
            replyTo: resolvedReply,
            reactions: [],
          };

          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });

          if (!demoPeerRef.current) {
            if (document.visibilityState === 'visible') {
              void transportRef.current?.send({
                type: 'read',
                messageIds: [payload.messageId],
                senderId: currentSelf.id,
              });
            } else {
              void transportRef.current?.send({
                type: 'delivered',
                messageId: payload.messageId,
                senderId: currentSelf.id,
              });
            }
          }
          break;
        }
        case 'delivered': {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === payload.messageId && msg.status !== 'read'
                ? { ...msg, status: 'delivered' }
                : msg
            )
          );
          break;
        }
        case 'read': {
          markMessagesRead(payload.messageIds);
          break;
        }
        case 'typing': {
          if (peerTypingTimeoutRef.current !== null) {
            window.clearTimeout(peerTypingTimeoutRef.current);
            peerTypingTimeoutRef.current = null;
          }
          setPeerTyping(payload.isTyping);
          if (payload.isTyping) {
            peerTypingTimeoutRef.current = window.setTimeout(() => {
              setPeerTyping(false);
            }, 5000);
          }
          break;
        }
        case 'reaction': {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === payload.messageId
                ? {
                    ...msg,
                    reactions: toggleReactionList(
                      msg.reactions,
                      payload.emoji,
                      payload.senderId
                    ),
                  }
                : msg
            )
          );
          break;
        }
        case 'leave': {
          peersMapRef.current.delete(payload.senderId);
          if (peersMapRef.current.size === 0) {
            finalizeSession('peer_left');
          } else {
            syncPrimaryPeer();
          }
          break;
        }
        case 'call_signal': {
          callSignalHandlerRef.current?.(payload.signal);
          break;
        }
      }
    },
    [finalizeSession, markMessagesRead, registerPeer, syncPrimaryPeer]
  );

  const sendHello = useCallback(() => {
    const currentSelf = selfRef.current;
    if (!currentSelf || demoPeerRef.current || !transportRef.current) return;
    void transportRef.current.send({
      type: 'hello',
      sender: currentSelf,
      sentAt: Date.now(),
    });
  }, []);

  const initSession = useCallback(
    async (options: {
      roomId: string;
      keyString: string;
      key: CryptoKey;
      isCreator: boolean;
      displayName?: string;
      autoOpenInvite?: boolean;
    }) => {
      teardownConnections();
      const myGen = sessionGenRef.current;

      const localParticipant = createParticipant(options.displayName);
      const inviteUrl = buildInviteUrl(options.roomId, options.keyString);

      keyRef.current = options.key;
      selfRef.current = localParticipant;
      setRoomHash(options.roomId, options.keyString);

      const nextSession: SessionInfo = {
        roomId: options.roomId,
        keyString: options.keyString,
        createdAt: Date.now(),
        isCreator: options.isCreator,
        inviteUrl,
        demoMode: false,
      };

      setSelf(localParticipant);
      setPeer(null);
      setPeerCount(0);
      setSession(nextSession);
      setEndedSummary(null);
      setReplyTarget(null);
      setPeerTyping(false);
      setConnectionState('waiting');
      setRelayStatus('connecting');
      setShowInviteOnEnter(Boolean(options.autoOpenInvite));
      setMessages([]);
      setView('chat');

      const transport = await createHybridTransport({
        roomId: options.roomId,
        keyString: options.keyString,
        participantId: localParticipant.id,
        key: options.key,
        onMessage: handleIncomingPayload,
        onRelayStatusChange: (status) => {
          if (sessionGenRef.current !== myGen) return;
          setRelayStatus(status);
          if (status === 'online' && peersMapRef.current.size === 0) {
            sendHello();
          }
        },
        onDecryptError: () => {
          onNotify('Ignored message with mismatched key.', 'warning');
        },
      });

      if (sessionGenRef.current !== myGen) {
        transport.close();
        return;
      }

      transportRef.current = transport;
      sendHello();

      // Retry hello only while no peer is online yet
      helloIntervalRef.current = window.setInterval(() => {
        if (demoPeerRef.current || !selfRef.current) return;
        let hasOnlinePeer = false;
        peersMapRef.current.forEach((p) => {
          if (p.online) hasOnlinePeer = true;
        });
        if (!hasOnlinePeer) {
          sendHello();
        }
      }, HELLO_RETRY_INTERVAL_MS);

      // Quiet heartbeat to keep presence accurate without chat spam
      heartbeatIntervalRef.current = window.setInterval(() => {
        if (demoPeerRef.current || !selfRef.current || !transportRef.current) return;
        if (peersMapRef.current.size === 0) return;

        void transportRef.current.send({
          type: 'heartbeat',
          senderId: selfRef.current.id,
          sentAt: Date.now(),
        });

        let changed = false;
        const now = Date.now();
        peersMapRef.current.forEach((p, id) => {
          const age = now - p.lastSeen;
          if (!p.online && age > PEER_PRUNE_TIMEOUT_MS) {
            // Prune closed/reloaded ghost tabs so peerCount stays accurate for calling
            peersMapRef.current.delete(id);
            changed = true;
          } else if (p.online && age > PEER_STALE_TIMEOUT_MS) {
            peersMapRef.current.set(id, { ...p, online: false });
            changed = true;
          }
        });
        if (changed) {
          syncPrimaryPeer();
        }
      }, HEARTBEAT_INTERVAL_MS);
    },
    [handleIncomingPayload, onNotify, sendHello, syncPrimaryPeer, teardownConnections]
  );

  const createRoom = useCallback(
    async (displayName?: string) => {
      if (!isWebCryptoAvailable()) {
        onNotify('Web Crypto API is required for encrypted rooms.', 'danger');
        return;
      }
      const roomId = generateRoomCode();
      const { key, keyString } = await generateRoomKey();
      await initSession({
        roomId,
        keyString,
        key,
        isCreator: true,
        displayName,
        autoOpenInvite: true,
      });
    },
    [initSession, onNotify]
  );

  const joinRoom = useCallback(
    async (roomId: string, keyString: string, displayName?: string) => {
      if (!isWebCryptoAvailable()) {
        onNotify('Web Crypto API is required for encrypted rooms.', 'danger');
        return false;
      }
      try {
        const key = await importRoomKey(keyString);
        await initSession({
          roomId: roomId.toUpperCase(),
          keyString,
          key,
          isCreator: false,
          displayName,
          autoOpenInvite: false,
        });
        return true;
      } catch {
        onNotify('Invalid room invitation link.', 'danger');
        return false;
      }
    },
    [initSession, onNotify]
  );

  const startDemoPeer = useCallback(() => {
    if (demoPeerRef.current || !sessionRef.current) return;
    stopPresenceTimers();
    setConnectionState('connecting');
    const controller = createDemoPeer(handleIncomingPayload);
    demoPeerRef.current = controller;
    setSession((prev) => (prev ? { ...prev, demoMode: true } : prev));
    controller.start();
  }, [handleIncomingPayload, stopPresenceTimers]);

  const sendMessage = useCallback(
    (rawText: string, image?: ImageAttachment) => {
      const text = rawText.trim();
      const currentSelf = selfRef.current;
      if ((!text && !image) || !currentSelf) return;

      if (image && !isValidImageAttachment(image)) {
        onNotify('Invalid or unsupported image attachment.', 'danger');
        return;
      }

      if (text.length > MAX_MESSAGE_LENGTH) {
        onNotify(`Messages are limited to ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`, 'warning');
        return;
      }

      const messageId = generateId('msg');
      const timestamp = Date.now();
      const replyTo = replyTarget ?? undefined;

      const newMessage: ChatMessage = {
        id: messageId,
        kind: image ? 'image' : 'text',
        senderId: currentSelf.id,
        senderName: currentSelf.name,
        text,
        image,
        timestamp,
        status: 'sending',
        replyTo,
        reactions: [],
      };

      setMessages((prev) => [...prev, newMessage]);
      setReplyTarget(null);
      typingActiveRef.current = false;

      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      if (demoPeerRef.current) {
        window.setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, status: 'sent' } : m))
          );
        }, 80);
        demoPeerRef.current.notifyOutgoing(messageId, text || 'Sent a photo');
        return;
      }

      void transportRef.current
        ?.send({
          type: 'message',
          messageId,
          senderId: currentSelf.id,
          senderName: currentSelf.name,
          text,
          image,
          timestamp,
          replyTo,
        })
        .then(() => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId && m.status === 'sending' ? { ...m, status: 'sent' } : m
            )
          );
        })
        .catch(() => {
          onNotify(image ? 'Failed to send image.' : 'Failed to send message.', 'danger');
        });
    },
    [onNotify, replyTarget]
  );

  const notifyTyping = useCallback((isTyping: boolean) => {
    const currentSelf = selfRef.current;
    if (!currentSelf || demoPeerRef.current) return;

    if (!isTyping && !typingActiveRef.current) return;

    const now = Date.now();
    if (isTyping && now - lastTypingSentRef.current < 1400) {
      return;
    }
    lastTypingSentRef.current = now;
    typingActiveRef.current = isTyping;

    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }

    void transportRef.current?.send({
      type: 'typing',
      senderId: currentSelf.id,
      isTyping,
    });

    if (isTyping) {
      typingTimeoutRef.current = window.setTimeout(() => {
        typingActiveRef.current = false;
        void transportRef.current?.send({
          type: 'typing',
          senderId: currentSelf.id,
          isTyping: false,
        });
      }, 2800);
    }
  }, []);

  const toggleReaction = useCallback((messageId: string, emoji: string) => {
    const currentSelf = selfRef.current;
    if (!currentSelf) return;

    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === messageId
          ? {
              ...msg,
              reactions: toggleReactionList(msg.reactions, emoji, currentSelf.id),
            }
          : msg
      )
    );

    if (!demoPeerRef.current) {
      void transportRef.current?.send({
        type: 'reaction',
        messageId,
        emoji,
        senderId: currentSelf.id,
      });
    }
  }, []);

  const sendCallSignal = useCallback(async (signal: CallSignalPayload) => {
    const currentSelf = selfRef.current;
    if (!currentSelf || demoPeerRef.current || !transportRef.current) return;
    await transportRef.current.send({
      type: 'call_signal',
      senderId: currentSelf.id,
      signal,
    });
  }, []);

  const setCallSignalHandler = useCallback(
    (handler: ((signal: CallSignalPayload) => void) | null) => {
      callSignalHandlerRef.current = handler;
    },
    []
  );

  const leaveSession = useCallback(() => {
    const currentSelf = selfRef.current;
    if (currentSelf && !demoPeerRef.current) {
      void transportRef.current?.send({
        type: 'leave',
        senderId: currentSelf.id,
        senderName: currentSelf.name,
      });
    }
    finalizeSession('you_left');
  }, [finalizeSession]);

  const returnHome = useCallback(() => {
    teardownConnections();
    clearRoomHash();
    setEndedSummary(null);
    setView('landing');
  }, [teardownConnections]);

  const consumeInviteFlag = useCallback(() => {
    setShowInviteOnEnter(false);
  }, []);

  useEffect(() => {
    if (autoHashCheckedRef.current) return;
    autoHashCheckedRef.current = true;
    const parsed = parseRoomFromHash(window.location.hash);
    if (parsed) {
      void joinRoom(parsed.roomId, parsed.keyString);
    }
  }, [joinRoom]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible' || demoPeerRef.current) return;
      const currentSelf = selfRef.current;
      if (!currentSelf) return;
      transportRef.current?.reconnectNow();
      let hasOnlinePeer = false;
      peersMapRef.current.forEach((p) => {
        if (p.online) hasOnlinePeer = true;
      });
      if (!hasOnlinePeer) {
        sendHello();
      }
      const unreadIds = messagesRef.current
        .filter((m) => m.kind !== 'system' && m.senderId !== currentSelf.id)
        .slice(-20)
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        void transportRef.current?.send({
          type: 'read',
          messageIds: unreadIds,
          senderId: currentSelf.id,
        });
      }
    };

    const handleOnline = () => {
      if (demoPeerRef.current) return;
      transportRef.current?.reconnectNow();
      sendHello();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [sendHello]);

  useEffect(() => {
    return () => {
      teardownConnections();
    };
  }, [teardownConnections]);

  return {
    view,
    session,
    self,
    peer,
    peerCount,
    messages,
    connectionState,
    relayStatus,
    peerTyping,
    replyTarget,
    endedSummary,
    showInviteOnEnter,
    setReplyTarget,
    createRoom,
    joinRoom,
    startDemoPeer,
    sendMessage,
    notifyTyping,
    toggleReaction,
    sendCallSignal,
    setCallSignalHandler,
    leaveSession,
    returnHome,
    consumeInviteFlag,
  };
}
