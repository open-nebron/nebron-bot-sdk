import { FormBuilder, type FormData } from '../builders/FormBuilder.js';
import type { Agent } from '../client/Agent.js';
import {
  Message,
  serializeMessageOptions,
  type MessagePayloadOptions,
  type RawGatewayMessage,
} from './Message.js';

export type ActionReplyInput =
  | string
  | (MessagePayloadOptions & {
      ephemeral?: boolean;
    });

/** @deprecated Use `ActionReplyInput` instead */
export type InteractionReplyInput = ActionReplyInput;

export type RawActionType =
  | 'clickable'
  | 'dropdown'
  | 'trigger'
  | 'form_submit'
  | 'context_message'
  | 'context_user'
  | 'message_context'
  | 'user_context'
  | 'button'
  | 'select'
  | 'command'
  | 'command_execute'
  | 'COMMAND_EXECUTE'
  | 'modal_submit';

export interface CommandOptionChoice {
  name: string;
  value: string | number;
}

export class CommandOptionsAccessor {
  private readonly raw: Record<string, unknown>;
  private readonly focusedValue: string;
  [key: string]: unknown;

  constructor(raw: Record<string, unknown> = {}, focusedValue: string = '') {
    this.raw = raw;
    this.focusedValue = focusedValue;
    Object.assign(this, raw);
  }

  public getString(name: string): string | null {
    const v = this.raw[name];
    return typeof v === 'string' ? v : v !== undefined && v !== null ? String(v) : null;
  }

  public getInteger(name: string): number | null {
    const v = this.raw[name];
    if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
    if (typeof v === 'string' && v.trim()) {
      const parsed = Number.parseInt(v, 10);
      return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
  }

  public getNumber(name: string): number | null {
    const v = this.raw[name];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) {
      const parsed = Number(v);
      return Number.isNaN(parsed) ? null : parsed;
    }
    return null;
  }

  public getBoolean(name: string): boolean | null {
    const v = this.raw[name];
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      if (v.toLowerCase() === 'true' || v === '1') return true;
      if (v.toLowerCase() === 'false' || v === '0') return false;
    }
    return null;
  }

  public getUser(name: string): string | null {
    const v = this.getString(name);
    return v ? v.replace(/^@/, '') : null;
  }

  public getChannel(name: string): string | null {
    const v = this.getString(name);
    return v ? v.replace(/^#/, '') : null;
  }

  public getRole(name: string): string | null {
    return this.getString(name);
  }

  public getFocused(): string {
    return this.focusedValue;
  }
}

export interface RawAutocompleteRequest {
  interactionId: string;
  token: string;
  botId: string;
  spaceId?: string | null;
  channelId?: string | null;
  conversationId?: string | null;
  userId: string;
  type: 'AUTOCOMPLETE_REQUEST';
  data?: {
    commandId?: string | null;
    commandName?: string;
    focused?: { name: string; value: string };
    options?: Record<string, unknown>;
  };
}

export class AutocompleteInteraction {
  public readonly id: string;
  public readonly token: string;
  public readonly botId: string;
  public readonly spaceId: string | null;
  public readonly channelId: string;
  public readonly userId: string;
  public readonly commandId: string | null;
  public readonly commandName: string;
  public readonly focusedOption: string;
  public readonly options: CommandOptionsAccessor;
  public responded = false;

  constructor(
    public readonly agent: Agent,
    raw: RawAutocompleteRequest
  ) {
    this.id = raw.interactionId;
    this.token = raw.token;
    this.botId = raw.botId;
    this.spaceId = raw.spaceId ?? null;
    this.channelId = raw.channelId ?? raw.conversationId ?? '';
    this.userId = raw.userId;
    this.commandId = raw.data?.commandId ?? null;
    this.commandName = raw.data?.commandName ?? '';
    this.focusedOption = raw.data?.focused?.name ?? '';
    this.options = new CommandOptionsAccessor(
      raw.data?.options ?? {},
      raw.data?.focused?.value ?? ''
    );
  }

  public async respond(choices: CommandOptionChoice[]): Promise<void> {
    await this.agent.rest.request(
      'POST',
      `/interactions/${encodeURIComponent(this.id)}/${encodeURIComponent(this.token)}/autocomplete`,
      { choices },
      { requireBotAuth: false }
    );
    this.responded = true;
  }
}

export interface RawGatewayAction {
  interactionId: string;
  token: string;
  botId: string;
  spaceId?: string | null;
  channelId?: string | null;
  conversationId?: string | null;
  messageId?: string | null;
  targetMessageId?: string | null;
  targetUserId?: string | null;
  userId: string;
  type: RawActionType;
  data?: {
    id?: string | null;
    customId?: string | null;
    values?: string[];
    triggerName?: string | null;
    commandName?: string | null;
    targetMessageId?: string | null;
    targetUserId?: string | null;
    targetType?: 'message' | 'user' | null;
    options?: Record<string, unknown>;
    fields?: Record<string, unknown>;
    parentInteractionId?: string | null;
  };
}

/** @deprecated Use `RawGatewayAction` instead */
export type RawGatewayInteraction = RawGatewayAction;

/**
 * Represents a user-triggered interactive action (clickable, dropdown, trigger, or form submit).
 */
