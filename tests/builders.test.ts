import { describe, it, expect } from 'vitest';
import {
  ActionRowBuilder,
  ButtonBuilder,
  EmbedBuilder,
  Intents,
  ModalBuilder,
  resolveIntentsBitmask,
  SelectMenuBuilder,
  TextInputBuilder,
} from '../src/index.js';

describe('nebron-bot-sdk Builders & Intents', () => {
  it('resolves intent bitmasks matching Gateway values', () => {
    const mask = resolveIntentsBitmask([
      Intents.Guilds,
      Intents.GuildMessages,
      Intents.MessageContent,
    ]);
    expect(mask).toBe(1 | 4 | 8);
  });

  it('builds EmbedBuilder fluently and serializes clean JSON', () => {
    const embed = new EmbedBuilder()
      .setTitle('Hello')
      .setColor('#ff0000')
      .setDescription('Rich card body')
      .addFields({ name: 'A', value: 'B', inline: true }, { name: 'C', value: 'D' })
      .setImage('https://example.com/banner.png')
      .setFooter('Footer text')
      .toJSON();

    expect(embed.title).toBe('Hello');
    expect(embed.color).toBe('#ff0000');
    expect(embed.fields).toHaveLength(2);
    expect(embed.fields?.[0]).toEqual({ name: 'A', value: 'B', inline: true });
    expect(embed.image).toEqual({ url: 'https://example.com/banner.png' });
    expect(embed.footer).toEqual({ text: 'Footer text' });
  });

  it('builds ActionRowBuilder with ButtonBuilder and SelectMenuBuilder', () => {
    const buttonRow = new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder().setCustomId('id_1').setLabel('Click').setStyle('Primary'),
        new ButtonBuilder().setLabel('Docs').setURL('https://nebron.app')
      )
      .toJSON();

    expect(buttonRow.type).toBe(1);
    expect(buttonRow.components).toHaveLength(2);
    expect(buttonRow.components[0]).toEqual({
      type: 2,
      customId: 'id_1',
      label: 'Click',
      style: 'Primary',
    });
    expect(buttonRow.components[1]).toEqual({
      type: 2,
      label: 'Docs',
      style: 'Link',
      url: 'https://nebron.app',
    });

    const menuRow = new ActionRowBuilder()
      .addComponents(
        new SelectMenuBuilder()
          .setCustomId('sel_role')
          .setPlaceholder('Pick role')
          .addOptions({ label: 'Member', value: 'role_member' })
      )
      .toJSON();

    expect(menuRow.components[0]).toEqual({
      type: 3,
      customId: 'sel_role',
      placeholder: 'Pick role',
      options: [{ label: 'Member', value: 'role_member' }],
    });
  });

  it('builds ModalBuilder using both object shorthand and TextInputBuilder', () => {
    const modal = new ModalBuilder()
      .setCustomId('form_1')
      .setTitle('Form')
      .addTextInput({
        customId: 'short_q',
        label: 'Your Name',
        style: 'Short',
        required: true,
      })
      .addTextInput(
        new TextInputBuilder()
          .setCustomId('long_q')
          .setLabel('Bio')
          .setStyle('Paragraph')
          .setMaxLength(500)
      )
      .toJSON();

    expect(modal.customId).toBe('form_1');
    expect(modal.title).toBe('Form');
    expect(modal.fields).toEqual([
      { customId: 'short_q', label: 'Your Name', style: 'short', required: true },
      { customId: 'long_q', label: 'Bio', style: 'paragraph', maxLength: 500 },
    ]);
  });
});
