import { EventEmitter } from 'node:events';
import type { CardBuilder, CardData } from '../builders/CardBuilder.js';
import type { PanelBuilder, PanelData } from '../builders/PanelBuilder.js';
import type { Agent } from '../client/Agent.js';
import type { Action } from './Action.js';
import { Member } from './Member.js';

export interface MessageAttachment {
  fileKey: string;
  filename: string;
  contentType?: string;
  size?: number;
}

export interface MessagePayloadOptions {
  content?: string;
  cards?: Array<CardBuilder | CardData | Record<string, unknown>>;
  panels?: Array<PanelBuilder | PanelData | Record<string, unknown>>;
  attachments?: MessageAttachment[];
  message_reference?: { message_id: string };
  replyToId?: string;
  /** @deprecated Use `cards` instead */
  embeds?: Array<CardBuilder | CardData | Record<string, unknown>>;
  /** @deprecated Use `panels` instead */
  components?: Array<PanelBuilder | PanelData | Record<string, unknown>>;
}

export type MessageReplyInput = string | MessagePayloadOptions;

function toPlainArray(
  items?: Array<unknown>
): Array<Record<string, unknown>> | undefined {
  return items?.map((item) =>
    item && typeof (item as { toJSON?: () => unknown }).toJSON === 'function'
      ? ((item as { toJSON(): unknown }).toJSON() as Record<string, unknown>)
      : (item as Record<string, unknown>)
  );
}

export function serializeMessageOptions(input: MessageReplyInput): {
  content: string;
  cards?: Array<Record<string, unknown>>;
  panels?: Array<Record<string, unknown>>;
  attachments?: MessageAttachment[];
  message_reference?: { message_id: string };
} {
  if (typeof input === 'string') {
    return { content: input };
  }
  const cards = toPlainArray(input.cards ?? input.embeds);
  const panels = toPlainArray(input.panels ?? input.components);
  const attachments = input.attachments;
  const ref =
    input.message_reference ?? (input.replyToId ? { message_id: input.replyToId } : undefined);
  return {
    content: input.content ?? '',
    ...(cards && cards.length > 0 ? { cards } : {}),
    ...(panels && panels.length > 0 ? { panels } : {}),
    ...(attachments && attachments.length > 0 ? { attachments } : {}),
    ...(ref ? { message_reference: ref } : {}),
  };
}

export interface AwaitActionOptions {
  filter?: (action: Action) => boolean | Promise<boolean>;
  time?: number;
  componentType?: 'clickable' | 'dropdown' | 'button' | 'select';
}

export type AwaitComponentOptions = AwaitActionOptions;

export class ActionCollector extends EventEmitter {
  private readonly timer: NodeJS.Timeout | null = null;
  private ended = false;
  public readonly collected: Action[] = [];

  constructor(
    private readonly unsubscribe: () => void,
    timeMs?: number
  ) {
    super();
    if (timeMs && timeMs > 0) {
      this.timer = setTimeout(() => {
        this.stop('time');
      }, timeMs);
      this.timer.unref();
    }
  }

  public stop(reason: string = 'user'): void {
    if (this.ended) return;
    this.ended = true;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.unsubscribe();
    this.emit('end', this.collected, reason);
  }
}

export const ComponentCollector = ActionCollector;

export interface RawGatewayMessage {
  id?: string;
  messageId?: string;
  channelId: string;
  conversationId?: string;
  spaceId?: string | null;
  guildId?: string | null;
  authorId?: string | null;
  senderId?: string | null;
  content?: string | null;
  body?: string | null;
  encrypted?: boolean;
  metadataOnly?: boolean;
  timestamp?: string;
  createdAt?: string;
  replyToId?: string | null;
  message_reference?: { message_id: string } | null;
  cards?: Array<Record<string, unknown>>;
  panels?: Array<Record<string, unknown>>;
  attachments?: MessageAttachment[];
  locale?: string;
  embeds?: Array<Record<string, unknown>>;
  components?: Array<Record<string, unknown>>;
}

function matchesComponentFilter(
  action: Action,
  componentType?: AwaitActionOptions['componentType']
): boolean {
  if (!action.isComponent()) return false;
  if (componentType === 'clickable' || componentType === 'button') {
    return action.isClickable();
  }
  if (componentType === 'dropdown' || componentType === 'select') {
    return action.isDropdown();
  }
  return true;
}

export class Message {
  public readonly id: string;
  public readonly channelId: string;
  public readonly conversationId: string;
  public readonly spaceId: string | null;
  public readonly guildId: string | null;
  public readonly authorId: string | null;
  public readonly member: Member | null;
  public readonly content: string | null;
  public readonly replyToId: string | null;
  public readonly messageReference: { message_id: string } | null;
  public readonly encrypted: boolean;
  public readonly metadataOnly: boolean;
  public readonly createdAt: string;
  public readonly cards: Array<Record<string, unknown>>;
  public readonly panels: Array<Record<string, unknown>>;
  public readonly attachments: MessageAttachment[];