export class Action {
  public readonly id: string;
  public readonly actionId: string;
  public readonly interactionId: string;
  public readonly token: string;
  public readonly botId: string;
  public readonly spaceId: string | null;
  public readonly guildId: string | null;
  public readonly channelId: string;
  public readonly conversationId: string;
  public readonly messageId: string | null;
  public readonly targetMessageId: string | null;
  public readonly targetUserId: string | null;
  public readonly userId: string;
  public readonly type: RawActionType;
  public readonly clickableId: string | null;
  public readonly customId: string | null;
  public readonly values: string[];
  public readonly triggerName: string | null;
  public readonly commandName: string | null;
  public readonly options: CommandOptionsAccessor;
  public readonly fields: Record<string, unknown>;
  public replied = false;

  constructor(
    public readonly agent: Agent,
    raw: RawGatewayAction
  ) {
    this.id = raw.interactionId;
    this.actionId = raw.interactionId;
    this.interactionId = raw.interactionId;
    this.token = raw.token;
    this.botId = raw.botId;
    this.spaceId = raw.spaceId ?? null;
    this.guildId = this.spaceId;
    this.channelId = raw.channelId ?? raw.conversationId ?? '';
    this.conversationId = raw.conversationId ?? this.channelId;
    this.messageId = raw.messageId ?? raw.targetMessageId ?? raw.data?.targetMessageId ?? null;
    this.targetMessageId = raw.targetMessageId ?? raw.data?.targetMessageId ?? raw.messageId ?? null;
    this.targetUserId = raw.targetUserId ?? raw.data?.targetUserId ?? null;
    this.userId = raw.userId;
    this.type = raw.type;
    const resolvedId = raw.data?.id ?? raw.data?.customId ?? null;
    this.clickableId = resolvedId;
    this.customId = resolvedId;
    this.values = Array.isArray(raw.data?.values) ? raw.data!.values : [];
    const resolvedTrigger = raw.data?.triggerName ?? raw.data?.commandName ?? null;
    this.triggerName = resolvedTrigger;
    this.commandName = resolvedTrigger;
    this.options = new CommandOptionsAccessor(raw.data?.options ?? {});
    this.fields = raw.data?.fields ?? {};
  }

  /** @deprecated Use `action.agent` instead */
  get client(): Agent {
    return this.agent;
  }

  isClickable(): boolean {
    return this.type === 'clickable' || this.type === 'button';
  }

  isDropdown(): boolean {
    return this.type === 'dropdown' || this.type === 'select';
  }

  isComponent(): boolean {
    return this.isClickable() || this.isDropdown();
  }

  isTrigger(): boolean {
    return (
      this.type === 'trigger' ||
      this.type === 'command' ||
      this.type === 'command_execute' ||
      this.type === 'COMMAND_EXECUTE'
    );
  }

  isFormSubmit(): boolean {
    return this.type === 'form_submit' || this.type === 'modal_submit';
  }

  isMessageContext(): boolean {
    return this.type === 'context_message' || this.type === 'message_context';
  }

  isUserContext(): boolean {
    return this.type === 'context_user' || this.type === 'user_context';
  }

  isContextMenu(): boolean {
    return this.isMessageContext() || this.isUserContext();
  }

  /** @deprecated Use `isClickable` instead */
  isButton(): boolean {
    return this.isClickable();
  }

  /** @deprecated Use `isDropdown` instead */
  isSelectMenu(): boolean {
    return this.isDropdown();
  }

  /** @deprecated Use `isDropdown` instead */
  isStringSelectMenu(): boolean {
    return this.isDropdown();
  }

  /** @deprecated Use `isComponent` instead */
  isMessageComponent(): boolean {
    return this.isComponent();
  }

  /** @deprecated Use `isTrigger` instead */
  isCommand(): boolean {
    return this.isTrigger();
  }

  /** @deprecated Use `isTrigger` instead */
  isChatInputCommand(): boolean {
    return this.isTrigger();
  }

  /** @deprecated Use `isFormSubmit` instead */
  isModalSubmit(): boolean {
    return this.isFormSubmit();
  }

  getOption<T = unknown>(name: string): T | undefined {
    return this.options[name] as T | undefined;
  }

  getField(fieldId: string): string {
    const val = this.fields[fieldId];
    return typeof val === 'string' ? val : val !== undefined ? String(val) : '';
  }

  async reply(input: ActionReplyInput): Promise<Message | null> {
    const base = serializeMessageOptions(input);
    const ephemeral = typeof input === 'object' ? Boolean(input.ephemeral) : false;

    const res = await this.agent.rest.request<{ data?: RawGatewayMessage }>(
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
    return res?.data ? new Message(this.agent, { ...res.data, channelId: this.channelId }) : null;
  }

  async showForm(form: FormBuilder | FormData): Promise<void> {
    const formJson = form instanceof FormBuilder ? form.toJSON() : form;
    const formId = formJson.id ?? formJson.customId ?? `form_${this.interactionId}`;
    await this.agent.rest.request(
      'POST',
      `/interactions/${encodeURIComponent(this.interactionId)}/${encodeURIComponent(this.token)}/callback`,
      {
        type: 'form',
        data: {
          title: formJson.title,
          id: formId,
          customId: formId,
          fields: formJson.fields,
        },
      },
      { requireBotAuth: false }
    );
    this.replied = true;
  }

  /** @deprecated Use `showForm` instead */
  async showModal(modal: FormBuilder | FormData): Promise<void> {
    return this.showForm(modal);
  }
}

export const Interaction = Action;
