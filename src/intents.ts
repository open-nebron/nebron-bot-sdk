export const GatewayOpcode = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  PRESENCE_UPDATE: 3,
  VOICE_STATE_UPDATE: 4,
  VOICE_SERVER_UPDATE: 5,
  VOICE_STATE_MODIFY: 6,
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
  VoiceConnect: 1 << 7,
  VoiceStates: 1 << 8,
} as const;

const STRING_SCOPE_MAP: Record<string, number> = {
  spaces: Scopes.Spaces,
  guilds: Scopes.Spaces,
  members: Scopes.Members,
  messages: Scopes.Messages,
  'message.content': Scopes.MessageContent,
  message_content: Scopes.MessageContent,
  direct_messages: Scopes.DirectMessages,
  'direct.messages': Scopes.DirectMessages,
  reactions: Scopes.Reactions,
  actions: Scopes.Actions,
  interactions: Scopes.Actions,
  'voice.connect': Scopes.VoiceConnect,
  voice_connect: Scopes.VoiceConnect,
  voice: Scopes.VoiceConnect,
  'voice.states': Scopes.VoiceStates,
  voice_states: Scopes.VoiceStates,
};

/** @deprecated Use `Scopes` instead */
export const GatewayIntentBits = {
  Guilds: Scopes.Spaces,
  GuildMembers: Scopes.Members,
  GuildMessages: Scopes.Messages,
  MessageContent: Scopes.MessageContent,
  DirectMessages: Scopes.DirectMessages,
  GuildMessageReactions: Scopes.Reactions,
  Interactions: Scopes.Actions,
  VoiceConnect: Scopes.VoiceConnect,
  GuildVoiceStates: Scopes.VoiceStates,
} as const;

/** @deprecated Use `Scopes` instead */
export const Intents = GatewayIntentBits;

export type ScopeName = keyof typeof STRING_SCOPE_MAP | 'voice.connect';
export type ScopeResolvable = number | string | Array<number | string>;
/** @deprecated Use `ScopeResolvable` instead */
export type IntentResolvable = ScopeResolvable;

function parseSingleScope(value: number | string): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const trimmed = value.trim().toLowerCase();
  if (trimmed in STRING_SCOPE_MAP) return STRING_SCOPE_MAP[trimmed];
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : 0;
}

export function resolveScopesBitmask(scopes: ScopeResolvable = 0): number {
  if (Array.isArray(scopes)) {
    return scopes.reduce<number>((acc, entry) => acc | parseSingleScope(entry), 0);
  }
  return parseSingleScope(scopes);
}

/** @deprecated Use `resolveScopesBitmask` instead */
export const resolveIntentsBitmask = resolveScopesBitmask;
