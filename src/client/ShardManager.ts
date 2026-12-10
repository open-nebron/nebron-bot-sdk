import { EventEmitter } from 'node:events';
import type { Agent, AgentOptions } from './Agent.js';

export interface ShardManagerOptions extends Omit<AgentOptions, 'shard' | 'totalShards' | 'shards'> {
  totalShards?: 'auto' | number;
  shards?: 'auto' | number;
  token: string;
}

const FORWARDED_EVENTS = [
  'ready',
  'onMessage',
  'messageCreate',
  'message',
  'onMessageUpdate',
  'messageUpdate',
  'onMessageDelete',
  'messageDelete',
  'onMemberJoin',
  'memberJoin',
  'onMemberLeave',
  'memberLeave',
  'onMemberUpdate',
  'memberUpdate',
  'onMemberBan',
  'memberBan',
  'onMemberTimeout',
  'memberTimeout',
  'onReactionAdd',
  'reactionAdd',
  'onReactionRemove',
  'reactionRemove',
  'onVoiceStateUpdate',
  'voiceStateUpdate',
  'onChannelCreate',
  'channelCreate',
  'onChannelDelete',
  'channelDelete',
  'onThreadCreate',
  'threadCreate',
  'onThreadUpdate',
  'threadUpdate',
  'onAction',
  'action',
  'interactionCreate',
  'commandExecute',
  'autocomplete',
  'voiceServerUpdate',
  'disconnect',
  'error',
] as const;

export class ShardManager extends EventEmitter {
  public readonly shards = new Map<number, Agent>();
  public totalShardsCount = 1;
  private readonly token: string;
  private readonly baseOptions: AgentOptions;
  private readonly agentFactory: (opts: AgentOptions) => Agent;
  private readonly targetSink?: EventEmitter;

  constructor(
    options: ShardManagerOptions,
    agentFactory: (opts: AgentOptions) => Agent,
    targetSink?: EventEmitter
  ) {
    super();
    this.token = options.token;
    const { totalShards, shards, token: _tok, ...rest } = options;
    this.baseOptions = rest;
    this.agentFactory = agentFactory;
    this.targetSink = targetSink;
    const requested = shards ?? totalShards ?? 1;
    if (typeof requested === 'number' && Number.isInteger(requested) && requested > 0) {
      this.totalShardsCount = requested;
    }
  }

  public async resolveShardCount(): Promise<number> {
    const requested = this.baseOptions.shards;
    if (typeof requested === 'number' && Number.isInteger(requested) && requested > 0) {
      this.totalShardsCount = requested;
      return requested;
    }

    const probe = this.agentFactory({ ...this.baseOptions, shard: 0, totalShards: 1 });
    probe.rest.setToken(this.token);
    const res = await probe.rest.request<{ shards?: number }>('GET', '/gateway/bot');
    const recommended = Number(res?.shards ?? 1);
    this.totalShardsCount = Number.isInteger(recommended) && recommended > 0 ? recommended : 1;
    return this.totalShardsCount;
  }

  public async spawn(explicitTotalShards?: 'auto' | number): Promise<Map<number, Agent>> {
    if (explicitTotalShards === 'auto') {
      const probe = this.agentFactory({ ...this.baseOptions, shard: 0, totalShards: 1 });
      probe.rest.setToken(this.token);
      const res = await probe.rest.request<{ shards?: number }>('GET', '/gateway/bot');
      const recommended = Number(res?.shards ?? 1);
      this.totalShardsCount = Number.isInteger(recommended) && recommended > 0 ? recommended : 1;
    } else if (
      typeof explicitTotalShards === 'number' &&
      Number.isInteger(explicitTotalShards) &&
      explicitTotalShards > 0
    ) {
      this.totalShardsCount = explicitTotalShards;
    }

    const total = this.totalShardsCount;
    const logins: Promise<string>[] = [];

    for (let i = 0; i < total; i += 1) {
      const shardAgent = this.agentFactory({
        ...this.baseOptions,
        shards: undefined,
        shard: i,
        totalShards: total,
      });
      this.shards.set(i, shardAgent);

      for (const evt of FORWARDED_EVENTS) {
        shardAgent.on(evt, (...args: any[]) => {
          this.emit(evt, ...args);
          if (this.targetSink && evt !== 'ready') {
            this.targetSink.emit(evt, ...args);
          }
        });
      }

      this.emit('shardCreate', shardAgent, i);
      logins.push(shardAgent.login(this.token));
    }

    await Promise.all(logins);

    if (this.targetSink) {
      const mergedSpaces: Array<{ id: string; permissions: string; installedBy: string; locale?: string }> = [];
      let primaryBot: any = null;
      let primaryLocale = 'en-US';
      for (const shardAgent of this.shards.values()) {
        if (!primaryBot && shardAgent.user) {
          primaryBot = shardAgent.user;
        }
        if (Array.isArray(shardAgent.spaces)) {
          mergedSpaces.push(...shardAgent.spaces);
        }
      }
      const sinkAny = this.targetSink as any;
      sinkAny.user = primaryBot;
      sinkAny.bot = primaryBot;
      sinkAny.spaces = mergedSpaces;
      this.targetSink.emit(
        'ready',
        {
          v: 1,
          session_id: `sharded_${total}`,
          shard: [0, total],
          locale: primaryLocale,
          bot: primaryBot,
          spaces: mergedSpaces,
          guilds: mergedSpaces,
        },
        this.targetSink
      );
    }

    return this.shards;
  }

  public destroy(): void {
    for (const shardAgent of this.shards.values()) {
      shardAgent.destroy();
    }
    this.shards.clear();
  }
}
