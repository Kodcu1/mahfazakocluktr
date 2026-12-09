export type AmbientSoundType =
  | 'none'
  | 'lofi'
  | 'rain'
  | 'fireplace'
  | 'library'
  | 'cafe'
  | 'nature'
  | 'white_noise';

export const AMBIENT_SOUND_OPTIONS: Array<{ id: AmbientSoundType; label: string }> = [
  { id: 'none', label: 'Sessiz' },
  { id: 'lofi', label: 'Lo-fi' },
  { id: 'rain', label: 'Yağmur' },
  { id: 'fireplace', label: 'Şömine' },
  { id: 'library', label: 'Kütüphane' },
  { id: 'cafe', label: 'Kafe Ambiyansı' },
  { id: 'nature', label: 'Doğa Sesleri' },
  { id: 'white_noise', label: 'Beyaz Gürültü' },
];

class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stopCallbacks: Array<() => void> = [];
  private activeType: AmbientSoundType = 'none';
  private volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public getActiveType(): AmbientSoundType {
    return this.activeType;
  }

  public stop() {
    this.stopCallbacks.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    });
    this.stopCallbacks = [];
    this.activeType = 'none';
  }

  public play(type: AmbientSoundType): boolean {
    this.stop();
    if (type === 'none') {
      return true;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return false;
    }

    this.activeType = type;

    if (type === 'rain') {
      this.startRain(ctx, this.masterGain);
    } else if (type === 'cafe') {
      this.startCafe(ctx, this.masterGain);
    } else if (type === 'lofi') {
      this.startLofi(ctx, this.masterGain);
    } else if (type === 'fireplace') {
      this.startFireplace(ctx, this.masterGain);
    } else if (type === 'library') {
      this.startLibrary(ctx, this.masterGain);
    } else if (type === 'nature') {
      this.startNature(ctx, this.masterGain);
    } else if (type === 'white_noise') {
      this.startWhiteNoise(ctx, this.masterGain);
    }

    return true;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
    const bufferSize = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
    const bufferSize = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * 0.25;
    }
    return buffer;
  }

  private startRain(ctx: AudioContext, dest: GainNode) {
    const source = ctx.createBufferSource();
    source.buffer = this.createPinkNoiseBuffer(ctx, 5);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.55;

    const gain = ctx.createGain();
    gain.gain.value = 0.78;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.12;
    lfoGain.gain.value = 240;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    source.start();
    lfo.start();

    this.stopCallbacks.push(() => {
      source.stop();
      lfo.stop();
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    });
  }

  private startFireplace(ctx: AudioContext, dest: GainNode) {
    // Warm hearth rumble
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.createPinkNoiseBuffer(ctx, 5);
    rumble.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 260;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.85;

    rumble.connect(lowpass);
    lowpass.connect(rumbleGain);
    rumbleGain.connect(dest);
    rumble.start();

    // Organic gentle crackles
    const crackleBuffer = this.createWhiteNoiseBuffer(ctx, 1);
    const crackleInterval = window.setInterval(() => {
      if (this.activeType !== 'fireplace') return;
      if (Math.random() < 0.45) {
        const now = ctx.currentTime;
        const pop = ctx.createBufferSource();
        pop.buffer = crackleBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800 + Math.random() * 2200;
        bp.Q.value = 3.5;

        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, now);
        pg.gain.exponentialRampToValueAtTime(0.28 + Math.random() * 0.25, now + 0.01);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

        pop.connect(bp);
        bp.connect(pg);
        pg.connect(dest);
        pop.start(now);
        pop.stop(now + 0.08);
      }
    }, 180);

    this.stopCallbacks.push(() => {
      window.clearInterval(crackleInterval);
      rumble.stop();
      rumble.disconnect();
      lowpass.disconnect();
      rumbleGain.disconnect();
    });
  }

  private startLibrary(ctx: AudioContext, dest: GainNode) {
    // Ultra-calm room tone + soft air hush
    const source = ctx.createBufferSource();
    source.buffer = this.createPinkNoiseBuffer(ctx, 6);
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 320;

    const gain = ctx.createGain();
    gain.gain.value = 0.55;

    source.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(dest);
    source.start();

    this.stopCallbacks.push(() => {
      source.stop();
      source.disconnect();
      lowpass.disconnect();
      gain.disconnect();
    });
  }

  private startCafe(ctx: AudioContext, dest: GainNode) {
    const source = ctx.createBufferSource();
    source.buffer = this.createPinkNoiseBuffer(ctx, 6);
    source.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 540;
    bandpass.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.85;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.28;
    lfoGain.gain.value = 0.2;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);

    source.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(dest);

    source.start();
    lfo.start();

    this.stopCallbacks.push(() => {
      source.stop();
      lfo.stop();
      source.disconnect();
      bandpass.disconnect();
      gain.disconnect();
    });
  }

  private startNature(ctx: AudioContext, dest: GainNode) {
    // Soft breeze
    const breeze = ctx.createBufferSource();
    breeze.buffer = this.createPinkNoiseBuffer(ctx, 5);
    breeze.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 720;
    filter.Q.value = 0.9;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.45;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.1;
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    breeze.connect(filter);
    filter.connect(breezeGain);
    breezeGain.connect(dest);
    breeze.start();
    lfo.start();

    // Gentle distant bird chirps
    const chirpInterval = window.setInterval(() => {
      if (this.activeType !== 'nature') return;
      if (Math.random() < 0.55) {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const cg = ctx.createGain();
        const base = 1850 + Math.random() * 900;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.09);
        osc.frequency.exponentialRampToValueAtTime(base * 0.95, now + 0.18);

        cg.gain.setValueAtTime(0.001, now);
        cg.gain.linearRampToValueAtTime(0.08, now + 0.03);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        osc.connect(cg);
        cg.connect(dest);
        osc.start(now);
        osc.stop(now + 0.24);
      }
    }, 2400);

    this.stopCallbacks.push(() => {
      window.clearInterval(chirpInterval);
      breeze.stop();
      lfo.stop();
      breeze.disconnect();
      filter.disconnect();
      breezeGain.disconnect();
    });
  }

  private startWhiteNoise(ctx: AudioContext, dest: GainNode) {
    const source = ctx.createBufferSource();
    source.buffer = this.createWhiteNoiseBuffer(ctx, 4);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;

    const gain = ctx.createGain();
    gain.gain.value = 0.42;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start();

    this.stopCallbacks.push(() => {
      source.stop();
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    });
  }

  private startLofi(ctx: AudioContext, dest: GainNode) {
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 780;

    const chordGain = ctx.createGain();
    chordGain.gain.value = 0.16;

    filter.connect(chordGain);
    chordGain.connect(dest);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.createPinkNoiseBuffer(ctx, 4);
    noiseSrc.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 420;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.12;
    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(dest);
    noiseSrc.start();

    let step = 0;
    const activeOscs: OscillatorNode[] = [];

    const playNextChord = () => {
      const now = ctx.currentTime;
      const notes = chords[step % chords.length];
      step += 1;

      notes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const noteGain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);

        noteGain.gain.setValueAtTime(0.001, now);
        noteGain.gain.linearRampToValueAtTime(0.22, now + 0.45);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + 3.4);

        osc.connect(noteGain);
        noteGain.connect(filter);
        osc.start(now);
        osc.stop(now + 3.5);
        activeOscs.push(osc);
      });
    };

    playNextChord();
    const interval = window.setInterval(playNextChord, 3500);

    this.stopCallbacks.push(() => {
      window.clearInterval(interval);
      noiseSrc.stop();
      noiseSrc.disconnect();
      chordGain.disconnect();
      activeOscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // already stopped
        }
      });
    });
  }

  public playCompletionChime() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.linearRampToValueAtTime(0.25, now + idx * 0.12 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.7);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.75);
    });
  }
}

export const focusAudioEngine = new FocusAudioEngine();
