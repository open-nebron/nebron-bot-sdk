import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import { GatewayOpcode, resolveScopesBitmask, Scopes, type ScopeResolvable } from '../intents.js';
import {
  ActivityBuilder,
  type ActivityActionEvent,
  type ActivityDefinition,
  type ActivityLaunchEvent,
  type ActivityLeaveEvent,
  type ActivityRecord,
  type ActivityScoreEvent,
} from '../builders/ActivityBuilder.js';
import { RestClient } from '../rest/RestClient.js';
import { ShardManager } from './ShardManager.js';
import {
  Action,
  AutocompleteInteraction,
  type RawAutocompleteRequest,
  type RawGatewayAction,
} from '../structures/Action.js';
import {
  Message,
  serializeMessageOptions,
  type MessageReplyInput,
  type RawGatewayMessage,
} from '../structures/Message.js';
import { VoiceAudioStream, type VoiceJoinResponse } from '../voice/VoiceAudioStream.js';
import { User, type RawUserProfile } from '../structures/User.js';

export interface BotUserProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  ownerId: string;
  flags: number;
  isVerified: boolean;
  isBot: true;
  locale?: string;
}

export interface ReadyEventPayload {
  v: number;
  session_id: string;
  shard: [number, number];
  locale?: string;
  bot: BotUserProfile;
  spaces: Array<{ id: string; permissions: string; installedBy: string }>;
}

export interface TriggerOptionChoice {
  name: string;
  value: string | number;
}

export interface TriggerOptionDefinition {
  name: string;
  description: string;
  type:
    | 'USER'
    | 'CHANNEL'
    | 'ROLE'
    | 'STRING'
    | 'INTEGER'
    | 'NUMBER'
    | 'BOOLEAN'
    | 'user'
    | 'channel'
    | 'role'
    | 'string'
    | 'integer'
    | 'number'
    | 'boolean';
  required?: boolean;
  autocomplete?: boolean;
  choices?: TriggerOptionChoice[];
}

export type TriggerType = 'slash' | 'message_context' | 'user_context';

export interface TriggerDefinition {
  name: string;
  description: string;
  type?: TriggerType;
  options?: TriggerOptionDefinition[];
  defaultMemberPermissions?: string | number;
}

export type PresenceStatus = 'online' | 'idle' | 'dnd';

export interface AgentPresenceOptions {
  status: PresenceStatus;
  activity?: string | null;
}

/** @deprecated Use `TriggerDefinition` instead */
export type SlashCommandDefinition = TriggerDefinition;

export interface AgentOptions {
  scopes?: ScopeResolvable;
  /** @deprecated Use `scopes` instead */
  intents?: ScopeResolvable;
  baseUrl?: string;
  gatewayUrl?: string;
  shard?: number;
  totalShards?: number;
  shards?: 'auto' | number;
  autoReconnect?: boolean;
  localesDir?: string;
  locales?: Record<string, Record<string, unknown>>;
}

export interface TranslateOptions {
  locale?: string | null;
  fallback?: string;
  vars?: Record<string, string | number>;
}

/** @deprecated Use `AgentOptions` instead */
export type ClientOptions = AgentOptions;

export interface AgentMemberPayload {
  guildId: string;
  spaceId: string;
  userId: string;
  actorId?: string | null;
  at?: string;
}

export interface AgentMemberUpdatePayload extends AgentMemberPayload {
  roles?: string[] | null;
  nickname?: string | null;
  timeoutUntil?: string | null;
  locale?: string;
}

export interface AgentMemberBanPayload {
  guildId: string;
  spaceId: string;
  userId: string;
  bannedBy?: string | null;
  reason?: string | null;
  at?: string;
}

export interface AgentMemberTimeoutPayload extends AgentMemberPayload {
  timeoutUntil: string | null;
}

export interface AgentMessageDeletePayload {
  id: string;
  messageId: string;
  channelId: string;
  spaceId: string | null;
}

export interface AgentReactionPayload {
  id: string;
  messageId: string;
  channelId: string;
  conversationId: string;
  spaceId: string | null;
  guildId: string | null;
  userId: string;
  emoji: string;
  encrypted?: boolean;
  metadataOnly?: boolean;
  at?: string;
}

export interface AgentReactionUser {
  id: string;
  userId: string;
}

export interface AgentVoiceState {
  spaceId: string;
  guildId: string;
  channelId: string | null;
  leftChannelId?: string;
  userId: string;
  action?: string;
  muted: boolean;
  deafened: boolean;
  serverMuted?: boolean;
  serverDeafened?: boolean;
  video?: boolean;
  speaking?: boolean;
  at?: string;
}

