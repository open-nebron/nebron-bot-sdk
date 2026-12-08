import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { GatewayOpcode, resolveIntentsBitmask, type IntentResolvable } from '../intents.js';
import { RestClient } from '../rest/RestClient.js';
import { Interaction, type RawGatewayInteraction } from '../structures/Interaction.js';
import {
  Message,
  serializeMessageOptions,
  type MessageReplyInput,
  type RawGatewayMessage,
} from '../structures/Message.js';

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

export interface SlashCommandDefinition {
  name: string;
  description: string;
  options?: Array<{
    name: string;
    description: string;
    type: 'string' | 'integer' | 'boolean' | 'user' | 'channel';
    required?: boolean;
  }>;
  defaultMemberPermissions?: string | number;
}

export interface ClientOptions {
  intents: IntentResolvable;
  baseUrl?: string;
  gatewayUrl?: string;
  shard?: number;
  totalShards?: number;
  autoReconnect?: boolean;
}

export interface ClientEvents {
  ready: [payload: ReadyEventPayload, client: Client];
  messageCreate: [message: Message];
  messageUpdate: [message: Message];
  messageDelete: [payload: { id: string; messageId: string; channelId: string; spaceId: string | null }];
  guildMemberAdd: [payload: { guildId: string; spaceId: string; userId: string; actorId?: string | null }];
  guildMemberRemove: [payload: { guildId: string; spaceId: string; userId: string; actorId?: string | null }];
  interactionCreate: [interaction: Interaction];
  disconnect: [code: number, reason: string];
  error: [error: Error];
}

export class Client extends EventEmitter {
  public readonly intentsBitmask: number;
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

  public user: BotUserProfile | null = null;
  public spaces: Array<{ id: string; permissions: string; installedBy: string }> = [];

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

  public readonly commands = {
    register: async (command: SlashCommandDefinition) => {
      return this.rest.request<{ command: Record<string, unknown> }>(
        'PUT',
        '/gateway/commands',
        command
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

  constructor(options: ClientOptions) {
    super();
    this.intentsBitmask = resolveIntentsBitmask(options.intents);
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

  public override on<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void
  ): this;
  public override on(event: string | symbol, listener: (...args: any[]) => void): this;
  public override on(event: string | symbol, listener: (...args: any[]) => void): this {
    return super.on(event, listener);
  }

  public override once<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void
  ): this;
  public override once(event: string | symbol, listener: (...args: any[]) => void): this;
  public override once(event: string | symbol, listener: (...args: any[]) => void): this {
    return super.once(event, listener);
  }

  public async login(token: string): Promise<string> {
    if (!token || !token.trim()) {
      throw new Error('Bot token must be provided to client.login()');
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
        this.emit('ready', data as ReadyEventPayload, this);
        break;
      }
      case 'MESSAGE_CREATE': {
        this.emit('messageCreate', new Message(this, data as RawGatewayMessage));
        break;
      }
      case 'MESSAGE_UPDATE': {
        this.emit('messageUpdate', new Message(this, data as RawGatewayMessage));
        break;
      }
      case 'MESSAGE_DELETE': {
        this.emit('messageDelete', data);
        break;
      }
      case 'GUILD_MEMBER_ADD': {
        this.emit('guildMemberAdd', data);
        break;
      }
      case 'GUILD_MEMBER_REMOVE': {
        this.emit('guildMemberRemove', data);
        break;
      }
      case 'INTERACTION_CREATE': {
        this.emit('interactionCreate', new Interaction(this, data as RawGatewayInteraction));
        break;
      }
      default:
        break;
    }
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    this.stopHeartbeat();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      await new Promise<void>((resolve) => {
        if (sock.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        sock.once('close', () => resolve());
        sock.close(1000, 'Client destroyed');
        setTimeout(resolve, 250).unref();
      });
    }
  }
}
