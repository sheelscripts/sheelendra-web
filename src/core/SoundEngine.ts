export type SoundVariant = 'default' | 'theme' | 'nav' | 'key';

/**
 * Encapsulated Web Audio synthesizer providing subtle tactile feedback.
 */
export class SoundEngine {
  private audioCtx: AudioContext | null = null;
  private clickBuffer: AudioBuffer | null = null;

  public play(variant: SoundVariant = 'default'): void {
    if (typeof window === 'undefined') {
      return;
    }

    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtor) {
      return;
    }

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor({ latencyHint: 'interactive' });
      }

      if (this.audioCtx.state !== 'running') {
        this.audioCtx.resume().catch(() => {});
      }

      if (!this.clickBuffer) {
        this.clickBuffer = this.buildClickBuffer(this.audioCtx);
      }

      const source = this.audioCtx.createBufferSource();
      source.buffer = this.clickBuffer;
      source.playbackRate.value = this.getPlaybackRate(variant) * (0.97 + Math.random() * 0.06);
      source.connect(this.audioCtx.destination);
      source.start();
    } catch {
      /* Skip audio cleanly if blocked by browser policy. */
    }
  }

  private getPlaybackRate(variant: SoundVariant): number {
    switch (variant) {
      case 'theme':
        return 1.14;
      case 'key':
        return 1.24;
      case 'nav':
        return 1.0;
      default:
        return 1.06;
    }
  }

  private buildClickBuffer(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.ceil(rate * 0.026);
    const buffer = ctx.createBuffer(1, length, rate);
    const samples = buffer.getChannelData(0);

    let noise = 0;

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      noise += 0.32 * (Math.random() * 2 - 1 - noise);

      const tap = Math.sin(2 * Math.PI * 690 * t) * Math.exp(-310 * t);
      const contact = noise * Math.exp(-570 * t);
      samples[i] = Math.min(1, t / 0.0004) * (0.018 * tap + 0.01 * contact);
    }

    return buffer;
  }
}
