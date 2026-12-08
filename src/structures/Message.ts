import { EventEmitter } from 'node:events';
import type { EmbedBuilder, EmbedData } from '../builders/EmbedBuilder.js';
import type { ActionRowBuilder, ActionRowData } from '../builders/ActionRowBuilder.js';
import type { Client } from '../client/Client.js';
import type { Interaction } from './Interaction.js';

export interface MessagePayloadOptions {
  content?: string;
  embeds?: Array<EmbedBuilder | EmbedData | Record<string, unknown>>;
  components?: Array<ActionRowBuilder | ActionRowData | Record<string, unknown>>;
}

export type MessageReplyInput = string | MessagePayloadOptions;

export function serializeMessageOptions(input: MessageReplyInput): {
  content: string;
  embeds?: Array<Record<string, unknown>>;
  components?: Array<Record<string, unknown>>;
} {
  if (typeof input === 'string') {
    return { content: input };
  }
  const embeds = input.embeds?.map((e) =>
    e && typeof (e as EmbedBuilder).toJSON === 'function'
      ? ((e as EmbedBuilder).toJSON() as unknown as Record<string, unknown>)
      : (e as Record<string, unknown>)
  );
  const components = input.components?.map((c) =>
    c && typeof (c as ActionRowBuilder).toJSON === 'function'
      ? ((c as ActionRowBuilder).toJSON() as unknown as Record<string, unknown>)
      : (c as Record<string, unknown>)
  );
  return {
    content: input.content ?? '',
    ...(embeds && embeds.length > 0 ? { embeds } : {}),
    ...(components && components.length > 0 ? { components } : {}),
  };
}

export interface AwaitComponentOptions {
  filter?: (interaction: Interaction) => boolean | Promise<boolean>;
  time?: number;
  componentType?: 'button' | 'select';
}

export class ComponentCollector extends EventEmitter {
  private readonly timer: NodeJS.Timeout | null = null;
  private ended = false;
  public readonly collected: Interaction[] = [];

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
  embeds?: Array<Record<string, unknown>>;
  components?: Array<Record<string, unknown>>;
}

export class Message {
  public readonly id: string;
  public readonly channelId: string;
  public readonly conversationId: string;
  public readonly spaceId: string | null;
  public readonly guildId: string | null;
  public readonly authorId: string | null;
  public readonly content: string | null;
  public readonly encrypted: boolean;
  public readonly metadataOnly: boolean;
  public readonly createdAt: string;
  public readonly embeds: Array<Record<string, unknown>>;
  public readonly components: Array<Record<string, unknown>>;

  constructor(
    public readonly client: Client,
    raw: RawGatewayMessage
  ) {
    this.id = raw.id ?? raw.messageId ?? '';
    this.channelId = raw.channelId ?? raw.conversationId ?? '';
    this.conversationId = raw.conversationId ?? this.channelId;
    this.spaceId = raw.spaceId ?? raw.guildId ?? null;
    this.guildId = this.spaceId;
    this.authorId = raw.authorId ?? raw.senderId ?? null;
    this.content = raw.content !== undefined ? raw.content : (raw.body ?? '');
    this.encrypted = Boolean(raw.encrypted);
    this.metadataOnly = Boolean(raw.metadataOnly);
    this.createdAt = raw.timestamp ?? raw.createdAt ?? new Date().toISOString();
    this.embeds = Array.isArray(raw.embeds) ? raw.embeds : [];
    this.components = Array.isArray(raw.components) ? raw.components : [];
  }

  async reply(input: MessageReplyInput): Promise<Message> {
    return this.client.channels.send(this.channelId, input);
  }

  async edit(input: MessageReplyInput): Promise<Message> {
    const payload = serializeMessageOptions(input);
    const res = await this.client.rest.request<{ data: RawGatewayMessage }>(
      'PATCH',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}`,
      payload
    );
    return new Message(this.client, { ...res.data, channelId: this.channelId });
  }

  async delete(): Promise<void> {
    await this.client.rest.request(
      'DELETE',
      `/channels/${encodeURIComponent(this.channelId)}/messages/${encodeURIComponent(this.id)}`
    );
  }

  async sendTyping(): Promise<void> {
    await this.client.rest.request(
      'POST',
      `/channels/${encodeURIComponent(this.channelId)}/typing`
    );
  }

  /**
   * Wait for a single button click or select menu interaction matching `filter`.
   */
  async awaitMessageComponent(options: AwaitComponentOptions = {}): Promise<Interaction> {
    const timeoutMs = options.time ?? 15_000;
    return new Promise<Interaction>((resolve, reject) => {
      let settled = false;
      let timer: NodeJS.Timeout | null = null;

      const finish = (err?: Error, value?: Interaction) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        this.client.off('interactionCreate', onInteraction);
        if (err) {
          reject(err);
        } else if (value) {
          resolve(value);
        }
      };

      const onInteraction = async (interaction: Interaction) => {
        if (!interaction.isMessageComponent()) return;
        if (
          this.id &&
          interaction.messageId &&
          interaction.messageId !== this.id
        ) {
          return;
        }
        if (
          interaction.channelId &&
          this.channelId &&
          interaction.channelId !== this.channelId
        ) {
          return;
        }
        if (options.componentType === 'button' && !interaction.isButton()) return;
        if (options.componentType === 'select' && !interaction.isSelectMenu()) return;

        if (options.filter) {
          try {
            const matched = await options.filter(interaction);
            if (!matched) return;
          } catch (err: any) {
            finish(err instanceof Error ? err : new Error(String(err)));
            return;
          }
        }
        finish(undefined, interaction);
      };

      timer = setTimeout(() => {
        finish(
          new Error(`Collector received no matching interactions within ${timeoutMs}ms`)
        );
      }, timeoutMs);
      timer.unref();

      this.client.on('interactionCreate', onInteraction);
    });
  }

  createMessageComponentCollector(options: AwaitComponentOptions = {}): ComponentCollector {
    const collector = new ComponentCollector(() => {
      this.client.off('interactionCreate', onInteraction);
    }, options.time);

    const onInteraction = async (interaction: Interaction) => {
      if (!interaction.isMessageComponent()) return;
      if (this.id && interaction.messageId && interaction.messageId !== this.id) return;
      if (options.componentType === 'button' && !interaction.isButton()) return;
      if (options.componentType === 'select' && !interaction.isSelectMenu()) return;
      if (options.filter) {
        const matched = await options.filter(interaction);
        if (!matched) return;
      }
      collector.collected.push(interaction);
      collector.emit('collect', interaction);
    };

    this.client.on('interactionCreate', onInteraction);
    return collector;
  }
}
