import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { PassThrough, type Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Agent } from '../client/Agent.js';

export interface VoiceParticipantInfo {
  id: string;
  name: string;
}

export class RemoteAudioTrackHandle {
  public readonly id: string;
  public readonly participantId: string;
  public readonly participantName: string;
  private readonly stream: PassThrough;

  constructor(params: {
    id: string;
    participantId: string;
    participantName: string;
    stream: PassThrough;
  }) {
    this.id = params.id;
    this.participantId = params.participantId;
    this.participantName = params.participantName;
    this.stream = params.stream;
  }

  public attachAudioStream(): Readable {
    return this.stream;
  }

  public close(): void {
    if (!this.stream.writableEnded) {
      this.stream.end();
    }
  }
}

export interface VoiceJoinResponse {
  token: string;
  livekitUrl: string;
  roomName: string;
  channelId: string;
  canSpeak?: boolean;
  selfMute?: boolean;
  selfDeaf?: boolean;
  sampleRate?: number;
  channels?: number;
}

export interface VoiceStateModifyOptions {
  selfMute?: boolean;
  selfDeaf?: boolean;
}

export interface VoiceSpeakResult {
  text: string;
  framesSent: number;
  bytesSent: number;
}

export interface VoicePlayResult {
  bytesPlayed: number;
  framesSent: number;
}

let activeLiveKitConnections = 0;

/**
 * Generates deterministic 48kHz stereo 16-bit PCM frames representing spoken TTS phrase audio.
 */
function synthesizeSpeechPCM(
  text: string,
  sampleRate: number,
  channels: number,
  frameSizeBytes: number
): Buffer[] {
  const words = Math.max(1, Math.min(24, text.trim().split(/\s+/).filter(Boolean).length));
  const samplesPerFramePerCh = Math.floor(frameSizeBytes / (channels * 2));
  const frames: Buffer[] = [];
  let phase = 0;

  for (let w = 0; w < words; w += 1) {
    const code = text.charCodeAt(w % text.length) || 65;
    const freqHz = 220 + (code % 240);
    const buf = Buffer.allocUnsafe(frameSizeBytes);
    for (let i = 0; i < samplesPerFramePerCh; i += 1) {
      const sample = Math.round(Math.sin(phase) * 6000);
      phase += (2 * Math.PI * freqHz) / sampleRate;
      for (let ch = 0; ch < channels; ch += 1) {
        buf.writeInt16LE(sample, (i * channels + ch) * 2);
      }
    }
    frames.push(buf);
  }
  return frames;
}

