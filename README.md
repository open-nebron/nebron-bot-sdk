# nebron-bot-sdk

Official TypeScript SDK for building Discord-style bots and interactive apps on the Nebron Bot Platform.

## Features

- WebSocket Gateway client with automatic Opcode 1 / Opcode 11 heartbeat loop and sharding (`shard`, `totalShards`)
- Typed REST client (`Authorization: Bot <token>`) with rate-limit header inspection
- Fluent builders: `EmbedBuilder`, `ActionRowBuilder`, `ButtonBuilder`, `SelectMenuBuilder`, `ModalBuilder`, `TextInputBuilder`
- Ephemeral responses (`ephemeral: true`) and interactive Modal dialogs (`interaction.showModal(...)`)
- Component collectors: `msg.awaitMessageComponent({ filter, time })` and `msg.createMessageComponentCollector()`
- Full compliance with Nebron E2E encryption rules (encrypted messages never expose ciphertext to bots)

## Installation

```bash
npm install nebron-bot-sdk
```

## Quickstart

```ts
import { Client, Intents } from 'nebron-bot-sdk';

const client = new Client({
  intents: [Intents.Guilds, Intents.GuildMessages, Intents.MessageContent],
  baseUrl: 'http://localhost:4009',
});

client.on('ready', (ready) => {
  console.log(`Logged in as ${ready.bot.name} (${ready.bot.id})`);
});

client.on('messageCreate', async (msg) => {
  if (msg.encrypted || msg.authorId === client.user?.id) return;
  if (msg.content === '!ping') {
    await msg.reply('Pong!');
  }
});

await client.login(process.env.BOT_TOKEN!);
```

## Intents & E2E Privacy Notice

Enable the bitflags needed by your bot inside your Bot Dashboard application flags:

- `Intents.Guilds` — Space install metadata (`READY`)
- `Intents.GuildMembers` — `GUILD_MEMBER_ADD` and `GUILD_MEMBER_REMOVE`
- `Intents.GuildMessages` — Channel `MESSAGE_CREATE`, `MESSAGE_UPDATE`, `MESSAGE_DELETE`
- `Intents.MessageContent` — Unlocks plaintext `msg.content` on non-encrypted channels
- `Intents.DirectMessages` — DM events for opted-in users with E2E disabled
- `Intents.Interactions` — Slash commands, button clicks, select menus, and modal submits

> Important: E2E encrypted channels and DMs never expose ciphertext or plaintext to bots (`msg.encrypted === true`, `msg.content === null`). Bots can only send messages into unencrypted channels where they are explicitly installed with `SEND_MESSAGES`.

## Builders Guide

### EmbedBuilder

```ts
import { EmbedBuilder } from 'nebron-bot-sdk';

const embed = new EmbedBuilder()
  .setTitle('Server Status')
  .setDescription('All Nebron microservices are operational.')
  .setColor('#10b981')
  .addFields(
    { name: 'Gateway', value: 'Online', inline: true },
    { name: 'Latency', value: '14ms', inline: true }
  )
  .setFooter('Nebron Bot Platform')
  .setTimestamp();
```

### ActionRowBuilder, ButtonBuilder & SelectMenuBuilder

```ts
import { ActionRowBuilder, ButtonBuilder, SelectMenuBuilder } from 'nebron-bot-sdk';

const buttonRow = new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('confirm_action').setLabel('Confirm').setStyle('Primary'),
  new ButtonBuilder().setCustomId('cancel_action').setLabel('Cancel').setStyle('Danger'),
  new ButtonBuilder().setLabel('Docs').setStyle('Link').setURL('https://nebron.app/docs')
);

const menuRow = new ActionRowBuilder().addComponents(
  new SelectMenuBuilder()
    .setCustomId('select_region')
    .setPlaceholder('Choose a region')
    .addOptions(
      { label: 'US East', value: 'us-east', description: 'Low latency North America' },
      { label: 'EU West', value: 'eu-west', description: 'Frankfurt & Amsterdam' }
    )
);
```

### ModalBuilder & TextInputBuilder

```ts
import { ModalBuilder, TextInputBuilder } from 'nebron-bot-sdk';

const modal = new ModalBuilder()
  .setCustomId('feedback_modal')
  .setTitle('Submit Feedback')
  .addTextInput({
    customId: 'topic',
    label: 'Topic',
    style: 'Short',
    required: true,
    placeholder: 'Feature request or bug report',
  })
  .addTextInput(
    new TextInputBuilder()
      .setCustomId('details')
      .setLabel('Details')
      .setStyle('Paragraph')
      .setRequired(true)
  );
```

## Examples

### Button Confirmation Collector (`awaitMessageComponent`)

```ts
import { ActionRowBuilder, ButtonBuilder, EmbedBuilder } from 'nebron-bot-sdk';

client.on('messageCreate', async (msg) => {
  if (msg.content !== '!deploy') return;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('approve_deploy').setLabel('Deploy').setStyle('Primary'),
    new ButtonBuilder().setCustomId('abort_deploy').setLabel('Abort').setStyle('Secondary')
  );

  const prompt = await msg.reply({
    embeds: [new EmbedBuilder().setTitle('Confirm Deployment').setColor('#6366f1')],
    components: [row],
  });

  try {
    const interaction = await prompt.awaitMessageComponent({
      filter: (i) => i.userId === msg.authorId && (i.customId === 'approve_deploy' || i.customId === 'abort_deploy'),
      time: 15000,
    });

    await interaction.reply({
      content: interaction.customId === 'approve_deploy' ? 'Deployment started.' : 'Deployment aborted.',
      ephemeral: true,
    });
  } catch {
    await prompt.edit({ content: 'Confirmation timed out.', components: [] });
  }
});
```

### Slash Commands & Modals

```ts
await client.commands.register({
  name: 'ticket',
  description: 'Open a support ticket modal',
  options: [{ name: 'category', description: 'Support category', type: 'string', required: true }],
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isCommand() && interaction.commandName === 'ticket') {
    const modal = new ModalBuilder()
      .setCustomId('ticket_form')
      .setTitle('New Support Ticket')
      .addTextInput({ customId: 'summary', label: 'Summary', style: 'Short', required: true });

    await interaction.showModal(modal);
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId === 'ticket_form') {
    const summary = interaction.getField('summary');
    await interaction.reply({
      content: `Ticket created for: ${summary}`,
      ephemeral: true,
    });
  }
});
```
