export type ThemeMode = 'light' | 'dark';

export type AppView = 'landing' | 'chat' | 'ended';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read';

export type ConnectionState =
  | 'initializing'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended';

export interface Participant {
  id: string;
  name: string;
  initials: string;
  avatarColor: string;
  online: boolean;
  lastSeen: number;
}

export interface ReplyReference {
  messageId: string;
  senderId: string;
  senderName: string;
  text: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface ChatMessage {
  id: string;
  kind: 'text' | 'system';
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  status?: MessageStatus;
  replyTo?: ReplyReference;
  reactions: MessageReaction[];
}

export interface SessionInfo {
  roomId: string;
  keyString: string;
  fingerprint: string;
  createdAt: number;
  isCreator: boolean;
  inviteUrl: string;
  demoMode: boolean;
}

export interface SessionEndedSummary {
  roomId: string;
  reason: 'you_left' | 'peer_left' | 'error';
  durationMs: number;
  messageCount: number;
  endedAt: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

export type WirePayload =
  | {
      type: 'hello';
      sender: Participant;
      sentAt: number;
    }
  | {
      type: 'hello_ack';
      sender: Participant;
      sentAt: number;
    }
  | {
      type: 'message';
      messageId: string;
      senderId: string;
      senderName: string;
      text: string;
      timestamp: number;
      replyTo?: ReplyReference;
    }
  | {
      type: 'delivered';
      messageId: string;
      senderId: string;
    }
  | {
      type: 'read';
      messageIds: string[];
      senderId: string;
    }
  | {
      type: 'typing';
      senderId: string;
      isTyping: boolean;
    }
  | {
      type: 'reaction';
      messageId: string;
      emoji: string;
      senderId: string;
    }
  | {
      type: 'leave';
      senderId: string;
      senderName: string;
    };

export interface EncryptedEnvelope {
  roomId: string;
  from: string;
  iv: string;
  ciphertext: string;
}
