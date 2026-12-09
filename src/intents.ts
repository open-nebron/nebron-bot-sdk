export const GatewayOpcode = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
} as const;

/**
 * Nebron Bot permission/event subscription scopes.
 */
export const Scopes = {
  Spaces: 1 << 0,
  Members: 1 << 1,
  Messages: 1 << 2,
  MessageContent: 1 << 3,
  DirectMessages: 1 << 4,
  Reactions: 1 << 5,
  Actions: 1 << 6,
} as const;

/** @deprecated Use `Scopes` instead */
export const GatewayIntentBits = {
  Guilds: Scopes.Spaces,
  GuildMembers: Scopes.Members,
  GuildMessages: Scopes.Messages,
  MessageContent: Scopes.MessageContent,
  DirectMessages: Scopes.DirectMessages,
  GuildMessageReactions: Scopes.Reactions,
  Interactions: Scopes.Actions,
} as const;

/** @deprecated Use `Scopes` instead */
export const Intents = GatewayIntentBits;

export type ScopeResolvable = number | number[];
/** @deprecated Use `ScopeResolvable` instead */
export type IntentResolvable = ScopeResolvable;

export function resolveScopesBitmask(scopes: ScopeResolvable = 0): number {
  if (Array.isArray(scopes)) {
    return scopes.reduce((acc, bit) => acc | (Number(bit) || 0), 0);
  }
  return Number(scopes) || 0;
}

/** @deprecated Use `resolveScopesBitmask` instead */
export const resolveIntentsBitmask = resolveScopesBitmask;
