# nebron-bot-sdk

Official TypeScript SDK for building bots, interactive apps, and real-time voice/media agents on the Nebron platform.

## Features

- **`Agent` (`NebronApp`) Client**: WebSocket Gateway client with automatic Opcode 1 / Opcode 11 heartbeat loop, sharding (`shard`, `totalShards`), and automatic reconnect.
- **Permission & Event `Scopes`**: Granular subscription scopes (`Spaces`, `Members`, `Messages`, `MessageContent`, `DirectMessages`, `Reactions`, `Actions`, `VoiceConnect`).
- **Nebron-Native Event Hooks**: `onReady`, `onMessage`, `onAction` (including named Context Menu & Trigger filtering), `onMemberJoin`, `onMemberLeave`.
- **Fluent UI Builders**: `CardBuilder`, `PanelBuilder`, `ClickableBuilder`, `DropdownBuilder`, `FormBuilder`, and `InputBuilder` serializing cleanly to `cards`, `panels`, and `forms`.
- **Presence & Status**: Broadcast bot status (`online`, `idle`, `dnd`) and custom activity text via Gateway Opcode 3 (`agent.setPresence(...)`).
- **Reactions & Threads**: React directly to messages (`msg.react(...)`) and spawn Space threads (`msg.startThread(...)`).
- **Voice Audio Streaming**: Join Space voice channels (`agent.voice.join(channelId)`) backed by LiveKit tokens for 48kHz stereo PCM audio streaming.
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

agent.onMessage(async (msg) => {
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

- `Scopes.Spaces` — Space install metadata (`READY`)
- `Scopes.Members` — `onMemberJoin` and `onMemberLeave` events
- `Scopes.Messages` — Channel `onMessage`, `onMessageUpdate`, `onMessageDelete`
- `Scopes.MessageContent` — Unlocks plaintext `msg.content` on non-encrypted channels
- `Scopes.DirectMessages` — DM events for opted-in users with E2E disabled
- `Scopes.Reactions` — Reaction updates in unencrypted Space channels
- `Scopes.Actions` — Custom Triggers, Context Menus, Clickables, Dropdowns, and Form Submissions
- `Scopes.VoiceConnect` (`'voice.connect'`) — Voice channel join & LiveKit 48kHz PCM audio streaming

> Important: E2E encrypted channels and DMs never expose ciphertext or plaintext to bots (`msg.encrypted === true`, `msg.metadataOnly === true`, `msg.content === '[Encrypted]'`). Bots cannot send plaintext messages or trigger interactions in encrypted channels (`403 channel_encrypted`).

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

## Advanced Feature Examples

### Presence & Custom Activity (`setPresence`)

```ts
agent.setPresence({
  status: 'online', // 'online' | 'idle' | 'dnd'
  activity: 'Watching the feed',
});
```

Bots connected to a Space appear in the **Bots** section of the Space member list alongside their live status dot and custom activity string.

### Context Menus (Right-Click / Long-Press Apps Menu)

Register a `message_context` or `user_context` trigger in the Developer Portal or via SDK, then handle `ACTION_TRIGGERED` with `agent.onAction`:

```ts
await agent.triggers.register({
  name: 'quote_message',
  description: 'Quote this message into a card',
  type: 'message_context',
});

agent.onAction('quote_message', async (action) => {
  const quoteCard = new CardBuilder()
    .setTitle('Quoted Message')
    .setDescription(`Target message: ${action.targetMessageId}`)
    .setColor('#6366f1');

  await action.reply({
    cards: [quoteCard],
    ephemeral: true,
  });
});
```

### Reactions & Threads

```ts
agent.onMessage(async (msg) => {
  if (msg.encrypted) return;

  if (msg.content === '!discuss') {
    await msg.react('+1');
    const thread = await msg.startThread({
      name: 'Topic Discussion',
      autoArchive: 1440,
    });
    console.log('Started thread:', thread);
  }
});
```

### Collectors & Inline Forms (`awaitAction`, `showForm`)

```ts
agent.onMessage(async (msg) => {
  if (msg.content !== '!deploy') return;

  const panel = new PanelBuilder().addClickable(
    new ClickableBuilder().setId('approve_deploy').setLabel('Deploy').setStyle('Primary'),
    new ClickableBuilder().setId('abort_deploy').setLabel('Abort').setStyle('Secondary')
  );

  const prompt = await msg.reply({
    cards: [new CardBuilder().setTitle('Confirm Deployment').setColor('#6366f1')],
    panels: [panel],
  });

  try {
    const click = await prompt.awaitAction({
      filter: (a) => a.userId === msg.authorId && a.isClickable(),
      time: 15000,
    });

    await click.reply({
      content: click.customId === 'approve_deploy' ? 'Deployment started.' : 'Deployment aborted.',
      ephemeral: true,
    });
  } catch {
    await prompt.edit({ content: 'Confirmation timed out.', panels: [] });
  }
});

agent.onAction(async (action) => {
  if (action.isTrigger() && action.triggerName === 'ticket') {
    const form = new FormBuilder()
      .setId('ticket_form')
      .setTitle('Support Request')
      .addInput({ id: 'summary', label: 'Summary', style: 'Short', required: true });

    await action.showForm(form);
    return;
  }

  if (action.isFormSubmit() && action.customId === 'ticket_form') {
    await action.reply({
      content: `Ticket opened: ${action.getField('summary')}`,
      ephemeral: true,
    });
  }
});
```

### Voice Audio Streaming (48kHz PCM)

Bots configured with `Scopes.VoiceConnect` (`'voice.connect'`) can join Space voice channels and receive a LiveKit access token plus a 48kHz stereo PCM stream controller:

```ts
const agent = new Agent({
  scopes: [Scopes.Spaces, Scopes.VoiceConnect],
  baseUrl: 'http://localhost:4009',
});

await agent.login(process.env.BOT_TOKEN!);

const stream = await agent.voice.join('VOICE_CHANNEL_ID');
console.log(`Joined LiveKit room ${stream.roomName} at ${stream.sampleRate}Hz`);

stream.onAudio((pcm48kChunk) => {
  // Handle inbound 48kHz stereo PCM audio frames
});

// Send outbound 48kHz stereo 16-bit PCM frame (3840 bytes per 20ms)
stream.writePCM(Buffer.alloc(3840));

await stream.leave();
```