export interface AgentChannelPayload {
  id: string;
  channelId: string;
  spaceId: string;
  guildId: string;
  kind?: string;
  name?: string | null;
  deletedBy?: string | null;
  at?: string;
}

export interface AgentThreadPayload {
  id: string;
  threadId: string;
  parentConversationId: string | null;
  parentMessageId: string | null;
  spaceId: string;
  guildId: string;
  channelId?: string | null;
  title?: string | null;
  archived: boolean;
  archivedAt?: string | null;
  locked: boolean;
  actorId?: string | null;
  at?: string;
}

export interface AgentEvents {
  ready: [payload: ReadyEventPayload, agent: Agent];
  onMessage: [message: Message];
  message: [message: Message];
  onMessageUpdate: [message: Message];
  onMessageDelete: [payload: AgentMessageDeletePayload];
  onReactionAdd: [reaction: AgentReactionPayload, user: AgentReactionUser];
  reactionAdd: [reaction: AgentReactionPayload, user: AgentReactionUser];
  onReactionRemove: [reaction: AgentReactionPayload, user: AgentReactionUser];
  reactionRemove: [reaction: AgentReactionPayload, user: AgentReactionUser];
  onMemberJoin: [payload: AgentMemberPayload];
  memberJoin: [payload: AgentMemberPayload];
  onMemberLeave: [payload: AgentMemberPayload];
  memberLeave: [payload: AgentMemberPayload];
  onMemberUpdate: [payload: AgentMemberUpdatePayload];
  memberUpdate: [payload: AgentMemberUpdatePayload];
  onMemberBan: [payload: AgentMemberBanPayload];
  memberBan: [payload: AgentMemberBanPayload];
  onMemberTimeout: [payload: AgentMemberTimeoutPayload];
  memberTimeout: [payload: AgentMemberTimeoutPayload];
  onVoiceStateUpdate: [oldState: AgentVoiceState | null, newState: AgentVoiceState];
  voiceStateUpdate: [oldState: AgentVoiceState | null, newState: AgentVoiceState];
  onChannelCreate: [payload: AgentChannelPayload];
  channelCreate: [payload: AgentChannelPayload];
  onChannelDelete: [payload: AgentChannelPayload];
  channelDelete: [payload: AgentChannelPayload];
  onThreadCreate: [payload: AgentThreadPayload];
  threadCreate: [payload: AgentThreadPayload];
  onThreadUpdate: [payload: AgentThreadPayload];
  threadUpdate: [payload: AgentThreadPayload];
  onAction: [action: Action];
  action: [action: Action];
  commandExecute: [interaction: Action];
  autocomplete: [interaction: AutocompleteInteraction];
  // Legacy compatibility events
  messageCreate: [message: Message];
  messageUpdate: [message: Message];
  messageDelete: [payload: AgentMessageDeletePayload];
  guildMemberAdd: [payload: AgentMemberPayload];
  guildMemberRemove: [payload: AgentMemberPayload];
  interactionCreate: [action: Action];
  disconnect: [code: number, reason: string];
  error: [error: Error];
}

export type ClientEvents = AgentEvents;

/**
 * Primary Nebron Bot & App client (`Agent` / `NebronApp`).
 */
export class Agent extends EventEmitter {
  public readonly scopesBitmask: number;
  public readonly rest: RestClient;
  private readonly baseUrl: string;
  private readonly gatewayBaseUrl: string;
  private readonly shard: number;
  private readonly totalShards: number;
  private readonly shardsOption?: 'auto' | number;
  private readonly autoReconnect: boolean;
  private readonly localeBundles = new Map<string, Record<string, unknown>>();
  public shardManager: ShardManager | null = null;

