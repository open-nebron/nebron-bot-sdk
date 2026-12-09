import { describe, it, expect } from 'vitest';
import {
  CardBuilder,
  ClickableBuilder,
  DropdownBuilder,
  FormBuilder,
  InputBuilder,
  PanelBuilder,
  resolveScopesBitmask,
  Scopes,
} from '../src/index.js';

describe('nebron-bot-sdk Builders & Scopes', () => {
  it('resolves scope bitmasks matching Gateway values', () => {
    const mask = resolveScopesBitmask([
      Scopes.Spaces,
      Scopes.Messages,
      Scopes.MessageContent,
      Scopes.Actions,
    ]);
    expect(mask).toBe(1 | 4 | 8 | 64);
  });

  it('builds CardBuilder fluently and serializes clean JSON', () => {
    const card = new CardBuilder()
      .setTitle('Hello')
      .setColor('#ff0000')
      .setDescription('Rich card body')
      .addFields({ name: 'A', value: 'B', inline: true }, { name: 'C', value: 'D' })
      .setImage('https://example.com/banner.png')
      .setFooter('Footer text')
      .toJSON();

    expect(card.title).toBe('Hello');
    expect(card.color).toBe('#ff0000');
    expect(card.fields).toHaveLength(2);
    expect(card.fields?.[0]).toEqual({ name: 'A', value: 'B', inline: true });
    expect(card.image).toEqual({ url: 'https://example.com/banner.png' });
    expect(card.footer).toEqual({ text: 'Footer text' });
  });

  it('builds PanelBuilder with ClickableBuilder and DropdownBuilder', () => {
    const buttonPanel = new PanelBuilder()
      .addClickable(
        new ClickableBuilder().setId('id_1').setLabel('Click').setStyle('Primary'),
        new ClickableBuilder().setLabel('Docs').setURL('https://nebron.app')
      )
      .toJSON();

    expect(buttonPanel.type).toBe('panel');
    expect(buttonPanel.components).toHaveLength(2);
    expect(buttonPanel.components[0]).toEqual({
      type: 'clickable',
      id: 'id_1',
      label: 'Click',
      style: 'Primary',
    });
    expect(buttonPanel.components[1]).toEqual({
      type: 'clickable',
      label: 'Docs',
      style: 'Link',
      url: 'https://nebron.app',
    });

    const dropdownPanel = new PanelBuilder()
      .addDropdown(
        new DropdownBuilder()
          .setId('sel_role')
          .setPlaceholder('Pick role')
          .addOptions({ label: 'Member', value: 'role_member' })
      )
      .toJSON();

    expect(dropdownPanel.type).toBe('panel');
    expect(dropdownPanel.components[0]).toEqual({
      type: 'dropdown',
      id: 'sel_role',
      placeholder: 'Pick role',
      options: [{ label: 'Member', value: 'role_member' }],
    });
  });

  it('builds FormBuilder using both object shorthand and InputBuilder', () => {
    const form = new FormBuilder()
      .setId('form_1')
      .setTitle('Form')
      .addInput({
        id: 'short_q',
        label: 'Your Name',
        style: 'Short',
        required: true,
      })
      .addInput(
        new InputBuilder()
          .setId('long_q')
          .setLabel('Bio')
          .setStyle('Paragraph')
          .setMaxLength(500)
      )
      .toJSON();

    expect(form.type).toBe('form');
    expect(form.id).toBe('form_1');
    expect(form.title).toBe('Form');
    expect(form.fields).toHaveLength(2);
    expect(form.fields[0].style).toBe('short');
    expect(form.fields[0].id).toBe('short_q');
    expect(form.fields[1].style).toBe('paragraph');
    expect(form.fields[1].maxLength).toBe(500);
  });
});
