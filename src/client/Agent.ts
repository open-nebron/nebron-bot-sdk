import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { GatewayOpcode, resolveScopesBitmask, Scopes, type ScopeResolvable } from '../intents.js';
import { RestClient } from '../rest/RestClient.js';
import { Action, type RawGatewayAction } from '../structures/Action.js';
import {
  Message,
  serializeMessageOptions,
  type MessageReplyInput,
  type RawGatewayMessage,
} from '../structures/Message.js';
import { VoiceAudioStream, type VoiceJoinResponse } from '../voice/VoiceAudioStream.js';

export interface BotUserProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  ownerId: string;
  flags: number;
  isVerified: boolean;
  isBot: true;
}

export interface ReadyEventPayload {
  v: number;
  session_id: string;
  shard: [number, number];
  bot: BotUserProfile;
  spaces: Array<{ id: string; permissions: string; installedBy: string }>;
}

export interface TriggerOptionDefinition {
  name: string;
  description: string;
  type: 'string' | 'integer' | 'boolean' | 'user' | 'channel';
  required?: boolean;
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
  autoReconnect?: boolean;
}

/** @deprecated Use `AgentOptions` instead */
export type ClientOptions = AgentOptions;

export interface AgentMemberPayload {
  guildId: string;
  spaceId: string;
  userId: string;
  actorId?: string | null;
}

export interface AgentMessageDeletePayload {
  id: string;
  messageId: string;
  channelId: string;
  spaceId: string | null;
}

export interface AgentEvents {
  ready: [payload: ReadyEventPayload, agent: Agent];
  onMessage: [message: Message];
  onMessageUpdate: [message: Message];
  onMessageDelete: [payload: AgentMessageDeletePayload];
  onMemberJoin: [payload: AgentMemberPayload];
  onMemberLeave: [payload: AgentMemberPayload];
  onAction: [action: Action];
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
  private readonly autoReconnect: boolean;

  private token = '';
  private ws: WebSocket | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private seq = 0;
  private destroyed = false;
  private currentPresence: AgentPresenceOptions | null = null;

  public user: BotUserProfile | null = null;
  public spaces: Array<{ id: string; permissions: string; installedBy: string }> = [];

  public readonly voice = {
    join: async (channelId: string): Promise<VoiceAudioStream> => {
      if ((this.scopesBitmask & Scopes.VoiceConnect) !== Scopes.VoiceConnect) {
        throw new Error('voice.connect scope (Scopes.VoiceConnect) is required to join voice channels');
      }
      const res = await this.rest.request<VoiceJoinResponse>(
        'POST',
        `/channels/${encodeURIComponent(channelId)}/voice/join`
      );
      return new VoiceAudioStream(this, { ...res, channelId });
    },
  };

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

  public readonly spacesApi = {
    addMemberRole: async (spaceId: string, userId: string, roleId: string) => {
      return this.rest.request<{ member: Record<string, unknown> }>(
        'PUT',
        `/spaces/${encodeURIComponent(spaceId)}/members/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`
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

  constructor(options: AgentOptions = {}) {
    super();
    this.scopesBitmask = resolveScopesBitmask(options.scopes ?? options.intents ?? 0);
    this.baseUrl = (options.baseUrl ?? 'http://localhost:4009').replace(/\/+$/, '');
    this.gatewayBaseUrl = (
      options.gatewayUrl ??
      this.baseUrl.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://')
    ).replace(/\/+$/, '');
    this.shard = options.shard ?? 0;
    this.totalShards = options.totalShards ?? 1;
    this.autoReconnect = options.autoReconnect ?? false;
    this.rest = new RestClient(this.baseUrl);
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

  public async login(token: string): Promise<string> {
    if (!token || !token.trim()) {
      throw new Error('Bot token must be provided to agent.login()');
    }
    this.destroyed = false;
    this.token = token.trim();
    this.rest.setToken(this.token);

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
      case 'GUILD_MEMBER_ADD': {
        this.emit('onMemberJoin', data);
        this.emit('guildMemberAdd', data);
        break;
      }
      case 'GUILD_MEMBER_REMOVE': {
        this.emit('onMemberLeave', data);
        this.emit('guildMemberRemove', data);
        break;
      }
      case 'INTERACTION_CREATE':
      case 'ACTION_TRIGGERED': {
        const action = new Action(this, data as RawGatewayAction);
        this.emit('onAction', action);
        this.emit('interactionCreate', action);
        break;
      }
      default:
        break;
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopHeartbeat();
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
