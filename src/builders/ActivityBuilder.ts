export type ActivitySourceType = 'html' | 'zip' | 'external';
export type ActivityMode = 'modal' | 'inline';

export interface ActivityDefinition {
  slug: string;
  name: string;
  description?: string;
  iconUrl?: string | null;
  sourceType: ActivitySourceType;
  html?: string;
  zipBase64?: string;
  externalUrl?: string;
  mode?: ActivityMode;
  minPlayers?: number;
  maxPlayers?: number;
  enabled?: boolean;
}

export interface ActivityRecord {
  id: string;
  botId: string;
  slug: string;
  name: string;
  description: string;
  iconUrl: string | null;
  sourceType: ActivitySourceType;
  externalUrl: string | null;
  externalDomain: string | null;
  mode: ActivityMode;
  minPlayers: number;
  maxPlayers: number;
  enabled: boolean;
  version: number;
  fileCount: number;
  totalBytes: number;
  playUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityPlayer {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  joinedAt: string;
}

export interface ActivityLaunchEvent {
  instanceId: string;
  slug: string;
  activityId: string;
  conversationId: string;
  spaceId: string | null;
  user: ActivityPlayer;
  players: ActivityPlayer[];
  timestamp: string;
}

export interface ActivityActionEvent {
  instanceId: string;
  slug: string;
  conversationId: string;
  spaceId: string | null;
  action: string;
  payload: unknown;
  user: ActivityPlayer;
  timestamp: string;
}

export interface ActivityScoreEvent {
  instanceId: string;
  slug: string;
  conversationId: string;
  spaceId: string | null;
  user: ActivityPlayer;
  score: number;
  meta: Record<string, unknown> | null;
  timestamp: string;
}

export interface ActivityLeaveEvent {
  instanceId: string;
  slug: string;
  conversationId: string;
  spaceId: string | null;
  userId: string;
  timestamp: string;
}

/**
 * Fluent builder for registering a runnable Nebron Bot Game / Activity.
 * Supports inline HTML (<= 512 KB), base64 ZIP bundle (<= 10 MB), or external HTTPS URL.
 */
export class ActivityBuilder {
  private readonly data: Partial<ActivityDefinition> = {
    mode: 'modal',
    minPlayers: 1,
    maxPlayers: 8,
    enabled: true,
  };

  setSlug(slug: string): this {
    this.data.slug = slug.trim().toLowerCase();
    return this;
  }

  setName(name: string): this {
    this.data.name = name.trim();
    return this;
  }

  setDescription(description: string): this {
    this.data.description = description.trim();
    return this;
  }

  setIconUrl(iconUrl: string | null): this {
    this.data.iconUrl = iconUrl;
    return this;
  }

  setHtml(html: string): this {
    this.data.sourceType = 'html';
    this.data.html = html;
    this.data.zipBase64 = undefined;
    this.data.externalUrl = undefined;
    return this;
  }

  setZip(zip: Buffer | Uint8Array | string): this {
    this.data.sourceType = 'zip';
    this.data.zipBase64 =
      typeof zip === 'string' ? zip : Buffer.from(zip).toString('base64');
    this.data.html = undefined;
    this.data.externalUrl = undefined;
    return this;
  }

  setExternalUrl(url: string): this {
    this.data.sourceType = 'external';
    this.data.externalUrl = url.trim();
    this.data.html = undefined;
    this.data.zipBase64 = undefined;
    return this;
  }

  setMode(mode: ActivityMode): this {
    this.data.mode = mode;
    return this;
  }

  setPlayers(minPlayers: number, maxPlayers: number): this {
    this.data.minPlayers = Math.max(1, Math.floor(minPlayers));
    this.data.maxPlayers = Math.max(this.data.minPlayers, Math.floor(maxPlayers));
    return this;
  }

  setEnabled(enabled: boolean): this {
    this.data.enabled = enabled;
    return this;
  }

  toJSON(): ActivityDefinition {
    if (!this.data.slug) throw new Error('ActivityBuilder requires a slug');
    if (!this.data.name) throw new Error('ActivityBuilder requires a name');
    if (!this.data.sourceType) {
      throw new Error('ActivityBuilder requires setHtml(), setZip(), or setExternalUrl()');
    }
    return {
      slug: this.data.slug,
      name: this.data.name,
      description: this.data.description ?? '',
      iconUrl: this.data.iconUrl ?? null,
      sourceType: this.data.sourceType,
      ...(this.data.html !== undefined ? { html: this.data.html } : {}),
      ...(this.data.zipBase64 !== undefined ? { zipBase64: this.data.zipBase64 } : {}),
      ...(this.data.externalUrl !== undefined ? { externalUrl: this.data.externalUrl } : {}),
      mode: this.data.mode ?? 'modal',
      minPlayers: this.data.minPlayers ?? 1,
      maxPlayers: this.data.maxPlayers ?? 8,
      enabled: this.data.enabled ?? true,
    };
  }
}
