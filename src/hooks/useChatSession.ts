import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppView,
  ChatMessage,
  ConnectionState,
  MessageReaction,
  Participant,
  ReplyReference,
  SessionEndedSummary,
  SessionInfo,
  WirePayload,
} from '../types/chat';
import {
  computeKeyFingerprint,
  generateId,
  generateRoomCode,
  generateRoomKey,
  importRoomKey,
  isWebCryptoAvailable,
} from '../lib/crypto';
import { createParticipant } from '../lib/identity';
import { buildInviteUrl, clearRoomHash, parseRoomFromHash, setRoomHash } from '../lib/roomUrl';
import { createBroadcastTransport, type EncryptedTransport } from '../services/channel';
import { createDemoPeer, type DemoPeerController } from '../services/demoPeer';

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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connectionState, setConnectionState] = useState<ConnectionState>('initializing');
  const [peerTyping, setPeerTyping] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ReplyReference | null>(null);
  const [endedSummary, setEndedSummary] = useState<SessionEndedSummary | null>(null);
  const [showInviteOnEnter, setShowInviteOnEnter] = useState(false);

  const keyRef = useRef<CryptoKey | null>(null);
  const transportRef = useRef<EncryptedTransport | null>(null);
  const demoPeerRef = useRef<DemoPeerController | null>(null);
  const sessionRef = useRef<SessionInfo | null>(null);
  const selfRef = useRef<Participant | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const typingTimeoutRef = useRef<number | null>(null);
  const peerTypingTimeoutRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef(0);
  const autoHashCheckedRef = useRef(false);

  sessionRef.current = session;
  selfRef.current = self;
  messagesRef.current = messages;

  const teardownConnections = useCallback(() => {
    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (peerTypingTimeoutRef.current !== null) {
      window.clearTimeout(peerTypingTimeoutRef.current);
      peerTypingTimeoutRef.current = null;
    }
    demoPeerRef.current?.dispose();
    demoPeerRef.current = null;
    transportRef.current?.close();
    transportRef.current = null;
    keyRef.current = null;
  }, []);

  const appendSystemMessage = useCallback((text: string) => {
    const sysMsg: ChatMessage = {
      id: generateId('sys'),
      kind: 'system',
      senderId: 'system',
      senderName: 'System',
      text,
      timestamp: Date.now(),
      reactions: [],
    };
    setMessages((prev) => [...prev, sysMsg]);
  }, []);

  const finalizeSession = useCallback(
    (reason: SessionEndedSummary['reason']) => {
      const currentSession = sessionRef.current;
      const userMessageCount = messagesRef.current.filter((m) => m.kind === 'text').length;
      const durationMs = currentSession ? Date.now() - currentSession.createdAt : 0;

      teardownConnections();
      clearRoomHash();
      setPeerTyping(false);
      setReplyTarget(null);
      setConnectionState('ended');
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

  const handleIncomingPayload = useCallback(
    (payload: WirePayload) => {
      const currentSelf = selfRef.current;
      if (!currentSelf) return;

      switch (payload.type) {
        case 'hello': {
          setPeer((prev) => {
            if (!prev || prev.id !== payload.sender.id) {
              appendSystemMessage(`${payload.sender.name} joined the encrypted chat.`);
              onNotify(`${payload.sender.name} connected`, 'success');
            }
            return { ...payload.sender, online: true, lastSeen: Date.now() };
          });
          setConnectionState('connected');
          if (!demoPeerRef.current) {
            void transportRef.current?.send({
              type: 'hello_ack',
              sender: currentSelf,
              sentAt: Date.now(),
            });
          }
          break;
        }
        case 'hello_ack': {
          setPeer((prev) => {
            if (!prev || prev.id !== payload.sender.id) {
              appendSystemMessage(`${payload.sender.name} is online.`);
              onNotify(`Connected with ${payload.sender.name}`, 'success');
            }
            return { ...payload.sender, online: true, lastSeen: Date.now() };
          });
          setConnectionState('connected');
          break;
        }
        case 'message': {
          setPeerTyping(false);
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

          const incoming: ChatMessage = {
            id: payload.messageId,
            kind: 'text',
            senderId: payload.senderId,
            senderName: payload.senderName,
            text: payload.text,
            timestamp: payload.timestamp,
            replyTo: resolvedReply,
            reactions: [],
          };

          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });

          setPeer((prev) =>
            prev ? { ...prev, online: true, lastSeen: Date.now() } : prev
          );

          if (!demoPeerRef.current) {
            void transportRef.current?.send({
              type: 'delivered',
              messageId: payload.messageId,
              senderId: currentSelf.id,
            });
            if (document.visibilityState === 'visible') {
              window.setTimeout(() => {
                void transportRef.current?.send({
                  type: 'read',
                  messageIds: [payload.messageId],
                  senderId: currentSelf.id,
                });
              }, 350);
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
          onNotify(`${payload.senderName} left and ended the session`, 'warning');
          finalizeSession('peer_left');
          break;
        }
      }
    },
    [appendSystemMessage, finalizeSession, markMessagesRead, onNotify]
  );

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

      const fingerprint = await computeKeyFingerprint(options.keyString);
      const localParticipant = createParticipant(options.displayName);
      const inviteUrl = buildInviteUrl(options.roomId, options.keyString);

      keyRef.current = options.key;
      setRoomHash(options.roomId, options.keyString);

      const nextSession: SessionInfo = {
        roomId: options.roomId,
        keyString: options.keyString,
        fingerprint,
        createdAt: Date.now(),
        isCreator: options.isCreator,
        inviteUrl,
        demoMode: false,
      };

      setSelf(localParticipant);
      setPeer(null);
      setSession(nextSession);
      setEndedSummary(null);
      setReplyTarget(null);
      setPeerTyping(false);
      setConnectionState('waiting');
      setShowInviteOnEnter(Boolean(options.autoOpenInvite));
      setMessages([
        {
          id: generateId('sys'),
          kind: 'system',
          senderId: 'system',
          senderName: 'System',
          text: `End-to-end encryption active · Key fingerprint ${fingerprint}`,
          timestamp: Date.now(),
          reactions: [],
        },
      ]);
      setView('chat');

      const transport = createBroadcastTransport(
        options.roomId,
        localParticipant.id,
        options.key,
        handleIncomingPayload,
        () => {
          onNotify('Ignored unreadable message with mismatched key.', 'warning');
        }
      );
      transportRef.current = transport;

      void transport.send({
        type: 'hello',
        sender: localParticipant,
        sentAt: Date.now(),
      });
    },
    [handleIncomingPayload, onNotify, teardownConnections]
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
        onNotify('Invalid room invitation link or encryption key.', 'danger');
        return false;
      }
    },
    [initSession, onNotify]
  );

  const startDemoPeer = useCallback(() => {
    if (demoPeerRef.current || !sessionRef.current) return;
    setConnectionState('connecting');
    const controller = createDemoPeer(handleIncomingPayload);
    demoPeerRef.current = controller;
    setSession((prev) => (prev ? { ...prev, demoMode: true } : prev));
    controller.start();
  }, [handleIncomingPayload]);

  const sendMessage = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      const currentSelf = selfRef.current;
      if (!text || !currentSelf) return;

      const messageId = generateId('msg');
      const timestamp = Date.now();
      const replyTo = replyTarget ?? undefined;

      const newMessage: ChatMessage = {
        id: messageId,
        kind: 'text',
        senderId: currentSelf.id,
        senderName: currentSelf.name,
        text,
        timestamp,
        status: 'sending',
        replyTo,
        reactions: [],
      };

      setMessages((prev) => [...prev, newMessage]);
      setReplyTarget(null);

      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      if (demoPeerRef.current) {
        window.setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, status: 'sent' } : m))
          );
        }, 120);
        demoPeerRef.current.notifyOutgoing(messageId, text);
        return;
      }

      void transportRef.current
        ?.send({
          type: 'typing',
          senderId: currentSelf.id,
          isTyping: false,
        })
        .catch(() => undefined);

      void transportRef.current
        ?.send({
          type: 'message',
          messageId,
          senderId: currentSelf.id,
          senderName: currentSelf.name,
          text,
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
          onNotify('Failed to encrypt and send message.', 'danger');
        });
    },
    [onNotify, replyTarget]
  );

  const notifyTyping = useCallback((isTyping: boolean) => {
    const currentSelf = selfRef.current;
    if (!currentSelf || demoPeerRef.current) return;

    const now = Date.now();
    if (isTyping && now - lastTypingSentRef.current < 1500) {
      return;
    }
    lastTypingSentRef.current = now;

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

  // Auto-join if URL contains an invite hash (#room=...&k=...)
  useEffect(() => {
    if (autoHashCheckedRef.current) return;
    autoHashCheckedRef.current = true;
    const parsed = parseRoomFromHash(window.location.hash);
    if (parsed) {
      void joinRoom(parsed.roomId, parsed.keyString);
    }
  }, [joinRoom]);

  // Send read receipt when tab regains visibility
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible' || demoPeerRef.current) return;
      const currentSelf = selfRef.current;
      if (!currentSelf) return;
      const unreadIds = messagesRef.current
        .filter((m) => m.kind === 'text' && m.senderId !== currentSelf.id)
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
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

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
    messages,
    connectionState,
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
    leaveSession,
    returnHome,
    consumeInviteFlag,
  };
}
