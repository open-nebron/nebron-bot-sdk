import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { WebSocketServer } from 'ws';
import { Agent, Scopes } from '../src/index.js';

describe('STAGE ENT-BOT-1: SDK ShardManager and i18n (agent.t)', () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  it('spawns shards via /gateway/bot when shards="auto" and distributes READY + events', async () => {
    const connectedUrls: string[] = [];

    const server = http.createServer((req, res) => {
      if (req.url === '/gateway/bot') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ url: '/gateway', shards: 2, activeSpaces: 2 }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      connectedUrls.push(req.url || '');
      wss.handleUpgrade(req, socket, head, (ws) => {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        const shard = Number(parsed.searchParams.get('shard') ?? '0');
        const total = Number(parsed.searchParams.get('total_shards') ?? '1');

        ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 30000 } }));
        ws.send(
          JSON.stringify({
            op: 0,
            t: 'READY',
            s: 1,
            d: {
              v: 1,
              session_id: `sess_${shard}`,
              shard: [shard, total],
              locale: 'fr-FR',
              bot: { id: 'bot_1', name: 'ShardBot', avatarUrl: null, ownerId: 'u1', flags: 1, isVerified: false, isBot: true },
              spaces: [{ id: `space_${shard}`, permissions: '22273', installedBy: 'u1', locale: 'fr-FR' }],
            },
          })
        );
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    cleanups.push(async () => {
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const agent = new Agent({
      scopes: [Scopes.Messages, Scopes.Spaces],
      baseUrl,
      shards: 'auto',
    });
    cleanups.push(() => agent.destroy());

    let readyFired = false;
    agent.on('ready', () => {
      readyFired = true;
    });

    await agent.login('nb_bot_test_token');

    expect(readyFired).toBe(true);
    expect(agent.shardManager?.shards.size).toBe(2);
    expect(connectedUrls.sort()).toEqual([
      '/gateway?shard=0&total_shards=2',
      '/gateway?shard=1&total_shards=2',
    ]);
    expect(agent.spaces.map((s) => s.id).sort()).toEqual(['space_0', 'space_1']);
  });

  it('loads JSON locale files and resolves translations with fallback + vars via agent.t()', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nebron-locales-'));
    cleanups.push(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

    fs.writeFileSync(
      path.join(tmpDir, 'en-US.json'),
      JSON.stringify({ welcome: 'Hello {{name}}', only_en: 'Fallback English' })
    );
    fs.writeFileSync(
      path.join(tmpDir, 'fr-FR.json'),
      JSON.stringify({ welcome: 'Bonjour {{name}}' })
    );

    const agent = new Agent({ localesDir: tmpDir });
    expect(agent.t('welcome', { locale: 'fr-FR', fallback: 'en-US', vars: { name: 'Rishabh' } })).toBe(
      'Bonjour Rishabh'
    );
    expect(agent.t('only_en', { locale: 'fr-FR', fallback: 'en-US' })).toBe('Fallback English');
    expect(agent.t('missing.key', { locale: 'de-DE', fallback: 'en-US' })).toBe('missing.key');
  });
});
