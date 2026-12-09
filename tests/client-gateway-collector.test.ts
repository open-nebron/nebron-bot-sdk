import http from 'node:http';
import { describe, it, expect, afterEach } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  Agent,
  CardBuilder,
  ClickableBuilder,
  FormBuilder,
  GatewayOpcode,
  Message,
  NebronApp,
  PanelBuilder,
  Scopes,
} from '../src/index.js';

interface TestServer {
  baseUrl: string;
  wss: WebSocketServer;
  server: http.Server;
  requests: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: any }>;
  receivedFrames: any[];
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

      if (req.url?.includes('/reactions/')) {
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.url?.includes('/threads')) {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            thread: {
              threadConversationId: 'thread_conv_99',
              title: parsedBody?.name ?? 'New Thread',
              autoArchiveMinutes: parsedBody?.autoArchive ?? 1440,
            },
          })
        );
        return;
      }

      if (req.url?.includes('/voice/join')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            token: 'lk_jwt_bot_token',
            livekitUrl: 'ws://localhost:7880',
            roomName: 'space-voice-ch_1',
            channelId: 'voice_ch_1',
            sampleRate: 48000,
            channels: 2,
          })
        );
        return;
      }

      if (req.method === 'GET' && req.url?.startsWith('/users/')) {
        const uid = decodeURIComponent(req.url.slice('/users/'.length));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            user: {
              id: uid,
              userId: uid,
              username: `handle_${uid}`,
              name: `User ${uid}`,
              isBot: false,
            },
          })
        );
        return;
      }

      if (req.url?.includes('/messages')) {
        res.writeHead(201, {
          'Content-Type': 'application/json',
          'X-RateLimit-Limit': '50',
          'X-RateLimit-Remaining': '49',
        });
        res.end(
          JSON.stringify({
            conversationId: req.url.includes('/users/') ? 'dm_user_99' : 'conv_test_1',
            data: {
              id: 'msg_bot_reply_99',
              conversationId: req.url.includes('/users/') ? 'dm_user_99' : 'conv_test_1',
              senderId: 'bot_123',
              body: parsedBody?.content ?? '',
              replyToId: parsedBody?.message_reference?.message_id ?? null,
              message_reference: parsedBody?.message_reference ?? null,
              cards: parsedBody?.cards,
              panels: parsedBody?.panels,
            },
          })
        );
        return;
      }

      if (req.url?.includes('/callback')) {
        const isForm = parsedBody?.type === 'form' || parsedBody?.type === 'modal';
        res.writeHead(isForm ? 202 : 201, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            data: isForm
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

  const receivedFrames: any[] = [];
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
            name: 'SdkTestAgent',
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
      receivedFrames.push(parsed);
      if (parsed.op === GatewayOpcode.HEARTBEAT) {
        ws.send(JSON.stringify({ op: GatewayOpcode.HEARTBEAT_ACK }));
      } else if (parsed.op === GatewayOpcode.VOICE_STATE_UPDATE) {
        const ch = parsed.d?.channel_id ?? null;
        ws.send(
          JSON.stringify({
            op: GatewayOpcode.VOICE_SERVER_UPDATE,
            d: ch
              ? {
                  channel_id: ch,
                  room_name: `space-voice-${ch}`,
                  livekit_url: 'ws://localhost:7880',
                  token: 'lk_jwt_bot_token',
                  can_speak: true,
                  self_mute: Boolean(parsed.d?.self_mute),
                  self_deaf: Boolean(parsed.d?.self_deaf),
                  sampleRate: 48000,
                  channels: 2,
                }
              : {
                  channel_id: null,
                  connected: false,
                },
          })
        );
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
    receivedFrames,
    getSocket: () => activeSocket,
    close: async () => {
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe('nebron-bot-sdk Agent, Gateway Events, Collectors & Actions', () => {
  let mockServer: TestServer | null = null;
  let agent: Agent | null = null;

  afterEach(async () => {
    if (agent) {
      agent.destroy();
      agent = null;
    }
    if (mockServer) {
      await mockServer.close();
      mockServer = null;
    }
  });

  it('logs in via Agent, receives READY, handles onMessage with cards/panels, and resolves awaitAction', async () => {
    mockServer = await createMockGatewayServer();
    expect(NebronApp).toBe(Agent);

    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Messages, Scopes.MessageContent],
      baseUrl: mockServer.baseUrl,
    });

    await agent.login('nb_bot_secret_token');
    expect(agent.user?.id).toBe('bot_123');
    expect(agent.user?.isBot).toBe(true);
    expect(agent.spaces).toHaveLength(1);

    const collectorResultPromise = new Promise<string>((resolve) => {
      agent!.onMessage(async (msg) => {
        if (msg.content !== '!ping') return;
        const card = new CardBuilder().setTitle('Pong!').setColor('#00ff00');
        const clickable = new ClickableBuilder().setId('go_btn').setLabel('Click Me');
        const panel = new PanelBuilder().addClickable(clickable);

        const sent = await msg.reply({
          content: 'Click the button',
          cards: [card],
          panels: [panel],
        });

        const clicked = await sent.awaitAction({
          filter: (a) => a.customId === 'go_btn' && a.userId === 'user_42',
          time: 3000,
        });
        await clicked.reply({ content: 'Confirmed!', ephemeral: true });
        resolve(clicked.customId || '');
      });
    });

    const sock = mockServer.getSocket()!;
    expect(sock).toBeTruthy();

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
          content: '!ping',
          encrypted: false,
        },
      })
    );

    await new Promise((r) => setTimeout(r, 40));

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
          type: 'clickable',
          data: { id: 'go_btn' },
        },
      })
    );

    const matchedId = await collectorResultPromise;
    expect(matchedId).toBe('go_btn');

    const postMsg = mockServer.requests.find((r) => r.url === '/channels/conv_test_1/messages');
    expect(postMsg).toBeTruthy();
    expect(postMsg!.body.cards[0].title).toBe('Pong!');
    expect(postMsg!.body.panels[0].type).toBe('panel');
    expect(postMsg!.body.panels[0].components[0]).toEqual({
      type: 'clickable',
      id: 'go_btn',
      label: 'Click Me',
      style: 'Primary',
    });

    const callbackReq = mockServer.requests.find((r) => r.url.includes('/interactions/int_900/'));
    expect(callbackReq).toBeTruthy();
    expect(callbackReq!.body.data.ephemeral).toBe(true);
    expect(callbackReq!.body.data.content).toBe('Confirmed!');
  });

  it('supports triggers with action.showForm(...), onMemberJoin, and rejects timed out collectors', async () => {
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Actions, Scopes.Members],
      baseUrl: mockServer.baseUrl,
    });

    await agent.login('nb_bot_secret_token');

    await agent.triggers.register({
      name: 'form',
      description: 'Open quick survey form',
    });
    const regReq = mockServer.requests.find((r) => r.url === '/gateway/commands');
    expect(regReq).toBeTruthy();
    expect(regReq!.body.name).toBe('form');

    let joinedUserId = '';
    agent.onMemberJoin((payload) => {
      joinedUserId = payload.userId;
    });

    agent.onAction(async (action) => {
      if (action.isTrigger() && action.triggerName === 'form') {
        const form = new FormBuilder()
          .setId('survey_form')
          .setTitle('Quick Survey')
          .addInput({ id: 'answer', label: 'Your Answer', style: 'Short', required: true });
        await action.showForm(form);
      }
    });

    const sock = mockServer.getSocket()!;
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'GUILD_MEMBER_ADD',
        s: 2,
        d: { guildId: 'space_1', spaceId: 'space_1', userId: 'user_new_1' },
      })
    );
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'INTERACTION_CREATE',
        s: 3,
        d: {
          interactionId: 'int_cmd_1',
          token: 'nb_int_cmd_1',
          botId: 'bot_123',
          channelId: 'conv_test_1',
          userId: 'user_42',
          type: 'trigger',
          data: { triggerName: 'form' },
        },
      })
    );

    await new Promise((r) => setTimeout(r, 40));
    expect(joinedUserId).toBe('user_new_1');

    const formCallback = mockServer.requests.find((r) =>
      r.url.includes('/interactions/int_cmd_1/')
    );
    expect(formCallback).toBeTruthy();
    expect(formCallback!.body.type).toBe('form');
    expect(formCallback!.body.data.title).toBe('Quick Survey');
    expect(formCallback!.body.data.fields[0].id).toBe('answer');

    const dummyMsg = await agent.channels.send('conv_test_1', 'Waiting...');
    await expect(dummyMsg.awaitAction({ time: 50 })).rejects.toThrow(/within 50ms/);
  });

  it('supports named context menu actions, reactions, threads, op 3 presence, and PCM 48kHz voice streams', async () => {
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Messages, Scopes.Actions, 'voice.connect'],
      baseUrl: mockServer.baseUrl,
    });

    await agent.login('nb_bot_secret_token');

    agent.setPresence({ status: 'online', activity: 'Watching the feed' });
    await new Promise((r) => setTimeout(r, 30));
    const presenceFrame = mockServer.receivedFrames.find(
      (f) => f.op === GatewayOpcode.PRESENCE_UPDATE
    );
    expect(presenceFrame).toEqual({
      op: GatewayOpcode.PRESENCE_UPDATE,
      d: { status: 'online', activity: 'Watching the feed' },
    });

    const ctxHandled = new Promise<string | null>((resolve) => {
      agent!.onAction('quote_message', async (action) => {
        expect(action.isContextMenu()).toBe(true);
        expect(action.targetMessageId).toBe('target_msg_55');
        await action.reply({ content: 'Quoted!', ephemeral: true });
        resolve(action.targetMessageId);
      });
    });

    const sock = mockServer.getSocket()!;
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'ACTION_TRIGGERED',
        s: 2,
        d: {
          interactionId: 'int_ctx_1',
          token: 'nb_int_ctx_1',
          botId: 'bot_123',
          channelId: 'conv_test_1',
          messageId: 'target_msg_55',
          userId: 'user_42',
          type: 'context_message',
          data: {
            triggerName: 'quote_message',
            targetMessageId: 'target_msg_55',
          },
        },
      })
    );
    expect(await ctxHandled).toBe('target_msg_55');

    const sentMsg = await agent.channels.send('conv_test_1', 'React and thread here');
    await sentMsg.react('+1');
    const reactReq = mockServer.requests.find((r) => r.url.includes('/reactions/'));
    expect(reactReq?.method).toBe('PUT');
    expect(reactReq?.url).toBe('/channels/conv_test_1/messages/msg_bot_reply_99/reactions/%2B1');

    const thread = await sentMsg.startThread({ name: 'New Thread', autoArchive: 1440 });
    expect(thread.title).toBe('New Thread');
    const threadReq = mockServer.requests.find((r) => r.url.includes('/threads'));
    expect(threadReq?.body).toEqual({ name: 'New Thread', autoArchive: 1440 });

    const voiceStream = await agent.voice.join('voice_ch_1');
    expect(voiceStream.sampleRate).toBe(48000);
    expect(voiceStream.channels).toBe(2);
    expect(voiceStream.token).toBe('lk_jwt_bot_token');
    const pcmChunk = Buffer.alloc(3840, 1);
    voiceStream.writePCM(pcmChunk);
    expect(voiceStream.bytesSent).toBe(3840);
    await voiceStream.leave();
    expect(voiceStream.connected).toBe(false);
  });

  it('emits full Stage ACT-1 lifecycle events via agent.on(...)', async () => {
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [
        Scopes.Spaces,
        Scopes.Members,
        Scopes.Messages,
        Scopes.Reactions,
        Scopes.VoiceStates,
      ],
      baseUrl: mockServer.baseUrl,
    });

    const seen: Record<string, any> = {};
    agent.on('memberJoin', (m) => {
      seen.memberJoin = m;
    });
    agent.on('memberLeave', (m) => {
      seen.memberLeave = m;
    });
    agent.on('memberUpdate', (m) => {
      seen.memberUpdate = m;
    });
    agent.on('memberBan', (b) => {
      seen.memberBan = b;
    });
    agent.on('memberTimeout', (t) => {
      seen.memberTimeout = t;
    });
    agent.on('messageUpdate', (m) => {
      seen.messageUpdate = m.content;
    });
    agent.on('messageDelete', (m) => {
      seen.messageDelete = m;
    });
    agent.on('reactionAdd', (reaction, user) => {
      seen.reactionAdd = { reaction, user };
    });
    agent.on('reactionRemove', (reaction, user) => {
      seen.reactionRemove = { reaction, user };
    });
    agent.on('voiceStateUpdate', (oldState, newState) => {
      seen.voiceStateUpdate = { oldState, newState };
    });
    agent.on('channelCreate', (ch) => {
      seen.channelCreate = ch;
    });
    agent.on('channelDelete', (ch) => {
      seen.channelDelete = ch;
    });

    await agent.login('nb_bot_secret_token');
    const sock = mockServer.getSocket()!;

    const frames = [
      { t: 'GUILD_MEMBER_ADD', d: { spaceId: 'sp_1', guildId: 'sp_1', userId: 'u_1' } },
      { t: 'GUILD_MEMBER_REMOVE', d: { spaceId: 'sp_1', guildId: 'sp_1', userId: 'u_2' } },
      {
        t: 'GUILD_MEMBER_UPDATE',
        d: { spaceId: 'sp_1', guildId: 'sp_1', userId: 'u_1', nickname: 'Captain' },
      },
      {
        t: 'GUILD_MEMBER_BAN',
        d: { spaceId: 'sp_1', guildId: 'sp_1', userId: 'u_3', reason: 'Spam' },
      },
      {
        t: 'GUILD_MEMBER_TIMEOUT',
        d: {
          spaceId: 'sp_1',
          guildId: 'sp_1',
          userId: 'u_4',
          timeoutUntil: '2026-12-10T00:00:00.000Z',
        },
      },
      {
        t: 'MESSAGE_UPDATE',
        d: { id: 'm_1', channelId: 'ch_1', content: 'Edited text' },
      },
      { t: 'MESSAGE_DELETE', d: { id: 'm_1', messageId: 'm_1', channelId: 'ch_1', spaceId: 'sp_1' } },
      {
        t: 'MESSAGE_REACTION_ADD',
        d: {
          id: 'm_2',
          messageId: 'm_2',
          channelId: 'ch_1',
          conversationId: 'ch_1',
          spaceId: 'sp_1',
          guildId: 'sp_1',
          userId: 'u_1',
          emoji: '+1',
        },
      },
      {
        t: 'MESSAGE_REACTION_REMOVE',
        d: {
          id: 'm_2',
          messageId: 'm_2',
          channelId: 'ch_1',
          conversationId: 'ch_1',
          spaceId: 'sp_1',
          guildId: 'sp_1',
          userId: 'u_1',
          emoji: '+1',
        },
      },
      {
        t: 'VOICE_STATE_UPDATE',
        d: {
          oldState: null,
          newState: {
            spaceId: 'sp_1',
            guildId: 'sp_1',
            channelId: 'vc_1',
            userId: 'u_1',
            muted: false,
            deafened: false,
          },
        },
      },
      { t: 'CHANNEL_CREATE', d: { id: 'ch_new', channelId: 'ch_new', spaceId: 'sp_1', guildId: 'sp_1', name: 'general-2', kind: 'text' } },
      { t: 'CHANNEL_DELETE', d: { id: 'ch_new', channelId: 'ch_new', spaceId: 'sp_1', guildId: 'sp_1' } },
    ];

    frames.forEach((f, idx) => {
      sock.send(JSON.stringify({ op: GatewayOpcode.DISPATCH, s: idx + 2, t: f.t, d: f.d }));
    });

    await new Promise((r) => setTimeout(r, 60));

    expect(seen.memberJoin.userId).toBe('u_1');
    expect(seen.memberLeave.userId).toBe('u_2');
    expect(seen.memberUpdate.nickname).toBe('Captain');
    expect(seen.memberBan.reason).toBe('Spam');
    expect(seen.memberTimeout.timeoutUntil).toBe('2026-12-10T00:00:00.000Z');
    expect(seen.messageUpdate).toBe('Edited text');
    expect(seen.messageDelete.messageId).toBe('m_1');
    expect(seen.reactionAdd.reaction.emoji).toBe('+1');
    expect(seen.reactionAdd.user.userId).toBe('u_1');
    expect(seen.reactionRemove.reaction.emoji).toBe('+1');
    expect(seen.voiceStateUpdate.oldState).toBeNull();
    expect(seen.voiceStateUpdate.newState.channelId).toBe('vc_1');
    expect(seen.channelCreate.name).toBe('general-2');
    expect(seen.channelDelete.channelId).toBe('ch_new');
  });

  it('supports Member moderation actions from msg.member (ban, unban, kick, timeout, addRole, removeRole)', async () => {
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Messages, Scopes.MessageContent],
      baseUrl: mockServer.baseUrl,
    });
    await agent.login('nb_bot_secret_token');

    const msg = new Message(agent, {
      id: 'msg_mod_1',
      channelId: 'ch_1',
      spaceId: 'space_1',
      authorId: 'user_99',
      content: 'bad message',
    });

    expect(msg.member).not.toBeNull();
    await msg.member!.ban('Spamming');
    await msg.member!.unban();
    await msg.member!.kick('Breaking rules');
    await msg.member!.timeout(60 * 60 * 1000, 'Muted for 1 hour');
    await msg.member!.timeout(null);
    await msg.member!.addRole('role-id');
    await msg.member!.removeRole('role-id');

    const reqs = mockServer.requests;
    expect(reqs.find((r) => r.method === 'PUT' && r.url === '/spaces/space_1/bans/user_99')?.body).toEqual({
      reason: 'Spamming',
    });
    expect(reqs.find((r) => r.method === 'DELETE' && r.url === '/spaces/space_1/bans/user_99')).toBeTruthy();
    expect(reqs.find((r) => r.method === 'DELETE' && r.url === '/spaces/space_1/members/user_99')?.body).toEqual({
      reason: 'Breaking rules',
    });
    const timeouts = reqs.filter((r) => r.method === 'PATCH' && r.url === '/spaces/space_1/members/user_99');
    expect(timeouts).toHaveLength(2);
    expect(typeof (timeouts[0]!.body as { communication_disabled_until: unknown }).communication_disabled_until).toBe(
      'string'
    );
    expect((timeouts[0]!.body as { reason?: string }).reason).toBe('Muted for 1 hour');
    expect((timeouts[1]!.body as { communication_disabled_until: unknown }).communication_disabled_until).toBeNull();
    expect(
      reqs.find((r) => r.method === 'PUT' && r.url === '/spaces/space_1/members/user_99/roles/role-id')
    ).toBeTruthy();
    expect(
      reqs.find((r) => r.method === 'DELETE' && r.url === '/spaces/space_1/members/user_99/roles/role-id')
    ).toBeTruthy();
  });

  it('supports inline message_reference replies, agent.users.fetch/send DMs, and unreact', async () => {
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Messages, Scopes.MessageContent, Scopes.DirectMessages],
      baseUrl: mockServer.baseUrl,
    });
    await agent.login('nb_bot_secret_token');

    const replyDone = new Promise<Message>((resolve) => {
      agent!.on('message', async (msg) => {
        if (msg.content === 'hello') {
          await msg.react('+1');
          await msg.unreact('+1');
          const replied = await msg.reply('Hi there!');
          resolve(replied);
        }
      });
    });

    const sock = mockServer.getSocket()!;
    sock.send(
      JSON.stringify({
        op: GatewayOpcode.DISPATCH,
        t: 'MESSAGE_CREATE',
        s: 2,
        d: {
          id: 'incoming_msg_77',
          channelId: 'ch_1',
          spaceId: 'space_1',
          authorId: 'user_99',
          content: 'hello',
        },
      })
    );

    const replied = await replyDone;
    expect(replied.replyToId).toBe('incoming_msg_77');
    expect(replied.messageReference).toEqual({ message_id: 'incoming_msg_77' });

    const fetchedUser = await agent.users.fetch('user_99');
    expect(fetchedUser.id).toBe('user_99');
    expect(fetchedUser.username).toBe('handle_user_99');

    const dmMsg = await fetchedUser.send('Here is your private verification code: 1234');
    expect(dmMsg.conversationId).toBe('dm_user_99');

    const reqs = mockServer.requests;
    expect(
      reqs.find((r) => r.method === 'POST' && r.url === '/channels/ch_1/messages')?.body
    ).toEqual({
      content: 'Hi there!',
      message_reference: { message_id: 'incoming_msg_77' },
    });
    expect(
      reqs.find((r) => r.method === 'PUT' && r.url === '/channels/ch_1/messages/incoming_msg_77/reactions/%2B1')
    ).toBeTruthy();
    expect(
      reqs.find((r) => r.method === 'DELETE' && r.url === '/channels/ch_1/messages/incoming_msg_77/reactions/%2B1')
    ).toBeTruthy();
    expect(reqs.find((r) => r.method === 'GET' && r.url === '/users/user_99')).toBeTruthy();
    expect(
      reqs.find((r) => r.method === 'POST' && r.url === '/users/user_99/messages')?.body
    ).toEqual({
      content: 'Here is your private verification code: 1234',
    });
  });

  it('joins VC via Opcode 4/5, updates state via Opcode 6, speaks TTS, plays Readable streams, and emits audio', async () => {
    const { Readable } = await import('node:stream');
    mockServer = await createMockGatewayServer();
    agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.VoiceConnect, Scopes.VoiceStates],
      baseUrl: mockServer.baseUrl,
    });
    await agent.login('nb_bot_secret_token');

    const connection = await agent.voice.join('vc_stage4_1');
    expect(connection.roomName).toBe('space-voice-vc_stage4_1');
    expect(connection.token).toBe('lk_jwt_bot_token');
    expect(connection.canSpeak).toBe(true);

    const op4Join = mockServer.receivedFrames.find(
      (f) => f.op === GatewayOpcode.VOICE_STATE_UPDATE && f.d?.channel_id === 'vc_stage4_1'
    );
    expect(op4Join).toBeTruthy();

    const speakRes = await connection.speak('Hello, I am a Nebron bot.');
    expect(speakRes.framesSent).toBeGreaterThan(0);
    expect(speakRes.bytesSent).toBe(speakRes.framesSent * connection.frameSizeBytes);

    const fakeMp3Stream = Readable.from([Buffer.alloc(2000, 7), Buffer.alloc(3000, 9)]);
    const playRes = await connection.play(fakeMp3Stream);
    expect(playRes.bytesPlayed).toBe(5000);
    expect(playRes.framesSent).toBe(2);

    connection.setState({ selfMute: true, selfDeaf: false });
    await new Promise((r) => setTimeout(r, 30));
    const op6Frame = mockServer.receivedFrames.find((f) => f.op === GatewayOpcode.VOICE_STATE_MODIFY);
    expect(op6Frame).toEqual({
      op: GatewayOpcode.VOICE_STATE_MODIFY,
      d: { self_mute: true, self_deaf: false },
    });

    const receivedPcm: Buffer[] = [];
    connection.on('audio', (pcm: Buffer) => {
      receivedPcm.push(pcm);
    });
    connection.pushIncomingPCM(Buffer.from([1, 2, 3, 4]));
    expect(receivedPcm).toHaveLength(1);

    // When deafened, incoming audio is suppressed
    connection.setDeafen(true);
    connection.pushIncomingPCM(Buffer.from([5, 6, 7, 8]));
    expect(receivedPcm).toHaveLength(1);

    await connection.leave();
    expect(connection.connected).toBe(false);
  });
});
