import type { Agent } from '../client/Agent.js';
import type { Message, MessageReplyInput } from './Message.js';

export interface RawUserProfile {
  id?: string;
  userId?: string;
  username?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  verified?: boolean;
  isBot?: boolean;
  messageRequestPolicy?: string;
}

export class User {
  public readonly id: string;
  public readonly userId: string;
  public readonly username: string | null;
  public readonly name: string | null;
  public readonly avatarUrl: string | null;
  public readonly verified: boolean;
  public readonly isBot: boolean;
  public readonly raw: RawUserProfile;

  constructor(
    public readonly agent: Agent,
    raw: RawUserProfile
  ) {
    this.id = raw.id ?? raw.userId ?? '';
    this.userId = raw.userId ?? this.id;
    this.username = raw.username ?? null;
    this.name = raw.name ?? null;
    this.avatarUrl = raw.avatarUrl ?? null;
    this.verified = Boolean(raw.verified);
    this.isBot = Boolean(raw.isBot);
    this.raw = raw;
  }

  public async send(input: MessageReplyInput): Promise<Message> {
    return this.agent.users.send(this.id, input);
  }
}
