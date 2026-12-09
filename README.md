# nebron-bot-sdk

Official TypeScript SDK for building bots, interactive apps, and real-time voice/media agents on the Nebron platform.

## Features

- **`Agent` (`NebronApp`) Client**: WebSocket Gateway client with automatic Opcode 1 / Opcode 11 heartbeat loop, sharding (`shard`, `totalShards`), and automatic reconnect.
- **Complete Event Lifecycle Coverage**: Listen with `agent.on(...)` or helper methods for `message`, `messageUpdate`, `messageDelete`, `memberJoin`, `memberLeave`, `memberUpdate`, `memberBan`, `memberTimeout`, `reactionAdd`, `reactionRemove`, `voiceStateUpdate`, `channelCreate`, `channelDelete`, and `action`.
- **Moderation & Admin Actions**: Ban, unban, kick, timeout/mute, and add/remove Space roles via `msg.member.*` and `agent.spacesApi.*`.
- **Replies, Direct Messages, Reactions & Threads**: Inline message replies (`msg.reply`), user DMs (`agent.users.fetch` + `user.send`), reactions (`msg.react` / `msg.unreact`), and threads (`msg.startThread`).
- **Voice Channel & LiveKit Audio Streaming**: Gateway Opcode 4/5/6 signaling + LiveKit RTC support for TTS (`connection.speak`), audio stream playback (`connection.play`), and inbound 48kHz stereo PCM audio (`connection.on('audio', pcmData)`).
- **Fluent UI Builders**: `CardBuilder`, `PanelBuilder`, `ClickableBuilder`, `DropdownBuilder`, `FormBuilder`, and `InputBuilder`.
- **Strict E2E Compliance**: Encrypted Space channels and DMs never expose ciphertext or plaintext to bots.

## Installation

```bash
npm install nebron-bot-sdk
```

## Quickstart

```ts
import {
  Agent,
  CardBuilder,
  ClickableBuilder,
  PanelBuilder,
  Scopes,
} from 'nebron-bot-sdk';

const agent = new Agent({
  scopes: [Scopes.Spaces, Scopes.Messages, Scopes.MessageContent, Scopes.Actions],
  baseUrl: 'http://localhost:4009',
});

agent.onReady((ready) => {
  console.log(`Connected as ${ready.bot.name} (${ready.bot.id})`);
  agent.setPresence({
    status: 'online',
    activity: 'Watching the feed',
  });
});

agent.on('message', async (msg) => {
  if (msg.encrypted || msg.authorId === agent.user?.id) return;

  if (msg.content === '!ping') {
    const card = new CardBuilder()
      .setTitle('Pong!')
      .setDescription('Nebron Agent is online and responsive.')
      .setColor('#00ff00');

    const button = new ClickableBuilder()
      .setId('btn_ack')
      .setLabel('Click Me')
      .setStyle('Primary');

    const panel = new PanelBuilder().addClickable(button);

    await msg.reply({
      cards: [card],
      panels: [panel],
    });
  }
});

agent.onAction('btn_ack', async (action) => {
  await action.reply({
    content: 'Acknowledged!',
    ephemeral: true,
  });
});

await agent.login(process.env.BOT_TOKEN!);
```

## Scopes & E2E Privacy Notice

Enable the required scopes on your application inside the Developer Portal (`bot-dashboard`):

- `Scopes.Spaces` — Space install metadata (`READY`), channels (`channelCreate`, `channelDelete`)
- `Scopes.Members` — `memberJoin`, `memberLeave`, `memberUpdate`, `memberBan`, `memberTimeout`
- `Scopes.Messages` — Channel `message`, `messageUpdate`, `messageDelete`
- `Scopes.MessageContent` — Unlocks plaintext `msg.content` on non-encrypted channels
- `Scopes.DirectMessages` — DM events for opted-in users with E2E disabled
- `Scopes.Reactions` — `reactionAdd` and `reactionRemove` events in unencrypted Space channels
- `Scopes.Actions` — Custom Triggers, Context Menus, Clickables, Dropdowns, and Form Submissions
- `Scopes.VoiceConnect` (`'voice.connect'`) — Voice channel join & LiveKit 48kHz PCM audio streaming
- `Scopes.VoiceStates` (`'voice.states'`) — Space participant `voiceStateUpdate` events

> Important: E2E encrypted channels and DMs never expose ciphertext or plaintext to bots (`msg.encrypted === true`, `msg.metadataOnly === true`, `msg.content === '[Encrypted]'`). Bots cannot send plaintext messages or trigger interactions in encrypted channels (`403 channel_encrypted`).

## Lifecycle Events (`agent.on(...)`)

```ts
agent.on('memberJoin', (member) => {
  console.log(`User ${member.userId} joined Space ${member.spaceId}`);
});

agent.on('memberBan', (ban) => {
  console.log(`User ${ban.userId} was banned for: ${ban.reason}`);
});

agent.on('messageDelete', (deleted) => {
  console.log(`Message ${deleted.messageId} removed from ${deleted.channelId}`);
});

agent.on('reactionAdd', (reaction, user) => {
  console.log(`${user.userId} reacted ${reaction.emoji} to ${reaction.messageId}`);
});

agent.on('voiceStateUpdate', (oldState, newState) => {
  console.log(`Voice update for ${newState.userId}: channel=${newState.channelId}`);
});
```

## Moderation (`ban`, `kick`, `timeout`, Roles)

Bots require matching BigInt Space permissions (`BAN_MEMBERS`, `KICK_MEMBERS`, `MUTE_MEMBERS`, `MANAGE_ROLES`):

