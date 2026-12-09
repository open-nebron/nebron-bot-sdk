import { describe, it, expect } from 'vitest';
import { CardBuilder, ClickableBuilder, MockAgent, PanelBuilder } from '../src/index.js';

describe('STAGE ULT-BOT-5: MockAgent in-memory SDK testing (zero Redis/Mongo/WS)', () => {
  it('captures synchronous and card/panel replies from simulateMessage without network connections', () => {
    const agent = new MockAgent({ locale: 'hi-IN' });

    agent.on('message', (msg) => {
      if (msg.content === 'ping') {
        msg.reply('pong');
      } else if (msg.content === 'menu') {
        const card = new CardBuilder().setTitle('Menu').setColor('#6366f1');
        const panel = new PanelBuilder().addClickable(
          new ClickableBuilder().setId('opt_1').setLabel('Select')
        );
        msg.reply({ content: 'Choose:', cards: [card], panels: [panel] });
        msg.react('thumbsup');
      }
    });

    const mockMsg = agent.simulateMessage({ content: 'ping', authorId: '123' });
    expect(mockMsg.replies).toHaveLength(1);
    expect(mockMsg.replies[0].content).toBe('pong');
    expect(mockMsg.member?.locale).toBe('hi-IN');

    const menuMsg = agent.simulateMessage({ content: 'menu', authorId: '456', channelId: 'chan_9' });
    expect(menuMsg.replies[0].cards?.[0]?.title).toBe('Menu');
    expect(menuMsg.reactions).toEqual(['thumbsup']);
    expect(agent.sentMessages).toHaveLength(2);
  });
});