  constructor(
    public readonly agent: Agent,
    raw: RawGatewayMessage
  ) {
    this.id = raw.id ?? raw.messageId ?? '';
    this.channelId = raw.channelId ?? raw.conversationId ?? '';
    this.conversationId = raw.conversationId ?? this.channelId;
    this.spaceId = raw.spaceId ?? raw.guildId ?? null;
    this.guildId = this.spaceId;
    this.authorId = raw.authorId ?? raw.senderId ?? null;
    this.member =
      this.spaceId && this.authorId
        ? new Member(this.agent, {
            userId: this.authorId,
            spaceId: this.spaceId,
            locale: raw.locale ?? this.agent.locale,
          })
        : null;
    this.content = raw.content !== undefined ? raw.content : (raw.body ?? '');
    this.replyToId = raw.replyToId ?? raw.message_reference?.message_id ?? null;
    this.messageReference = this.replyToId ? { message_id: this.replyToId } : null;
    this.encrypted = Boolean(raw.encrypted);
    this.metadataOnly = Boolean(raw.metadataOnly);
    this.createdAt = raw.timestamp ?? raw.createdAt ?? new Date().toISOString();
    this.cards = Array.isArray(raw.cards)
      ? raw.cards
      : Array.isArray(raw.embeds)
        ? raw.embeds
        : [];
    this.panels = Array.isArray(raw.panels)
      ? raw.panels
      : Array.isArray(raw.components)
        ? raw.components
        : [];
    this.attachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  }

  /** @deprecated Use `message.agent` instead */
  get client(): Agent {
    return this.agent;
  }

  /** @deprecated Use `message.cards` instead */
  get embeds(): Array<Record<string, unknown>> {
    return this.cards;
  }

  /** @deprecated Use `message.panels` instead */
  get components(): Array<Record<string, unknown>> {
    return this.panels;
  }

  async reply(input: MessageReplyInput): Promise<Message> {
    const opts: MessagePayloadOptions =
      typeof input === 'string'
        ? {
            content: input,
            ...(this.id ? { message_reference: { message_id: this.id } } : {}),
          }
        : {
            ...input,
            ...(this.id && !input.message_reference && !input.replyToId
              ? { message_reference: { message_id: this.id } }
              : {}),
          };
    return this.agent.channels.send(this.channelId, opts);
  }

  async edit(input: MessageReplyInput): Promise<Message> {
    const payload = serializeMessageOptions(input);
    const res = await this.agent.rest.request<{ data: RawGatewayMessage }>(
      'PATCH',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}`,
      payload
    );
    return new Message(this.agent, { ...res.data, channelId: this.channelId });
  }

  async delete(): Promise<void> {
    await this.agent.rest.request(
      'DELETE',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}`
    );
  }

  async sendTyping(): Promise<void> {
    await this.agent.rest.request(
      'POST',
      `/channels/${encodeURIComponent(this.channelId)}/typing`
    );
  }

  async react(emoji: string): Promise<void> {
    const clean = emoji.trim();
    if (!clean) {
      throw new Error('Reaction emoji must not be empty');
    }
    await this.agent.rest.request(
      'PUT',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}/reactions/${encodeURIComponent(clean)}`
    );
  }

  async unreact(emoji: string): Promise<void> {
    const clean = emoji.trim();
    if (!clean) {
      throw new Error('Reaction emoji must not be empty');
    }
    await this.agent.rest.request(
      'DELETE',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}/reactions/${encodeURIComponent(clean)}`
    );
  }

  async removeReaction(emoji: string): Promise<void> {
    return this.unreact(emoji);
  }

  async startThread(options: {
    name: string;
    autoArchive?: number;
  }): Promise<Record<string, unknown>> {
    const name = options.name.trim();
    if (!name) {
      throw new Error('Thread name must not be empty');
    }
    const res = await this.agent.rest.request<{ thread: Record<string, unknown> }>(
      'POST',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}/threads`,
      {
        name,
        ...(options.autoArchive !== undefined ? { autoArchive: options.autoArchive } : {}),
      }
    );
    return res?.thread ?? res;
  }

  /**
   * Wait for a single clickable or dropdown action matching `filter`.
   */
  async awaitAction(options: AwaitActionOptions = {}): Promise<Action> {
    const timeoutMs = options.time ?? 15_000;
    return new Promise<Action>((resolve, reject) => {
      let settled = false;
      let timer: NodeJS.Timeout | null = null;

      const finish = (err?: Error, value?: Action) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.agent.off('onAction', onAction);
        if (err) {
          reject(err);
        } else if (value) {
          resolve(value);
        }
      };

      const onAction = async (action: Action) => {
        if (!matchesComponentFilter(action, options.componentType)) return;
        if (this.id && action.messageId && action.messageId !== this.id) {
          return;
        }
        if (action.channelId && this.channelId && action.channelId !== this.channelId) {
          return;
        }

        if (options.filter) {
          try {
            const matched = await options.filter(action);
            if (!matched) return;
          } catch (err: any) {
            finish(err instanceof Error ? err : new Error(String(err)));
            return;
          }
        }
        finish(undefined, action);
      };

      timer = setTimeout(() => {
        finish(new Error(`Collector received no matching actions within ${timeoutMs}ms`));
      }, timeoutMs);
      timer.unref();

      this.agent.on('onAction', onAction);
    });
  }

  /** @deprecated Use `awaitAction` instead */
  async awaitMessageComponent(options: AwaitActionOptions = {}): Promise<Action> {
    return this.awaitAction(options);
  }

  createActionCollector(options: AwaitActionOptions = {}): ActionCollector {
    const collector = new ActionCollector(() => {
      this.agent.off('onAction', onAction);
    }, options.time);

    const onAction = async (action: Action) => {
      if (!matchesComponentFilter(action, options.componentType)) return;
      if (this.id && action.messageId && action.messageId !== this.id) return;
      if (options.filter) {
        const matched = await options.filter(action);
        if (!matched) return;
      }
      collector.collected.push(action);
      collector.emit('collect', action);
    };

    this.agent.on('onAction', onAction);
    return collector;
  }

  /** @deprecated Use `createActionCollector` instead */
  createMessageComponentCollector(options: AwaitActionOptions = {}): ActionCollector {
    return this.createActionCollector(options);
  }
}
