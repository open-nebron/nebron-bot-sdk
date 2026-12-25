export class NebronRestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message);
    this.name = 'NebronRestError';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  reset?: number;
}

export class RestClient {
  private readonly baseUrl: string;
  private token = '';
  public lastRateLimit: RateLimitInfo | null = null;

  constructor(baseUrl: string = 'https://bot.nebron.live') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  public setToken(token: string): void {
    this.token = token;
  }

  public async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: { requireBotAuth?: boolean } = {}
  ): Promise<T> {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const headers: Record<string, string> = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.requireBotAuth !== false && this.token) {
      headers.Authorization = `Bot ${this.token}`;
    }

    const res = await fetch(`${this.baseUrl}${cleanPath}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const limit = res.headers.get('x-ratelimit-limit');
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    if (limit || remaining || reset) {
      this.lastRateLimit = {
        limit: limit ? Number(limit) : undefined,
        remaining: remaining ? Number(remaining) : undefined,
        reset: reset ? Number(reset) : undefined,
      };
    }

    if (res.status === 204) {
      return undefined as T;
    }

    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }

    if (!res.ok) {
      const retryAfterHeader = res.headers.get('retry-after');
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
      const code = json?.error?.code || 'rest_error';
      const msg = json?.error?.message || json?.message || `HTTP ${res.status}`;
      throw new NebronRestError(res.status, code, msg, retryAfter);
    }

    return json as T;
  }
}
