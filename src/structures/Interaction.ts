import { ModalBuilder, type ModalData } from '../builders/ModalBuilder.js';
import type { Client } from '../client/Client.js';
import {
  Message,
  serializeMessageOptions,
  type MessagePayloadOptions,
  type RawGatewayMessage,
} from './Message.js';

export type InteractionReplyInput =
  | string
  | (MessagePayloadOptions & {
      ephemeral?: boolean;
    });

export interface RawGatewayInteraction {
  interactionId: string;
  token: string;
  botId: string;
  spaceId?: string | null;
  channelId?: string | null;
  conversationId?: string | null;
  messageId?: string | null;
  userId: string;
  type: 'button' | 'select' | 'command' | 'modal_submit';
  data?: {
    customId?: string | null;
    values?: string[];
    commandName?: string | null;
    options?: Record<string, unknown>;
    fields?: Record<string, unknown>;
    parentInteractionId?: string | null;
  };
}

export class Interaction {
  public readonly id: string;
  public readonly interactionId: string;
  public readonly token: string;
  public readonly botId: string;
  public readonly spaceId: string | null;
  public readonly guildId: string | null;
  public readonly channelId: string;
  public readonly conversationId: string;
  public readonly messageId: string | null;
  public readonly userId: string;
  public readonly type: 'button' | 'select' | 'command' | 'modal_submit';
  public readonly customId: string | null;
  public readonly values: string[];
  public readonly commandName: string | null;
  public readonly options: Record<string, unknown>;
  public readonly fields: Record<string, unknown>;
  public replied = false;

  constructor(
    public readonly client: Client,
    raw: RawGatewayInteraction
  ) {
    this.id = raw.interactionId;
    this.interactionId = raw.interactionId;
    this.token = raw.token;
    this.botId = raw.botId;
    this.spaceId = raw.spaceId ?? null;
    this.guildId = this.spaceId;
    this.channelId = raw.channelId ?? raw.conversationId ?? '';
    this.conversationId = raw.conversationId ?? this.channelId;
    this.messageId = raw.messageId ?? null;
    this.userId = raw.userId;
    this.type = raw.type;
    this.customId = raw.data?.customId ?? null;
    this.values = Array.isArray(raw.data?.values) ? raw.data!.values : [];
    this.commandName = raw.data?.commandName ?? null;
    this.options = raw.data?.options ?? {};
    this.fields = raw.data?.fields ?? {};
  }

  isButton(): boolean {
    return this.type === 'button';
  }

  isSelectMenu(): boolean {
    return this.type === 'select';
  }

  isStringSelectMenu(): boolean {
    return this.type === 'select';
  }

  isMessageComponent(): boolean {
    return this.type === 'button' || this.type === 'select';
  }

  isCommand(): boolean {
    return this.type === 'command';
  }

  isChatInputCommand(): boolean {
    return this.type === 'command';
  }

  isModalSubmit(): boolean {
    return this.type === 'modal_submit';
  }

  getOption<T = unknown>(name: string): T | undefined {
    return this.options[name] as T | undefined;
  }

  getField(customId: string): string {
    const val = this.fields[customId];
    return typeof val === 'string' ? val : val !== undefined ? String(val) : '';
  }

  async reply(input: InteractionReplyInput): Promise<Message | null> {
    const base = serializeMessageOptions(input);
    const ephemeral = typeof input === 'object' ? Boolean(input.ephemeral) : false;

    const res = await this.client.rest.request<{ data?: RawGatewayMessage }>(
      'POST',
      `/interactions/${encodeURIComponent(this.interactionId)}/${encodeURIComponent(this.token)}/callback`,
      {
        type: 'message',
        data: {
          ...base,
          ephemeral,
        },
      },
      { requireBotAuth: false }
    );
    this.replied = true;
    return res?.data ? new Message(this.client, { ...res.data, channelId: this.channelId }) : null;
  }

  async showModal(modal: ModalBuilder | ModalData): Promise<void> {
    const modalJson = modal instanceof ModalBuilder ? modal.toJSON() : modal;
    await this.client.rest.request(
      'POST',
      `/interactions/${encodeURIComponent(this.interactionId)}/${encodeURIComponent(this.token)}/callback`,
      {
        type: 'modal',
        data: {
          title: modalJson.title,
          customId: modalJson.customId,
          fields: modalJson.fields,
        },
      },
      { requireBotAuth: false }
    );
    this.replied = true;
  }
}
