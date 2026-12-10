import { describe, it, expect } from 'vitest';
import { Agent, Scopes, VoiceAudioStream } from '../src/index.js';

describe('STAGE ENT-BOT-2: Voice Receiving / STT Worker Pipeline', () => {
  it('emits audioTrack with attachAudioStream() processed off-main-thread via Worker', async () => {
    const agent = new Agent({ scopes: [Scopes.VoiceConnect] });
    const conn = new VoiceAudioStream(agent, {
      token: 'lk_test_token',
      livekitUrl: 'ws://localhost:7880',
      roomName: 'space-voice-vc1',
      channelId: 'vc1',
      canSpeak: false,
    });

    const receivedChunks: Buffer[] = [];
    let receivedUser: { id: string; name: string } | null = null;

    const gotChunk = new Promise<void>((resolve) => {
      conn.on('audioTrack', (track, user) => {
        receivedUser = user;
        const stream = track.attachAudioStream();
        stream.on('data', (chunk: Buffer) => {
          receivedChunks.push(chunk);
          resolve();
        });
      });
    });

    conn.openRemoteAudioTrack('track_abc', { id: 'user_42', name: 'Alice' });
    const samplePcm = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    conn.offloadIncomingAudio('track_abc', samplePcm);

    await gotChunk;
    expect(receivedUser).toEqual({ id: 'user_42', name: 'Alice' });
    expect(receivedChunks.length).toBeGreaterThan(0);
    expect(Buffer.concat(receivedChunks).equals(samplePcm)).toBe(true);

    await conn.leave();
    agent.destroy();
  });
});