  private token = '';
  private ws: WebSocket | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private seq = 0;
  private destroyed = false;
  private currentPresence: AgentPresenceOptions | null = null;
  private readonly voiceServerWaiters = new Map<
    string,
    { resolve: (payload: Record<string, any>) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  public user: BotUserProfile | null = null;
  public locale: string = 'en-US';
  public spaces: Array<{ id: string; permissions: string; installedBy: string }> = [];

  public readonly voice = {
    join: async (
      channelId: string,
      options?: { spaceId?: string; selfMute?: boolean; selfDeaf?: boolean; connectLiveKit?: boolean }
    ): Promise<VoiceAudioStream> => {
      if ((this.scopesBitmask & Scopes.VoiceConnect) !== Scopes.VoiceConnect) {
        throw new Error('voice.connect scope (Scopes.VoiceConnect) is required to join voice channels');
      }

      let joinInfo: VoiceJoinResponse;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const d = await this.requestVoiceServerUpdate(channelId, options);
        joinInfo = {
          token: String(d.token ?? ''),
          livekitUrl: String(d.livekit_url ?? d.livekitUrl ?? ''),
          roomName: String(d.room_name ?? d.roomName ?? `space-voice-${channelId}`),
          channelId: String(d.channel_id ?? d.channelId ?? channelId),
          canSpeak: Boolean(d.can_speak ?? d.canSpeak ?? true),
          selfMute: Boolean(d.self_mute ?? options?.selfMute ?? false),
          selfDeaf: Boolean(d.self_deaf ?? options?.selfDeaf ?? false),
          sampleRate: typeof d.sampleRate === 'number' ? d.sampleRate : 48000,
          channels: typeof d.channels === 'number' ? d.channels : 2,
        };
      } else {
        const res = await this.rest.request<VoiceJoinResponse>(
          'POST',
          `/channels/${encodeURIComponent(channelId)}/voice/join`
        );
        joinInfo = {
          ...res,
          channelId,
          selfMute: Boolean(options?.selfMute),
          selfDeaf: Boolean(options?.selfDeaf),
        };
      }

      const connection = new VoiceAudioStream(this, joinInfo);
      if (options?.connectLiveKit) {
        await connection.connectLiveKit();
      }
      return connection;
    },
  };

  private requestVoiceServerUpdate(
    channelId: string,
    options?: { spaceId?: string; selfMute?: boolean; selfDeaf?: boolean }
  ): Promise<Record<string, any>> {
    return new Promise((resolve, reject) => {
      const existing = this.voiceServerWaiters.get(channelId);
      if (existing) {
        clearTimeout(existing.timer);
        existing.reject(new Error('Superseded by newer voice join request'));
        this.voiceServerWaiters.delete(channelId);
      }

      const timer = setTimeout(() => {
        this.voiceServerWaiters.delete(channelId);
        reject(new Error(`Timed out waiting for Gateway Opcode 5 (VOICE_SERVER_UPDATE) for ${channelId}`));
      }, 5000);
      timer.unref();

      this.voiceServerWaiters.set(channelId, { resolve, reject, timer });
      this.ws!.send(
        JSON.stringify({
          op: GatewayOpcode.VOICE_STATE_UPDATE,
          d: {
            channel_id: channelId,
            ...(options?.spaceId ? { space_id: options.spaceId } : {}),
            self_mute: Boolean(options?.selfMute),
            self_deaf: Boolean(options?.selfDeaf),
          },
        })
      );
    });
  }

