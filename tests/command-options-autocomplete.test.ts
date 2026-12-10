import { describe, it, expect, vi } from 'vitest';
import { Action, Agent, AutocompleteInteraction, CommandOptionsAccessor, Scopes } from '../src/index.js';

describe('STAGE BOTS-ARGS-1 SDK: CommandOptionsAccessor, commandExecute, and autocomplete', () => {
  it('provides typed option getters (getUser, getString, getInteger, getBoolean, getFocused) and dispatches commandExecute / autocomplete events', async () => {
    const agent = new Agent({
      scopes: [Scopes.Spaces, Scopes.Actions],
      baseUrl: 'http://127.0.0.1:4009',
    });

    const requestSpy = vi.spyOn(agent.rest, 'request').mockResolvedValue({ data: null } as any);

    const receivedCommands: Array<{ target: string | null; reason: string; days: number }> = [];
    const receivedAutocomplete: string[] = [];

    agent.on('commandExecute', async (interaction: Action) => {
      const target = interaction.options.getUser('target');
      const reason = interaction.options.getString('reason') || 'No reason';
      const days = interaction.options.getInteger('days') || 1;
      receivedCommands.push({ target, reason, days });
      await interaction.reply(`Banned ${target} for ${days} days: ${reason}`);
    });

    agent.on('autocomplete', async (interaction: AutocompleteInteraction) => {
      const focusedValue = interaction.options.getFocused();
      receivedAutocomplete.push(focusedValue);
      const choices = ['apple', 'banana', 'cherry']
        .filter((c) => c.startsWith(focusedValue))
        .map((c) => ({ name: c, value: c }));
      await interaction.respond(choices);
    });

    // Simulate gateway DISPATCH frames directly via handleDispatch
    (agent as any).handleDispatch('AUTOCOMPLETE_REQUEST', {
      interactionId: 'ac_1',
      token: 'tok_ac_1',
      botId: 'bot_1',
      userId: 'user_1',
      channelId: 'chan_1',
      type: 'AUTOCOMPLETE_REQUEST',
      data: {
        commandName: 'fruit',
        focused: { name: 'query', value: 'ba' },
        options: {},
      },
    });

    (agent as any).handleDispatch('ACTION_TRIGGERED', {
      interactionId: 'int_1',
      token: 'tok_int_1',
      botId: 'bot_1',
      userId: 'user_1',
      channelId: 'chan_1',
      type: 'COMMAND_EXECUTE',
      data: {
        commandName: 'ban',
        options: {
          target: '@user_42',
          reason: 'Spamming',
          days: 7,
        },
      },
    });

    await new Promise((r) => setTimeout(r, 20));

    expect(receivedAutocomplete).toEqual(['ba']);
    expect(requestSpy).toHaveBeenCalledWith(
      'POST',
      '/interactions/ac_1/tok_ac_1/autocomplete',
      { choices: [{ name: 'banana', value: 'banana' }] },
      { requireBotAuth: false }
    );

    expect(receivedCommands).toEqual([{ target: 'user_42', reason: 'Spamming', days: 7 }]);
    expect(requestSpy).toHaveBeenCalledWith(
      'POST',
      '/interactions/int_1/tok_int_1/callback',
      {
        type: 'message',
        data: { content: 'Banned user_42 for 7 days: Spamming', ephemeral: false },
      },
      { requireBotAuth: false }
    );

    // Direct accessor type conversions
    const accessor = new CommandOptionsAccessor({
      num: '3.5',
      flag: 'true',
      chan: '#chan_7',
    });
    expect(accessor.getNumber('num')).toBe(3.5);
    expect(accessor.getBoolean('flag')).toBe(true);
    expect(accessor.getChannel('chan')).toBe('chan_7');
  });
});
