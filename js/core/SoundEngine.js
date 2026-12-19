/**
 * Synthesises a short tactile click with Web Audio. The audio context is
 * created lazily on first use, since browsers only allow it after a gesture.
 */
export class SoundEngine {
  static #RATES = { default: 1.06, theme: 1.14, nav: 1.0, key: 1.24 };

  #context = null;
  #click = null;

  /** @param {'default' | 'theme' | 'nav' | 'key'} [variant] */
  play(variant = 'default') {
    try {
      this.#context ??= new AudioContext({ latencyHint: 'interactive' });
      this.#click ??= SoundEngine.#buildClick(this.#context);

      if (this.#context.state !== 'running') {
        this.#context.resume().catch(() => {});
      }

      const source = this.#context.createBufferSource();
      source.buffer = this.#click;
      source.playbackRate.value = SoundEngine.#RATES[variant] * (0.97 + Math.random() * 0.06);
      source.connect(this.#context.destination);
      source.start();
    } catch {
      // Audio is a nicety; skip it when the browser blocks or lacks Web Audio.
    }
  }

  static #buildClick(context) {
    const rate = context.sampleRate;
    const length = Math.ceil(rate * 0.026);
    const buffer = context.createBuffer(1, length, rate);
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