  public sendVoiceStateModify(options: { selfMute?: boolean; selfDeaf?: boolean }): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          op: GatewayOpcode.VOICE_STATE_MODIFY,
          d: {
            ...(options.selfMute !== undefined ? { self_mute: Boolean(options.selfMute) } : {}),
            ...(options.selfDeaf !== undefined ? { self_deaf: Boolean(options.selfDeaf) } : {}),
          },
        })
      );
    }
  }

  public sendVoiceLeaveGateway(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          op: GatewayOpcode.VOICE_STATE_UPDATE,
          d: {
            channel_id: null,
            self_mute: false,
            self_deaf: false,
          },
        })
      );
    }
  }

  public readonly channels = {
    send: async (channelId: string, input: MessageReplyInput): Promise<Message> => {
      const payload = serializeMessageOptions(input);
      const res = await this.rest.request<{ data: RawGatewayMessage }>(
        'POST',
        `/channels/${encodeURIComponent(channelId)}/messages`,
        payload
      );
      return new Message(this, { ...res.data, channelId });
    },
    triggerTyping: async (channelId: string): Promise<void> => {
      await this.rest.request('POST', `/channels/${encodeURIComponent(channelId)}/typing`);
    },
  };

  public readonly files = {
    createUploadSlot: async (params: {
      filename: string;
      contentType?: string;
      maxBytes?: number;
    }) => {
      return this.rest.request<{
        uploadUrl: string;
        method: string;
        postUrl?: string;
        fields?: Record<string, string>;
        fileKey: string;
        filename: string;
        publicUrl?: string | null;
        expiresAt: string;
        maxBytes: number;
      }>('POST', '/upload', params);
    },
  };

  public readonly threads = {
    update: async (
      threadId: string,
      patch: { archived?: boolean; locked?: boolean }
    ): Promise<Record<string, unknown>> => {
      const res = await this.rest.request<{ thread: Record<string, unknown> }>(
        'PATCH',
        `/threads/${encodeURIComponent(threadId)}`,
        patch
      );
      return res.thread;
    },
  };

  public readonly users = {
    fetch: async (userId: string): Promise<User> => {
      const res = await this.rest.request<{ user?: RawUserProfile } & RawUserProfile>(
        'GET',
        `/users/${encodeURIComponent(userId)}`
      );
      return new User(this, res.user ?? res);
    },
    send: async (userId: string, input: MessageReplyInput): Promise<Message> => {
      const payload = serializeMessageOptions(input);
      const res = await this.rest.request<{ data: RawGatewayMessage; conversationId?: string }>(
        'POST',
        `/users/${encodeURIComponent(userId)}/messages`,
        payload
      );
      return new Message(this, {
        ...res.data,
        channelId: res.conversationId ?? res.data.conversationId ?? '',
      });
    },
  };

  public readonly spacesApi = {
    addMemberRole: async (spaceId: string, userId: string, roleId: string) => {
      return this.rest.request<{ member: Record<string, unknown> }>(
        'PUT',
        `/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`
      );
    },
    removeMemberRole: async (spaceId: string, userId: string, roleId: string) => {
      return this.rest.request<{ member: Record<string, unknown> }>(
        'DELETE',
        `/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`
      );
    },
    banMember: async (spaceId: string, userId: string, reason?: string) => {
      return this.rest.request<Record<string, unknown>>(
        'PUT',
        `/spaces/${encodeURIComponent(spaceId)}/bans/${encodeURIComponent(userId)}`,
        reason ? { reason } : {}
      );
    },
    unbanMember: async (spaceId: string, userId: string) => {
      return this.rest.request<{ ok: boolean }>(
        'DELETE',
        `/spaces/${encodeURIComponent(spaceId)}/bans/${encodeURIComponent(userId)}`
      );
    },
    kickMember: async (spaceId: string, userId: string, reason?: string) => {
      return this.rest.request<{ ok: boolean }>(
        'DELETE',
        `/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
        reason ? { reason } : {}
      );
    },
    timeoutMember: async (
      spaceId: string,
      userId: string,
      communication_disabled_until: string | null,
      reason?: string
    ) => {
      return this.rest.request<{ member: Record<string, unknown> }>(
        'PATCH',
        `/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}`,
        {
          communication_disabled_until,
          ...(reason ? { reason } : {}),
        }
      );
    },
  };

  public readonly triggers = {
    register: async (trigger: TriggerDefinition) => {
      return this.rest.request<{ command: Record<string, unknown> }>(
        'PUT',
        '/gateway/commands',
        trigger
      );
    },
    setWebhook: async (url: string | null, secret?: string | null) => {
      return this.rest.request<{ bot: BotUserProfile & { webhookUrl: string | null } }>(
        'PUT',
        '/gateway/webhook',
        { url, ...(secret ? { secret } : {}) }
      );
    },
  };

  /** @deprecated Use `agent.triggers` instead */
  public readonly commands = this.triggers;

  /**
   * Manage runnable HTML / ZIP / external self-hosted Games & Activities for this bot.
   */
  public readonly activities = {
    list: async () => {
      const res = await this.rest.request<{ activities: ActivityRecord[] }>(
        'GET',
        '/gateway/activities'
      );
      return res.activities ?? [];
    },
    register: async (activity: ActivityBuilder | ActivityDefinition) => {
      const payload =
        activity instanceof ActivityBuilder ? activity.toJSON() : activity;
      const res = await this.rest.request<{ activity: ActivityRecord }>(
        'PUT',
        '/gateway/activities',
        payload
      );
      return res.activity;
    },
    delete: async (slug: string) => {
      return this.rest.request<{ deleted: boolean; slug: string }>(
        'DELETE',
        `/gateway/activities/${encodeURIComponent(slug)}`
      );
    },
    setState: async (instanceId: string, state: unknown) => {
      return this.rest.request<{ ok: boolean; instanceId: string }>(
        'POST',
        `/gateway/activities/instances/${encodeURIComponent(instanceId)}/state`,
        { state }
      );
    },
    postResult: async (
      instanceId: string,
      result: {
        content?: string;
        cards?: Array<Record<string, unknown>>;
        title?: string;
        description?: string;
        color?: string;
      }
    ) => {
      return this.rest.request<{ ok: boolean; message: Record<string, unknown> }>(
        'POST',
        `/gateway/activities/instances/${encodeURIComponent(instanceId)}/result`,
        result
      );
    },
  };

  public onActivityLaunch(
    listener: (event: ActivityLaunchEvent) => void | Promise<void>
  ): this {
    return this.on('activityLaunch', listener);
  }

  public onActivityAction(
    listener: (event: ActivityActionEvent) => void | Promise<void>
  ): this {
    return this.on('activityAction', listener);
  }

  public onActivityScore(
    listener: (event: ActivityScoreEvent) => void | Promise<void>
  ): this {
    return this.on('activityScore', listener);
  }

  public onActivityLeave(
    listener: (event: ActivityLeaveEvent) => void | Promise<void>
  ): this {
    return this.on('activityLeave', listener);
  }

  constructor(options: AgentOptions = {}) {
    super();
    this.scopesBitmask = resolveScopesBitmask(options.scopes ?? options.intents ?? 0);
    this.baseUrl = (options.baseUrl ?? 'https://bot.nebron.live').replace(/\/+$/, '');
    this.gatewayBaseUrl = (
      options.gatewayUrl ??
      this.baseUrl.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://')
    ).replace(/\/+$/, '');
    this.shard = options.shard ?? 0;
    this.totalShards = options.totalShards ?? 1;
    this.shardsOption = options.shards;
    this.autoReconnect = options.autoReconnect ?? false;
    this.rest = new RestClient(this.baseUrl);
    if (options.locales) {
      this.loadLocales(options.locales);
    }
    if (options.localesDir) {
      this.loadLocales(options.localesDir);
    }
  }

  public loadLocales(dirOrMap: string | Record<string, Record<string, unknown>>): this {
    if (typeof dirOrMap === 'string') {
      const resolved = path.resolve(dirOrMap);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        for (const entry of fs.readdirSync(resolved)) {
          if (!entry.endsWith('.json')) continue;
          const localeName = entry.slice(0, -5);
          const raw = fs.readFileSync(path.join(resolved, entry), 'utf8');
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          this.localeBundles.set(localeName, {
            ...(this.localeBundles.get(localeName) ?? {}),
            ...parsed,
          });
        }
      }
      return this;
    }

    for (const [localeName, bundle] of Object.entries(dirOrMap)) {
      this.localeBundles.set(localeName, {
        ...(this.localeBundles.get(localeName) ?? {}),
        ...bundle,
      });
    }
    return this;
  }

  private lookupLocaleKey(locale: string, key: string): string | null {
    const bundle = this.localeBundles.get(locale);
    if (!bundle) return null;
    if (typeof bundle[key] === 'string') return bundle[key] as string;
    const parts = key.split('.');
    let cursor: unknown = bundle;
    for (const part of parts) {
      if (cursor && typeof cursor === 'object' && part in (cursor as Record<string, unknown>)) {
        cursor = (cursor as Record<string, unknown>)[part];
      } else {
        cursor = undefined;
        break;
      }
    }
    return typeof cursor === 'string' ? cursor : null;
  }

  public t(key: string, options: TranslateOptions = {}): string {
    const fallback = options.fallback ?? 'en-US';
    const candidates: string[] = [];
    if (options.locale) {
      candidates.push(options.locale);
      const base = options.locale.split('-')[0];
      if (base && base !== options.locale) candidates.push(base);
    }
    candidates.push(fallback);
    const fallbackBase = fallback.split('-')[0];
    if (fallbackBase && fallbackBase !== fallback) candidates.push(fallbackBase);

    let template: string | null = null;
    for (const loc of candidates) {
      template = this.lookupLocaleKey(loc, key);
      if (template !== null) break;
    }
    if (template === null) return key;

    if (!options.vars) return template;
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, varName: string) => {
      const val = options.vars?.[varName];
      return val !== undefined ? String(val) : `{{${varName}}}`;
    });
  }

  /** @deprecated Use `agent.scopesBitmask` instead */
  get intentsBitmask(): number {
    return this.scopesBitmask;
  }

  public override on<K extends keyof AgentEvents>(
    event: K,
    listener: (...args: AgentEvents[K]) => void
  ): this;
  public override on(event: string | symbol, listener: (...args: any[]) => void): this;
  public override on(event: string | symbol, listener: (...args: any[]) => void): this {
    return super.on(event, listener);
  }

  public override once<K extends keyof AgentEvents>(
    event: K,
    listener: (...args: AgentEvents[K]) => void
  ): this;
  public override once(event: string | symbol, listener: (...args: any[]) => void): this;
  public override once(event: string | symbol, listener: (...args: any[]) => void): this {
    return super.once(event, listener);
  }

  public onReady(listener: (payload: ReadyEventPayload, agent: Agent) => void): this {
    return this.on('ready', listener);
  }

  public onMessage(listener: (message: Message) => void | Promise<void>): this {
    return this.on('onMessage', (msg) => {
      void Promise.resolve(listener(msg)).catch((err) => this.emit('error', err));
    });
  }

  public onMessageUpdate(listener: (message: Message) => void | Promise<void>): this {
    return this.on('onMessageUpdate', (msg) => {
      void Promise.resolve(listener(msg)).catch((err) => this.emit('error', err));
    });
  }

  public onMessageDelete(listener: (payload: AgentMessageDeletePayload) => void | Promise<void>): this {
    return this.on('onMessageDelete', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onAction(listener: (action: Action) => void | Promise<void>): this;
  public onAction(
    actionName: string,
    listener: (action: Action) => void | Promise<void>
  ): this;
  public onAction(
    nameOrListener: string | ((action: Action) => void | Promise<void>),
    maybeListener?: (action: Action) => void | Promise<void>
  ): this {
    if (typeof nameOrListener === 'function') {
      return this.on('onAction', (action) => {
        void Promise.resolve(nameOrListener(action)).catch((err) => this.emit('error', err));
      });
    }
    const targetName = nameOrListener.trim().toLowerCase();
    const handler = maybeListener!;
    return this.on('onAction', (action) => {
      const actualName = (action.triggerName ?? action.commandName ?? action.customId ?? '')
        .trim()
        .toLowerCase();
      if (actualName === targetName) {
        void Promise.resolve(handler(action)).catch((err) => this.emit('error', err));
      }
    });
  }

  public setPresence(presence: AgentPresenceOptions): void {
    const payload: AgentPresenceOptions = {
      status: presence.status,
      activity: presence.activity ?? null,
    };
    this.currentPresence = payload;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          op: GatewayOpcode.PRESENCE_UPDATE,
          d: payload,
        })
      );
    }
  }

  public onMemberJoin(listener: (payload: AgentMemberPayload) => void | Promise<void>): this {
    return this.on('onMemberJoin', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onMemberLeave(listener: (payload: AgentMemberPayload) => void | Promise<void>): this {
    return this.on('onMemberLeave', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onMemberUpdate(
    listener: (payload: AgentMemberUpdatePayload) => void | Promise<void>
  ): this {
    return this.on('onMemberUpdate', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onMemberBan(listener: (payload: AgentMemberBanPayload) => void | Promise<void>): this {
    return this.on('onMemberBan', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onMemberTimeout(
    listener: (payload: AgentMemberTimeoutPayload) => void | Promise<void>
  ): this {
    return this.on('onMemberTimeout', (payload) => {
      void Promise.resolve(listener(payload)).catch((err) => this.emit('error', err));
    });
  }

  public onReactionAdd(
    listener: (reaction: AgentReactionPayload, user: AgentReactionUser) => void | Promise<void>
  ): this {
    return this.on('onReactionAdd', (reaction, user) => {
      void Promise.resolve(listener(reaction, user)).catch((err) => this.emit('error', err));
    });
  }

  public onReactionRemove(
    listener: (reaction: AgentReactionPayload, user: AgentReactionUser) => void | Promise<void>
  ): this {
    return this.on('onReactionRemove', (reaction, user) => {
      void Promise.resolve(listener(reaction, user)).catch((err) => this.emit('error', err));
    });
  }

  public onVoiceStateUpdate(
    listener: (oldState: AgentVoiceState | null, newState: AgentVoiceState) => void | Promise<void>
  ): this {
    return this.on('onVoiceStateUpdate', (oldState, newState) => {
      void Promise.resolve(listener(oldState, newState)).catch((err) => this.emit('error', err));
    });
  }

  public onChannelCreate(
    listener: (channel: AgentChannelPayload) => void | Promise<void>
  ): this {
    return this.on('onChannelCreate', (channel) => {
      void Promise.resolve(listener(channel)).catch((err) => this.emit('error', err));
    });
  }

  public onChannelDelete(
    listener: (channel: AgentChannelPayload) => void | Promise<void>
  ): this {
    return this.on('onChannelDelete', (channel) => {
      void Promise.resolve(listener(channel)).catch((err) => this.emit('error', err));
    });
  }

  public async login(token: string): Promise<string> {
    if (!token || !token.trim()) {
      throw new Error('Bot token must be provided to agent.login()');
    }
    this.destroyed = false;
    this.token = token.trim();
    this.rest.setToken(this.token);

    if (
      this.shardsOption === 'auto' ||
      (typeof this.shardsOption === 'number' && this.shardsOption > 1)
    ) {
      this.shardManager = new ShardManager(
        {
          scopes: this.scopesBitmask,
          baseUrl: this.baseUrl,
          gatewayUrl: this.gatewayBaseUrl,
          autoReconnect: this.autoReconnect,
          shards: this.shardsOption,
          token: this.token,
        },
        (opts) => new Agent(opts),
        this
      );
      await this.shardManager.spawn(this.shardsOption);
      return this.token;
    }

    return this.connectGateway();
  }

  private connectGateway(): Promise<string> {
    return new Promise((resolve, reject) => {
      let resolved = false;
      const wsUrl = `${this.gatewayBaseUrl}/gateway?shard=${this.shard}&total_shards=${this.totalShards}`;

      const ws = new WebSocket(wsUrl, {
        headers: {
          Authorization: `Bot ${this.token}`,
        },
      });
      this.ws = ws;

      const failOnce = (err: Error) => {
        if (!resolved) {
          resolved = true;
          reject(err);
        } else {
          this.emit('error', err);
        }
      };

      ws.on('error', (err) => {
        failOnce(err instanceof Error ? err : new Error(String(err)));
      });

      ws.on('message', (raw) => {
        let frame: { op: number; t?: string | null; s?: number | null; d?: any };
        try {
          frame = JSON.parse(raw.toString());
        } catch {
          return;
        }

        if (typeof frame.s === 'number') {
          this.seq = frame.s;
        }

        if (frame.op === GatewayOpcode.HELLO) {
          const intervalMs = Number(frame.d?.heartbeat_interval) || 30_000;
          this.startHeartbeat(intervalMs);
          return;
        }

        if (frame.op === GatewayOpcode.HEARTBEAT_ACK) {
          return;
        }

        if (frame.op === GatewayOpcode.VOICE_SERVER_UPDATE) {
          const payload = (frame.d ?? {}) as Record<string, any>;
          const targetChannelId = String(payload.channel_id ?? payload.channelId ?? '');
          const waiter =
            this.voiceServerWaiters.get(targetChannelId) ??
            Array.from(this.voiceServerWaiters.values())[0];
          if (waiter) {
            clearTimeout(waiter.timer);
            if (targetChannelId) {
              this.voiceServerWaiters.delete(targetChannelId);
            } else {
              this.voiceServerWaiters.clear();
            }
            if (payload.error) {
              waiter.reject(new Error(String(payload.message ?? payload.error)));
            } else {
              waiter.resolve(payload);
            }
          }
          this.emit('voiceServerUpdate', payload);
          return;
        }

        if (frame.op === GatewayOpcode.DISPATCH && frame.t) {
          this.handleDispatch(frame.t, frame.d);
          if (frame.t === 'READY' && !resolved) {
            resolved = true;
            resolve(this.token);
          }
        }
      });

      ws.on('close', (code, reason) => {
        this.stopHeartbeat();
        const reasonStr = reason.toString();
        if (!resolved) {
          resolved = true;
          reject(new Error(`Gateway closed before READY (${code}: ${reasonStr})`));
          return;
        }
        this.emit('disconnect', code, reasonStr);
        if (this.autoReconnect && !this.destroyed && code !== 4004) {
          setTimeout(() => {
            if (!this.destroyed) {
              this.connectGateway().catch((err) => this.emit('error', err));
            }
          }, 2000).unref();
        }
      });
    });
  }

  private startHeartbeat(intervalMs: number): void {
    this.stopHeartbeat();
    const safeMs = Math.max(500, Math.min(intervalMs, 35_000));
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ op: GatewayOpcode.HEARTBEAT, d: this.seq }));
      }
    }, safeMs);
    this.heartbeatTimer.unref();
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private handleDispatch(event: string, data: any): void {
    switch (event) {
      case 'READY': {
        this.user = data?.bot ?? null;
        this.locale = data?.locale ?? data?.bot?.locale ?? 'en-US';
        this.spaces = Array.isArray(data?.spaces) ? data.spaces : [];
        if (this.currentPresence && this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({
              op: GatewayOpcode.PRESENCE_UPDATE,
              d: this.currentPresence,
            })
          );
        }
        this.emit('ready', data as ReadyEventPayload, this);
        break;
      }
      case 'MESSAGE_CREATE': {
        const msg = new Message(this, data as RawGatewayMessage);
        this.emit('onMessage', msg);
        this.emit('message', msg);
        this.emit('messageCreate', msg);
        break;
      }
      case 'MESSAGE_UPDATE': {
        const msg = new Message(this, data as RawGatewayMessage);
        this.emit('onMessageUpdate', msg);
        this.emit('messageUpdate', msg);
        break;
      }
      case 'MESSAGE_DELETE': {
        this.emit('onMessageDelete', data);
        this.emit('messageDelete', data);
        break;
      }
      case 'MESSAGE_REACTION_ADD': {
        const reaction = data as AgentReactionPayload;
        const user: AgentReactionUser = {
          id: reaction.userId,
          userId: reaction.userId,
        };
        this.emit('onReactionAdd', reaction, user);
        this.emit('reactionAdd', reaction, user);
        break;
      }
      case 'MESSAGE_REACTION_REMOVE': {
        const reaction = data as AgentReactionPayload;
        const user: AgentReactionUser = {
          id: reaction.userId,
          userId: reaction.userId,
        };
        this.emit('onReactionRemove', reaction, user);
        this.emit('reactionRemove', reaction, user);
        break;
      }
      case 'GUILD_MEMBER_ADD': {
        this.emit('onMemberJoin', data);
        this.emit('memberJoin', data);
        this.emit('guildMemberAdd', data);
        break;
      }
      case 'GUILD_MEMBER_REMOVE': {
        this.emit('onMemberLeave', data);
        this.emit('memberLeave', data);
        this.emit('guildMemberRemove', data);
        break;
      }
      case 'GUILD_MEMBER_UPDATE': {
        const normalized = {
          ...(data ?? {}),
          locale: typeof data?.locale === 'string' && data.locale ? data.locale : 'en-US',
        } as AgentMemberUpdatePayload;
        this.emit('onMemberUpdate', normalized);
        this.emit('memberUpdate', normalized);
        break;
      }
      case 'GUILD_MEMBER_BAN': {
        this.emit('onMemberBan', data);
        this.emit('memberBan', data);
        break;
      }
      case 'GUILD_MEMBER_TIMEOUT': {
        this.emit('onMemberTimeout', data);
        this.emit('memberTimeout', data);
        break;
      }
      case 'VOICE_STATE_UPDATE': {
        const oldState = (data?.oldState ?? null) as AgentVoiceState | null;
        const newState = (data?.newState ?? data) as AgentVoiceState;
        this.emit('onVoiceStateUpdate', oldState, newState);
        this.emit('voiceStateUpdate', oldState, newState);
        break;
      }
      case 'CHANNEL_CREATE': {
        this.emit('onChannelCreate', data);
        this.emit('channelCreate', data);
        break;
      }
      case 'CHANNEL_DELETE': {
        this.emit('onChannelDelete', data);
        this.emit('channelDelete', data);
        break;
      }
      case 'THREAD_CREATE': {
        this.emit('onThreadCreate', data);
        this.emit('threadCreate', data);
        break;
      }
      case 'THREAD_UPDATE': {
        this.emit('onThreadUpdate', data);
        this.emit('threadUpdate', data);
        break;
      }
      case 'INTERACTION_CREATE':
      case 'ACTION_TRIGGERED': {
        const action = new Action(this, data as RawGatewayAction);
        this.emit('onAction', action);
        this.emit('action', action);
        this.emit('interactionCreate', action);
        if (action.isTrigger()) {
          this.emit('commandExecute', action);
        }
        break;
      }
      case 'AUTOCOMPLETE_REQUEST': {
        const ac = new AutocompleteInteraction(this, data as RawAutocompleteRequest);
        this.emit('autocomplete', ac);
        break;
      }
      case 'ACTIVITY_LAUNCH': {
        this.emit('activityLaunch', data as ActivityLaunchEvent);
        break;
      }
      case 'ACTIVITY_ACTION': {
        this.emit('activityAction', data as ActivityActionEvent);
        break;
      }
      case 'ACTIVITY_SCORE': {
        this.emit('activityScore', data as ActivityScoreEvent);
        break;
      }
      case 'ACTIVITY_LEAVE': {
        this.emit('activityLeave', data as ActivityLeaveEvent);
        break;
      }
      default:
        break;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopHeartbeat();
    if (this.shardManager) {
      this.shardManager.destroy();
      this.shardManager = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Agent shutdown');
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }
}

export const NebronApp = Agent;
export const Client = Agent;
