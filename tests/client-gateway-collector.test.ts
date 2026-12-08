import http from 'node:http';
import { describe, it, expect, afterEach } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  ActionRowBuilder,
  ButtonBuilder,
  Client,
  EmbedBuilder,
  GatewayOpcode,
  Intents,
  ModalBuilder,
} from '../src/index.js';

interface TestServer {
  baseUrl: string;
  wss: WebSocketServer;
  server: http.Server;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: any }>;
  getSocket: () => WebSocket | null;
  close: () => Promise<void>;
}

async function createMockGatewayServer(): Promise<TestServer> {
  const requests: TestServer['requests'] = [];
  let activeSocket: WebSocket | null = null;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let parsedBody: any = null;
      try {
        parsedBody = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        parsedBody = rawBody;
      }
      requests.push({
        method: req.method || 'GET',
        url: req.url || '/',
        headers: req.headers,
        body: parsedBody,
      });

      if (req.url?.includes('/messages')) {
        res.writeHead(201, {
          'Content-Type': 'application/json',
          'X-RateLimit-Limit': '50',
          'X-RateLimit-Remaining': '49',
        });
        res.end(
          JSON.stringify({
            data: {
              id: 'msg_bot_reply_99',
              conversationId: 'conv_test_1',
              senderId: 'bot_123',
              body: parsedBody?.content ?? '',
              embeds: parsedBody?.embeds,
              components: parsedBody?.components,
            },
          })
        );
        return;
      }

      if (req.url?.includes('/callback')) {
        const isModal = parsedBody?.type === 'modal';
        res.writeHead(isModal ? 202 : 201, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            data: isModal
              ? undefined
              : {
                  id: 'msg_eph_1',
                  conversationId: 'conv_test_1',
                  senderId: 'bot_123',
                  body: parsedBody?.data?.content ?? '',
                },
          })
        );
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });

  const wss = new WebSocketServer({ server, path: '/gateway' });
  wss.on('connection', (ws, req) => {
    activeSocket = ws;
    expect(req.headers.authorization).toBe('Bot nb_bot_secret_token');

    ws.send(JSON.stringify({ op: GatewayOpcode.HELLO, d: { heartbeat_interval: 500 } }));
    ws.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'READY',
        s: 1,
        d: {
          v: 1,
          session_id: 'sess_1',
          shard: [0, 1],
          bot: {
            id: 'bot_123',
            name: 'SdkTestBot',
            avatarUrl: null,
            ownerId: 'user_owner',
            flags: 13,
            isVerified: false,
            isBot: true,
          },
          spaces: [{ id: 'space_1', permissions: '256', installedBy: 'user_owner' }],
        },
      })
    );

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString());
      if (parsed.op === GatewayOpcode.HEARTBEAT) {
        ws.send(JSON.stringify({ op: GatewayOpcode.HEARTBEAT_ACK }));
      }
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    wss,
    server,
    requests,
    getSocket: () => activeSocket,
    close: async () => {
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe('nebron-bot-sdk Client, Gateway Events, Collectors & Interactions', () => {
  let mockServer: TestServer | null = null;
  let client: Client | null = null;

  afterEach(async () => {
    if (client) {
      await client.destroy();
      client = null;
    }
    if (mockServer) {
      await mockServer.close();
      mockServer = null;
    }
  });

  it('logs in, receives READY, responds to messageCreate, and resolves awaitMessageComponent on button click', async () => {
    mockServer = await createMockGatewayServer();
    client = new Client({
      intents: [Intents.Guilds, Intents.GuildMessages, Intents.MessageContent],
      baseUrl: mockServer.baseUrl,
    });

    await client.login('nb_bot_secret_token');
    expect(client.user?.id).toBe('bot_123');
    expect(client.user?.isBot).toBe(true);
    expect(client.spaces).toHaveLength(1);

    const collectorResultPromise = new Promise<string>((resolve) => {
      client!.on('messageCreate', async (msg) => {
        if (msg.content !== '!menu') return;
        const sent = await msg.reply({
          content: 'Click the button',
          embeds: [new EmbedBuilder().setTitle('Menu').setColor('#5865f2')],
          components: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId('go_btn').setLabel('Go').setStyle('Primary')
            ),
          ],
        });

        const clicked = await sent.awaitMessageComponent({
          filter: (i) => i.customId === 'go_btn' && i.userId === 'user_42',
          time: 3000,
        });
        await clicked.reply({ content: 'Confirmed!', ephemeral: true });
        resolve(clicked.customId || '');
      });
    });

    const sock = mockServer.getSocket()!;
    expect(sock).toBeTruthy();

    // Simulate incoming MESSAGE_CREATE
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'MESSAGE_CREATE',
        s: 2,
        d: {
          id: 'user_msg_1',
          channelId: 'conv_test_1',
          spaceId: 'space_1',
          authorId: 'user_42',
          content: '!menu',
          encrypted: false,
        },
      })
    );

    // Wait briefly for msg.reply to finish posting
    await new Promise((r) => setTimeout(r, 40));

    // Simulate incoming button INTERACTION_CREATE on the bot message
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'INTERACTION_CREATE',
        s: 3,
        d: {
          interactionId: 'int_900',
          token: 'nb_int_tok_900',
          botId: 'bot_123',
          spaceId: 'space_1',
          channelId: 'conv_test_1',
          messageId: 'msg_bot_reply_99',
          userId: 'user_42',
          type: 'button',
          data: { customId: 'go_btn' },
        },
      })
    );

    const matchedCustomId = await collectorResultPromise;
    expect(matchedCustomId).toBe('go_btn');

    const postMsg = mockServer.requests.find((r) => r.url === '/channels/conv_test_1/messages');
    expect(postMsg).toBeTruthy();
    expect(postMsg!.body.embeds[0].title).toBe('Menu');
    expect(postMsg!.body.components[0].components[0].customId).toBe('go_btn');

    const callbackReq = mockServer.requests.find((r) => r.url.includes('/interactions/int_900/'));
    expect(callbackReq).toBeTruthy();
    expect(callbackReq!.body.data.ephemeral).toBe(true);
    expect(callbackReq!.body.data.content).toBe('Confirmed!');
  });

  it('supports slash commands triggering interaction.showModal(...) and rejects timed out collectors', async () => {
    mockServer = await createMockGatewayServer();
    client = new Client({
      intents: [Intents.Guilds, Intents.Interactions],
      baseUrl: mockServer.baseUrl,
    });

    await client.login('nb_bot_secret_token');

    client.on('interactionCreate', async (interaction) => {
      if (interaction.isCommand() && interaction.commandName === 'form') {
        const modal = new ModalBuilder()
          .setCustomId('survey_modal')
          .setTitle('Quick Survey')
          .addTextInput({ customId: 'answer', label: 'Your Answer', style: 'Short', required: true });
        await interaction.showModal(modal);
      }
    });

    const sock = mockServer.getSocket()!;
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'INTERACTION_CREATE',
        s: 2,
        d: {
          interactionId: 'int_cmd_1',
          token: 'nb_int_cmd_1',
          botId: 'bot_123',
          channelId: 'conv_test_1',
          userId: 'user_42',
          type: 'command',
          data: { commandName: 'form' },
        },
      })
    );

    await new Promise((r) => setTimeout(r, 40));
    const modalCallback = mockServer.requests.find((r) =>
      r.url.includes('/interactions/int_cmd_1/')
    );
    expect(modalCallback).toBeTruthy();
    expect(modalCallback!.body.type).toBe('modal');
    expect(modalCallback!.body.data.title).toBe('Quick Survey');
    expect(modalCallback!.body.data.fields[0].customId).toBe('answer');

    // Collector timeout rejection
    const dummyMsg = await client.channels.send('conv_test_1', 'Waiting...');
    await expect(
      dummyMsg.awaitMessageComponent({ time: 50 })
    ).rejects.toThrow(/within 50ms/);
  });
});