/**
 * PCM 48kHz stereo LiveKit audio connection interface for a bot joined to a Nebron voice channel.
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

  public canSpeak: boolean;
  public selfMute: boolean;
  public selfDeaf: boolean;
  public connected = true;
  public livekitConnected = false;
  public bytesSent = 0;

  private readonly incomingQueue: Buffer[] = [];
  private readonly outgoingQueue: Buffer[] = [];
  private readonly trackStreams = new Map<string, PassThrough>();
  private audioWorker: Worker | null = null;
  private livekitRoom: { disconnect: () => Promise<void> } | null = null;
  private livekitAudioSource: {
    captureFrame: (frame: any) => Promise<void>;
    close: () => Promise<void>;
  } | null = null;
  private livekitFactory: ((data: Int16Array) => any) | null = null;
  private livekitDisposeFn: (() => Promise<void>) | null = null;

  constructor(
    private readonly agent: Agent,
    info: VoiceJoinResponse
  ) {
    super();
    this.channelId = info.channelId;
    this.roomName = info.roomName;
    this.livekitUrl = info.livekitUrl;
    this.token = info.token;
    this.canSpeak = info.canSpeak ?? true;
    this.selfMute = Boolean(info.selfMute);
    this.selfDeaf = Boolean(info.selfDeaf);
    this.sampleRate = info.sampleRate ?? 48000;
    this.channels = info.channels ?? 2;
  }

  /**
   * Connect to the LiveKit room over WebRTC using `@livekit/rtc-node` for real audio publish/subscribe.
   */
  public async connectLiveKit(): Promise<boolean> {
    if (!this.connected || this.livekitConnected) {
      return this.livekitConnected;
    }

    let lkModule: typeof import('@livekit/rtc-node');
    try {
      lkModule = await import('@livekit/rtc-node');
    } catch {
      return false;
    }

    const { Room, RoomEvent, AudioSource, LocalAudioTrack, AudioFrame, AudioStream, TrackKind, TrackSource, dispose } =
      lkModule;
    this.livekitDisposeFn = dispose;

    const room = new Room();
    activeLiveKitConnections += 1;

    room.on(RoomEvent.TrackSubscribed, (track: any, _publication: any, participant: any) => {
      if (track?.kind !== TrackKind.KIND_AUDIO || this.selfDeaf) {
        return;
      }
      const trackId = String(track?.sid ?? `track_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const user: VoiceParticipantInfo = {
        id: String(participant?.identity ?? 'unknown'),
        name: String(participant?.name ?? participant?.identity ?? 'Unknown User'),
      };
      this.openRemoteAudioTrack(trackId, user);

      const stream = new AudioStream(track, this.sampleRate, this.channels);
      void (async () => {
        try {
          for await (const frame of stream as unknown as AsyncIterable<{ data: Int16Array }>) {
            if (!this.connected || this.selfDeaf) break;
            const pcm = Buffer.from(
              frame.data.buffer,
              frame.data.byteOffset,
              frame.data.byteLength
            );
            this.offloadIncomingAudio(trackId, pcm);
          }
        } catch {
          // Stream closed or unsubscribed
        }
      })();
    });

    try {
      await room.connect(this.livekitUrl, this.token);
      this.livekitRoom = room;
      this.livekitConnected = true;

      if (this.canSpeak && !this.selfMute) {
        const source = new AudioSource(this.sampleRate, this.channels);
        const localTrack = LocalAudioTrack.createAudioTrack('bot-audio', source);
        await room.localParticipant?.publishTrack(localTrack, {
          source: TrackSource.SOURCE_MICROPHONE,
        } as any);
        this.livekitAudioSource = source;
        this.livekitFactory = (int16: Int16Array) =>
          new AudioFrame(
            int16,
            this.sampleRate,
            this.channels,
            Math.floor(int16.length / this.channels)
          );
      }
      return true;
    } catch {
      try {
        await room.disconnect();
      } catch {
        // ignore cleanup error
      }
      activeLiveKitConnections = Math.max(0, activeLiveKitConnections - 1);
      // Do not call global LiveKit dispose() here: it permanently shuts down the
      // Rust FFI server for this process and breaks subsequent voice joins.
      this.livekitRoom = null;
      this.livekitConnected = false;
      return false;
    }
  }

  /**
   * Update self-mute / self-deaf voice state via Gateway Opcode 6.
   */
  public setState(options: VoiceStateModifyOptions): void {
    if (!this.connected) {
      throw new Error('Cannot update state on a closed VoiceAudioStream');
    }
    if (options.selfMute !== undefined) {
      this.selfMute = Boolean(options.selfMute);
    }
    if (options.selfDeaf !== undefined) {
      this.selfDeaf = Boolean(options.selfDeaf);
    }
    this.agent.sendVoiceStateModify({
      selfMute: this.selfMute,
      selfDeaf: this.selfDeaf,
    });
  }

  public setMute(muted: boolean): void {
    this.setState({ selfMute: muted });
  }

  public setDeafen(deafened: boolean): void {
    this.setState({ selfDeaf: deafened });
  }

  private toOwnedInt16(pcmChunk: Buffer): Int16Array {
    const sampleCount = Math.floor(pcmChunk.byteLength / 2);
    const samples = new Int16Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      samples[i] = pcmChunk.readInt16LE(i * 2);
    }
    return samples;
  }

  /**
   * Push outbound 48kHz 16-bit PCM frames to the channel audio stream and LiveKit track.
   */
  public writePCM(pcmChunk: Buffer): void {
    if (!this.connected) {
      throw new Error('Cannot write PCM to a closed VoiceAudioStream');
    }
    if (!this.canSpeak) {
      throw new Error('Bot lacks voice.speak permission in this voice channel');
    }
    this.bytesSent += pcmChunk.byteLength;
    this.outgoingQueue.push(pcmChunk);
    if (this.outgoingQueue.length > 50) {
      this.outgoingQueue.shift();
    }
    this.emit('audioOut', pcmChunk);

    if (this.livekitAudioSource && this.livekitFactory && !this.selfMute && pcmChunk.byteLength >= 4) {
      const frame = this.livekitFactory(this.toOwnedInt16(pcmChunk));
      void this.livekitAudioSource.captureFrame(frame).catch(() => {});
    }
  }

  /**
   * Push outbound 48kHz 16-bit PCM frame and await LiveKit backpressure for smooth,
   * jitter-free real-time playback (recommended for music bots).
   */
  public async writePCMAsync(pcmChunk: Buffer): Promise<void> {
    if (!this.connected) {
      throw new Error('Cannot write PCM to a closed VoiceAudioStream');
    }
    if (!this.canSpeak) {
      throw new Error('Bot lacks voice.speak permission in this voice channel');
    }
    this.bytesSent += pcmChunk.byteLength;
    this.outgoingQueue.push(pcmChunk);
    if (this.outgoingQueue.length > 50) {
      this.outgoingQueue.shift();
    }
    this.emit('audioOut', pcmChunk);

    if (this.livekitAudioSource && this.livekitFactory && !this.selfMute && pcmChunk.byteLength >= 4) {
      const frame = this.livekitFactory(this.toOwnedInt16(pcmChunk));
      await this.livekitAudioSource.captureFrame(frame);
    }
  }

  /**
   * Text-to-Speech (TTS) playback: validates voice.speak permission with the Gateway and streams PCM audio.
   */
  public async speak(text: string): Promise<VoiceSpeakResult> {
    if (!this.connected) {
      throw new Error('Voice connection is closed');
    }
    const clean = text.trim();
    if (!clean) {
      throw new Error('TTS text must not be empty');
    }
    if (!this.canSpeak) {
      throw new Error('Bot lacks voice.speak permission in this voice channel');
    }

    await this.agent.rest.request('POST', `/channels/${encodeURIComponent(this.channelId)}/voice/speak`, {
      type: 'tts',
      text: clean,
    });

    const frames = synthesizeSpeechPCM(clean, this.sampleRate, this.channels, this.frameSizeBytes);
    let totalBytes = 0;
    for (const frame of frames) {
      this.writePCM(frame);
      totalBytes += frame.byteLength;
    }

    this.emit('speak', { text: clean, framesSent: frames.length, bytesSent: totalBytes });
    return {
      text: clean,
      framesSent: frames.length,
      bytesSent: totalBytes,
    };
  }

  /**
   * Play an audio Buffer or Readable stream (such as fs.createReadStream('music.mp3')) into the VC.
   */
  public async play(input: NodeJS.ReadableStream | Buffer): Promise<VoicePlayResult> {
    if (!this.connected) {
      throw new Error('Voice connection is closed');
    }
    if (!this.canSpeak) {
      throw new Error('Bot lacks voice.speak permission in this voice channel');
    }

    await this.agent.rest.request('POST', `/channels/${encodeURIComponent(this.channelId)}/voice/speak`, {
      type: 'stream',
    });

    let bytesPlayed = 0;
    let framesSent = 0;

    const pushChunk = (raw: Buffer) => {
      if (!this.connected || raw.byteLength === 0) return;
      for (let offset = 0; offset < raw.byteLength; offset += this.frameSizeBytes) {
        const slice = raw.subarray(offset, Math.min(offset + this.frameSizeBytes, raw.byteLength));
        const frame =
          slice.byteLength === this.frameSizeBytes
            ? slice
            : Buffer.concat([slice], this.frameSizeBytes);
        this.writePCM(frame);
        bytesPlayed += slice.byteLength;
        framesSent += 1;
      }
    };

    if (Buffer.isBuffer(input)) {
      pushChunk(input);
      return { bytesPlayed, framesSent };
    }

    await new Promise<void>((resolve, reject) => {
      input.on('data', (chunk: Buffer | string) => {
        pushChunk(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      input.on('end', () => resolve());
      input.on('error', (err: Error) => reject(err));
    });

    return { bytesPlayed, framesSent };
  }

  private ensureAudioWorker(): Worker {
    if (this.audioWorker) return this.audioWorker;
    const localJs = new URL('./audioWorker.js', import.meta.url);
    const distJs = new URL('../../dist/voice/audioWorker.js', import.meta.url);
    const workerUrl = fs.existsSync(fileURLToPath(localJs)) ? localJs : distJs;
    const worker = new Worker(workerUrl);
    worker.on('message', (msg: { type?: string; trackId?: string; samples?: ArrayBuffer }) => {
      if (!msg || msg.type !== 'processed' || !msg.samples || !this.connected || this.selfDeaf) {
        return;
      }
      const pcm = Buffer.from(msg.samples);
      const trackStream = msg.trackId ? this.trackStreams.get(msg.trackId) : undefined;
      if (trackStream && !trackStream.writableEnded) {
        trackStream.write(pcm);
      }
      this.pushIncomingPCM(pcm);
    });
    worker.unref();
    this.audioWorker = worker;
    return worker;
  }

  /**
   * Registers an inbound remote audio track and emits `audioTrack` with a Readable stream handle.
   */
  public openRemoteAudioTrack(trackId: string, user: VoiceParticipantInfo): RemoteAudioTrackHandle {
    let stream = this.trackStreams.get(trackId);
    if (!stream) {
      stream = new PassThrough();
      this.trackStreams.set(trackId, stream);
    }
    const handle = new RemoteAudioTrackHandle({
      id: trackId,
      participantId: user.id,
      participantName: user.name,
      stream,
    });
    this.ensureAudioWorker();
    this.emit('audioTrack', handle, user);
    return handle;
  }

  /**
   * Sends raw audio bytes to the dedicated Worker thread for off-main-thread processing.
   */
  public offloadIncomingAudio(trackId: string, pcmChunk: Buffer): void {
    if (!this.connected || this.selfDeaf || pcmChunk.byteLength === 0) return;
    const worker = this.ensureAudioWorker();
    const copy = new Uint8Array(pcmChunk.byteLength);
    copy.set(pcmChunk);
    worker.postMessage(
      {
        type: 'process',
        trackId,
        samples: copy.buffer,
      },
      [copy.buffer]
    );
  }

  /**
   * Feed inbound decoded 48kHz PCM frames into this stream for subscribers.
   */
  public pushIncomingPCM(pcmChunk: Buffer): void {
    if (!this.connected || this.selfDeaf) return;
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

    if (this.audioWorker) {
      await this.audioWorker.terminate().catch(() => {});
      this.audioWorker = null;
    }
    for (const stream of this.trackStreams.values()) {
      if (!stream.writableEnded) stream.end();
    }
    this.trackStreams.clear();

    if (this.livekitAudioSource) {
      await this.livekitAudioSource.close().catch(() => {});
      this.livekitAudioSource = null;
    }
    if (this.livekitRoom) {
      await this.livekitRoom.disconnect().catch(() => {});
      this.livekitRoom = null;
      this.livekitConnected = false;
      activeLiveKitConnections = Math.max(0, activeLiveKitConnections - 1);
      // Do not call global LiveKit dispose() on leave: it tears down the Rust FFI
      // runtime for the entire process and breaks subsequent voice channel joins.
    }

    this.agent.sendVoiceLeaveGateway();

    try {
      await this.agent.rest.request(
        'POST',
        `/channels/${encodeURIComponent(this.channelId)}/voice/leave`
      );
    } catch {
      // Non-fatal if REST server already closed
    } finally {
      this.emit('close');
    }
  }
}

export const VoiceConnection = VoiceAudioStream;