```ts
agent.on('message', async (msg) => {
  if (msg.encrypted || !msg.member) return;

  if (msg.content === '!warn-timeout') {
    // Mute / time out member for 1 hour (in milliseconds)
    await msg.member.timeout(60 * 60 * 1000, 'Muted for 1 hour');
    await msg.reply('Member has been timed out for 1 hour.');
  }

  if (msg.content === '!clear-timeout') {
    await msg.member.timeout(null, 'Timeout lifted');
  }

  if (msg.content === '!kick-me') {
    await msg.member.kick('Breaking Space rules');
  }

  if (msg.content === '!ban-spammer') {
    await msg.member.ban('Spamming');
  }

  if (msg.content === '!promote') {
    await msg.member.addRole('role-id');
  }

  if (msg.content === '!demote') {
    await msg.member.removeRole('role-id');
  }
});
```

## DMs, Inline Replies, Reactions & Threads

### Inline Replies & Direct Messages

`msg.reply(...)` automatically attaches `message_reference: { message_id: msg.id }` so clients render the reply inline. Use `agent.users.fetch(userId)` + `user.send(...)` to DM a user who shares a Space with the bot, opted in to the bot, or has open DMs:

```ts
agent.on('message', async (msg) => {
  if (msg.encrypted || !msg.authorId) return;

  if (msg.content === 'hello') {
    // Replies inline referencing msg.id
    await msg.reply('Hi there! Sending you a private verification code.');

    // Fetch user & send DM (requires shared Space, opt-in, or open DMs)
    const user = await agent.users.fetch(msg.authorId);
    await user.send('Here is your private verification code: 1234');
  }
});
```

### Reactions & Threads

```ts
agent.on('message', async (msg) => {
  if (msg.encrypted) return;

  if (msg.content === '!support') {
    await msg.react('+1');
    const thread = await msg.startThread({
      name: 'Support Ticket',
      autoArchive: 1440,
    });
    console.log('Started thread:', thread);

    // Later remove bot reaction
    await msg.unreact('+1');
  }
});
```

## Voice Integration (Join, Mute/Deafen, TTS, Stream Playback & Audio Listen)

Bots configured with `Scopes.VoiceConnect` plus Space `CONNECT` and `SPEAK` permissions join voice channels via Gateway Opcode 4/5 and stream 48kHz stereo PCM over LiveKit:

```ts
import fs from 'node:fs';
import { Agent, Scopes } from 'nebron-bot-sdk';

const agent = new Agent({
  scopes: [Scopes.Spaces, Scopes.VoiceConnect, Scopes.VoiceStates],
  baseUrl: 'http://localhost:4009',
});

await agent.login(process.env.BOT_TOKEN!);

// Sends Opcode 4 and awaits Opcode 5 (LiveKit room URL + JWT token)
const connection = await agent.voice.join('VOICE_CHANNEL_ID', {
  connectLiveKit: true,
});

// Listen to inbound 48kHz stereo 16-bit PCM audio frames
connection.on('audio', (pcmData: Buffer) => {
  console.log(`Received ${pcmData.byteLength} bytes of PCM audio`);
});

// Play Text-to-Speech (TTS) audio into the voice channel
await connection.speak('Hello, I am a Nebron bot.');

// Play an audio stream (MP3/PCM file stream)
const stream = fs.createReadStream('music.mp3');
await connection.play(stream);

// Update self-mute / self-deafen state via Gateway Opcode 6
connection.setState({ selfMute: true, selfDeaf: false });

// Leave VC gracefully (disconnects LiveKit and sends Opcode 4 channel_id: null)
await connection.leave();
```

## Builders Guide

### `CardBuilder`

```ts
import { CardBuilder } from 'nebron-bot-sdk';

const card = new CardBuilder()
  .setTitle('System Health')
  .setDescription('All microservices report nominal latency.')
  .setColor('#10b981')
  .addFields(
    { name: 'Gateway', value: 'Online', inline: true },
    { name: 'Rest API', value: '14ms', inline: true }
  )
  .setImage('https://nebron.app/status.png')
  .setFooter('Nebron Agent Platform')
  .setTimestamp();
```

### `PanelBuilder`, `ClickableBuilder` & `DropdownBuilder`

```ts
import { ClickableBuilder, DropdownBuilder, PanelBuilder } from 'nebron-bot-sdk';

const actionsPanel = new PanelBuilder().addClickable(
  new ClickableBuilder().setId('confirm_action').setLabel('Confirm').setStyle('Primary'),
  new ClickableBuilder().setId('cancel_action').setLabel('Cancel').setStyle('Danger'),
  new ClickableBuilder().setLabel('Docs').setStyle('Link').setURL('https://nebron.app/docs')
);

const menuPanel = new PanelBuilder().addDropdown(
  new DropdownBuilder()
    .setId('select_region')
    .setPlaceholder('Choose a region')
    .addOptions(
      { label: 'US East', value: 'us-east', description: 'North America cluster' },
      { label: 'EU West', value: 'eu-west', description: 'Europe cluster' }
    )
);
```

### `FormBuilder` & `InputBuilder`

```ts
import { FormBuilder, InputBuilder } from 'nebron-bot-sdk';

const form = new FormBuilder()
  .setId('feedback_form')
  .setTitle('Submit Feedback')
  .addInput({
    id: 'topic',
    label: 'Topic',
    style: 'Short',
    required: true,
    placeholder: 'Feature request or issue',
  })
  .addInput(
    new InputBuilder()
      .setId('details')
      .setLabel('Details')
      .setStyle('Paragraph')
      .setRequired(true)
  );
```
