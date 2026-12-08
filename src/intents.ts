export const GatewayOpcode = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
} as const;

export const GatewayIntentBits = {
  Guilds: 1 << 0,
  GuildMembers: 1 << 1,
  GuildMessages: 1 << 2,
  MessageContent: 1 << 3,
  DirectMessages: 1 << 4,
  GuildMessageReactions: 1 << 5,
  Interactions: 1 << 6,
} as const;

/**
 * Alias matching `new Client({ intents: [Intents.Guilds, Intents.GuildMessages] })`
 */
export const Intents = GatewayIntentBits;

export type IntentResolvable = number | number[];

export function resolveIntentsBitmask(intents: IntentResolvable = 0): number {
  if (Array.isArray(intents)) {
    return intents.reduce((acc, bit) => acc | (Number(bit) || 0), 0);
  }
  return Number(intents) || 0;
}
