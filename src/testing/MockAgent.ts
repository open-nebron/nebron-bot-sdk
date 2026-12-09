import { EventEmitter } from 'node:events';
import {
  serializeMessageOptions,
  type MessageAttachment,
  type MessageReplyInput,
} from '../structures/Message.js';
import type { BotUserProfile, ReadyEventPayload } from '../client/Agent.js';

export interface MockSimulatedMessageInput {
  id?: string;
  content?: string;
  authorId?: string;
  channelId?: string;
  spaceId?: string | null;
  locale?: string;
  encrypted?: boolean;
  attachments?: MessageAttachment[];
}

export interface MockSentReply {
  id: string;
  content: string;
  cards?: Array<Record<string, unknown>>;
  panels?: Array<Record<string, unknown>>;
  attachments?: MessageAttachment[];
  message_reference?: { message_id: string };
}

export class MockMessage {
  public readonly id: string;
  public readonly content: string;
  public readonly authorId: string;
  public readonly channelId: string;
  public readonly spaceId: string | null;
  public readonly encrypted: boolean;
  public readonly attachments: MessageAttachment[];
  public readonly member: { userId: string; spaceId: string; locale: string } | null;
  public readonly replies: MockSentReply[] = [];
  public readonly reactions: string[] = [];
  public readonly edits: Array<{ content: string; cards?: Array<Record<string, unknown>> }> = [];

  constructor(
    public readonly agent: MockAgent,
    input: MockSimulatedMessageInput
  ) {
    this.id = input.id ?? `mock_msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.content = input.content ?? '';
    this.authorId = input.authorId ?? 'mock_user';
    this.channelId = input.channelId ?? 'mock_channel';
    this.spaceId = input.spaceId !== undefined ? input.spaceId : 'mock_space';
    this.encrypted = Boolean(input.encrypted);
    this.attachments = input.attachments ?? [];
    this.member = this.spaceId
      ? { userId: this.authorId, spaceId: this.spaceId, locale: input.locale ?? agent.locale }
      : null;
  }

  public reply(input: MessageReplyInput): Promise<MockSentReply> {
    const payload = serializeMessageOptions(input);
    const sent: MockSentReply = {
      id: `mock_reply_${this.replies.length + 1}`,
      content: payload.content,
      ...(payload.cards ? { cards: payload.cards } : {}),
      ...(payload.panels ? { panels: payload.panels } : {}),
      ...(payload.attachments ? { attachments: payload.attachments } : {}),
      message_reference: payload.message_reference ?? { message_id: this.id },
    };
    this.replies.push(sent);
    this.agent.sentMessages.push({ channelId: this.channelId, ...sent });
    return Promise.resolve(sent);
  }

  public react(emoji: string): Promise<{ ok: boolean }> {
    this.reactions.push(emoji);
    return Promise.resolve({ ok: true });
  }

  public edit(input: MessageReplyInput): Promise<{ content: string }> {
    const payload = serializeMessageOptions(input);
    this.edits.push({ content: payload.content, cards: payload.cards });
    return Promise.resolve({ content: payload.content });
  }
}

/**
 * In-memory mock Agent extending EventEmitter for unit testing bots without WebSocket/Redis/Mongo.
 */
export class MockAgent extends EventEmitter {
  public user: BotUserProfile;
  public locale: string;
  public readonly sentMessages: Array<MockSentReply & { channelId: string }> = [];

  constructor(options: { botId?: string; name?: string; locale?: string } = {}) {
    super();
    this.locale = options.locale ?? 'en-US';
    this.user = {
      id: options.botId ?? 'mock_bot_1',
      name: options.name ?? 'MockBot',
      avatarUrl: null,
      ownerId: 'mock_owner_1',
      flags: 0,
      isVerified: false,
      isBot: true,
      locale: this.locale,
    };
  }

  public onMessage(handler: (message: MockMessage) => unknown): this {
    return this.on('message', handler);
  }

  public simulateReady(spaces: Array<{ id: string; permissions: string; installedBy: string }> = []): ReadyEventPayload {
    const payload: ReadyEventPayload = {
      v: 1,
      session_id: 'mock_session',
      shard: [0, 1],
      locale: this.locale,
      bot: this.user,
      spaces,
    };
    this.emit('ready', payload, this);
    return payload;
  }

  public simulateMessage(input: MockSimulatedMessageInput): MockMessage {
    const msg = new MockMessage(this, input);
    this.emit('message', msg);
    this.emit('onMessage', msg);
    this.emit('messageCreate', msg);
    return msg;
  }
}
