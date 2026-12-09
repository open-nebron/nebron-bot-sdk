import { EventEmitter } from 'node:events';
import type { Agent } from '../client/Agent.js';

export interface VoiceJoinResponse {
  token: string;
  livekitUrl: string;
  roomName: string;
  channelId: string;
  sampleRate?: number;
  channels?: number;
}

/**
 * PCM 48kHz stereo audio streaming interface for a bot joined to a Nebron voice channel.
 */
export class VoiceAudioStream extends EventEmitter {
  public readonly channelId: string;
  public readonly roomName: string;
  public readonly livekitUrl: string;
  public readonly token: string;
  public readonly sampleRate: number;
  public readonly channels: number;
  public readonly bitsPerSample = 16;
  public readonly frameDurationMs = 20;
  public readonly frameSizeBytes = 3840; // 48000Hz * 2ch * 2bytes * 0.02s

  public connected = true;
  public bytesSent = 0;
  private readonly incomingQueue: Buffer[] = [];
  private readonly outgoingQueue: Buffer[] = [];

  constructor(
    private readonly agent: Agent,
    info: VoiceJoinResponse
  ) {
    super();
    this.channelId = info.channelId;
    this.roomName = info.roomName;
    this.livekitUrl = info.livekitUrl;
    this.token = info.token;
    this.sampleRate = info.sampleRate ?? 48000;
    this.channels = info.channels ?? 2;
  }

  /**
   * Push outbound 48kHz 16-bit PCM frames to the channel audio stream.
   */
  public writePCM(pcmChunk: Buffer): void {
    if (!this.connected) {
      throw new Error('Cannot write PCM to a closed VoiceAudioStream');
    }
    this.bytesSent += pcmChunk.byteLength;
    this.outgoingQueue.push(pcmChunk);
    this.emit('audioOut', pcmChunk);
  }

  /**
   * Feed inbound decoded 48kHz PCM frames into this stream for subscribers.
   */
  public pushIncomingPCM(pcmChunk: Buffer): void {
    if (!this.connected) return;
    this.incomingQueue.push(pcmChunk);
    this.emit('audio', pcmChunk);
    this.emit('data', pcmChunk);
  }

  public readPCM(): Buffer | null {
    return this.incomingQueue.shift() ?? null;
  }

  public getQueuedOutboundFrames(): Buffer[] {
    return [...this.outgoingQueue];
  }

  public onAudio(listener: (pcmChunk: Buffer) => void): this {
    return this.on('audio', listener);
  }

  public async leave(): Promise<void> {
    if (!this.connected) return;
    this.connected = false;
    try {
      await this.agent.rest.request(
        'POST',
        `/channels/${encodeURIComponent(this.channelId)}/voice/leave`
      );
    } finally {
      this.emit('close');
    }
  }
}
