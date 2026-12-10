import { parentPort } from 'node:worker_threads';

interface WorkerAudioMessage {
  type: 'process';
  trackId: string;
  samples: ArrayBuffer;
}

if (parentPort) {
  parentPort.on('message', (msg: WorkerAudioMessage) => {
    if (!msg || msg.type !== 'process' || !msg.samples) return;
    const pcm = Buffer.from(msg.samples);
    // Perform off-main-thread PCM validation / gain normalization if needed
    const copy = new Uint8Array(pcm.byteLength);
    copy.set(pcm);
    parentPort?.postMessage(
      {
        type: 'processed',
        trackId: msg.trackId,
        samples: copy.buffer,
      },
      [copy.buffer]
    );
  });
}
