import type { Agent } from '../client/Agent.js';

export interface MemberOptions {
  userId: string;
  spaceId: string;
}

export class Member {
  public readonly userId: string;
  public readonly spaceId: string;

  constructor(
    public readonly agent: Agent,
    options: MemberOptions
  ) {
    this.userId = options.userId;
    this.spaceId = options.spaceId;
  }

  public async ban(reason?: string): Promise<Record<string, unknown>> {
    return this.agent.spacesApi.banMember(this.spaceId, this.userId, reason);
  }

  public async unban(): Promise<{ ok: boolean }> {
    return this.agent.spacesApi.unbanMember(this.spaceId, this.userId);
  }

  public async kick(reason?: string): Promise<{ ok: boolean }> {
    return this.agent.spacesApi.kickMember(this.spaceId, this.userId, reason);
  }

  public async timeout(durationMs: number | null, reason?: string): Promise<{ member: Record<string, unknown> }> {
    const communication_disabled_until =
      durationMs === null ? null : new Date(Date.now() + durationMs).toISOString();
    return this.agent.spacesApi.timeoutMember(this.spaceId, this.userId, communication_disabled_until, reason);
  }

  public async addRole(roleId: string): Promise<{ member: Record<string, unknown> }> {
    return this.agent.spacesApi.addMemberRole(this.spaceId, this.userId, roleId);
  }

  public async removeRole(roleId: string): Promise<{ member: Record<string, unknown> }> {
    return this.agent.spacesApi.removeMemberRole(this.spaceId, this.userId, roleId);
  }
}
