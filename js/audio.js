/**
 * "Silent Night" as a fragile music box, synthesised in the browser.
 * No audio files, no autoplay: the context is only created after a gesture.
 */
const NOTE = {
  G2: 43, A2: 45, B2: 47, C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59,
  C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71,
  C5: 72, D5: 74, E5: 76, F5: 77, G5: 79,
  E6: 88, G6: 91, B6: 95, E7: 100,
};

const MELODY = [
  [NOTE.G4, 2], [NOTE.A4, 1], [NOTE.G4, 2], [NOTE.E4, 3],
  [NOTE.G4, 2], [NOTE.A4, 1], [NOTE.G4, 2], [NOTE.E4, 3],
  [NOTE.D5, 2], [NOTE.D5, 1], [NOTE.B4, 3],
  [NOTE.C5, 2], [NOTE.C5, 1], [NOTE.G4, 3],
  [NOTE.A4, 2], [NOTE.A4, 1], [NOTE.C5, 2], [NOTE.B4, 1], [NOTE.A4, 3],
  [NOTE.G4, 2], [NOTE.A4, 1], [NOTE.G4, 2], [NOTE.E4, 3],
  [NOTE.D5, 2], [NOTE.D5, 1], [NOTE.F5, 2], [NOTE.D5, 1], [NOTE.B4, 3],
  [NOTE.C5, 2], [NOTE.E5, 1], [NOTE.C5, 2], [NOTE.A4, 3],
  [NOTE.A4, 2], [NOTE.A4, 1], [NOTE.C5, 2], [NOTE.B4, 1], [NOTE.A4, 3],
  [NOTE.G4, 2], [NOTE.A4, 1], [NOTE.G4, 2], [NOTE.E4, 3],
  [NOTE.D5, 2], [NOTE.D5, 1], [NOTE.F5, 2], [NOTE.D5, 1], [NOTE.B4, 3],
  [NOTE.C5, 2], [NOTE.E5, 1], [NOTE.C5, 2], [NOTE.A4, 3],
];

const BARS = [
  [NOTE.C3, NOTE.G3, NOTE.B3, NOTE.E4],
  [NOTE.G2, NOTE.D3, NOTE.G3, NOTE.B3],
  [NOTE.A2, NOTE.E3, NOTE.G3, NOTE.C4],
  [NOTE.F3, NOTE.C4, NOTE.E4, NOTE.A4],
  [NOTE.C3, NOTE.G3, NOTE.B3, NOTE.E4],
  [NOTE.G2, NOTE.D3, NOTE.G3, NOTE.B3],
  [NOTE.D3, NOTE.A3, NOTE.C4, NOTE.F4],
  [NOTE.C3, NOTE.G3, NOTE.B3, NOTE.E4],
  [NOTE.A2, NOTE.E3, NOTE.G3, NOTE.C4],
  [NOTE.G2, NOTE.D3, NOTE.G3, NOTE.B3],
  [NOTE.D3, NOTE.A3, NOTE.C4, NOTE.F4],
  [NOTE.C3, NOTE.G3, NOTE.B3, NOTE.E4],
];

const midiToHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

export class ChristmasAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.ready = false;
    this.timer = null;
    this.step = 0;
    this.absoluteBeat = 0;
    this.nextNoteTime = 0;
    this.bpm = 84;
    this.beat = 60 / this.bpm;
    this.volume = 0.6;
  }

  async _ensure() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('Web Audio is not supported');
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(this.ctx.destination);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -22;
    this.compressor.knee.value = 26;
    this.compressor.ratio.value = 2.2;
    this.compressor.attack.value = 0.02;
    this.compressor.release.value = 0.35;
    this.compressor.connect(this.master);

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 7800;
    this.filter.Q.value = 0.35;
    this.filter.connect(this.compressor);

    this.dry = this.ctx.createGain();
    this.dry.gain.value = 0.8;
    this.dry.connect(this.filter);

    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._impulse(3.2, 2.5);
    this.wet = this.ctx.createGain();
    this.wet.gain.value = 0.42;
    this.reverb.connect(this.wet);
    this.wet.connect(this.filter);

    this.input = this.ctx.createGain();
    this.input.gain.value = 0.72;
    this.input.connect(this.dry);
    this.input.connect(this.reverb);

    this.ready = true;
  }

  _impulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const buffer = this.ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (1 - t * 0.2);
      }
    }
    return buffer;
  }

  _connectPan(node, pan) {
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      node.connect(panner);
      panner.connect(this.input);
    } else {
      node.connect(this.input);
    }
  }

  _bell(midi, time, duration, velocity = 1) {
    const freq = midiToHz(midi);
    const gain = this.ctx.createGain();
    const t = Math.max(time, this.ctx.currentTime);
    const peak = 0.032 * velocity;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.00001, t + Math.max(0.35, duration * 1.65));
    this._connectPan(gain, (Math.random() - 0.5) * 0.75);

    const fundamental = this.ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.value = freq;
    fundamental.detune.value = (Math.random() - 0.5) * 4;
    fundamental.connect(gain);

    const shimmer = this.ctx.createGain();
    shimmer.gain.value = 0.16;
    const overtone = this.ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.value = freq * 2.004;
    overtone.connect(shimmer);
    shimmer.connect(gain);

    const glass = this.ctx.createGain();
    glass.gain.value = 0.045;
    const overtone2 = this.ctx.createOscillator();
    overtone2.type = 'triangle';
    overtone2.frequency.value = freq * 3.98;
    overtone2.connect(glass);
    glass.connect(gain);

    fundamental.start(t);
    overtone.start(t);
    overtone2.start(t);
    fundamental.stop(t + duration * 2.1 + 0.8);
    overtone.stop(t + duration * 1.4 + 0.6);
    overtone2.stop(t + 0.9);
  }

  _pad(midis, time, duration) {
    const t = Math.max(time, this.ctx.currentTime);
    for (const midi of midis) {
      const freq = midiToHz(midi);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.011, t + 1.1);
      gain.gain.setValueAtTime(0.011, t + Math.max(1.2, duration * 0.55));
      gain.gain.exponentialRampToValueAtTime(0.00001, t + duration + 1.8);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 640;
      filter.connect(gain);

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = -4;
      osc.connect(filter);

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = freq * 1.004;
      osc2.detune.value = 5;
      osc2.connect(filter);

      this._connectPan(gain, (Math.random() - 0.5) * 0.5);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + duration + 2.1);
      osc2.stop(t + duration + 2.1);
    }
  }

  _schedule() {
    if (!this.enabled || !this.ctx) return;
    const lookAhead = 0.55;
    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      const [midi, beats] = MELODY[this.step % MELODY.length];
      const duration = beats * this.beat;
      this._bell(midi, this.nextNoteTime, duration, 0.85 + Math.random() * 0.22);
      this._bell(midi + 12, this.nextNoteTime + 0.012, duration * 0.7, 0.13);
      // Delay a graceful high echo, like a music box in a stairwell.
      this._bell(midi + 12, this.nextNoteTime + this.beat * 1.5, duration * 0.7, 0.09);

      const absoluteBeat = this.absoluteBeat;
      if (Math.abs(absoluteBeat % 12) < 0.001) {
        const bar = BARS[Math.floor(absoluteBeat / 12) % BARS.length];
        this._pad(bar, this.nextNoteTime, this.beat * 12);
      }
      // A sparse high arpeggio, every third beat.
      if (this.step % 3 === 0) {
        const barIndex = Math.floor(absoluteBeat / 12) % BARS.length;
        const chord = BARS[barIndex];
        const note = chord[((this.step / 3) | 0) % chord.length] + 24;
        this._bell(note, this.nextNoteTime + this.beat * 1.9, this.beat * 1.2, 0.11);
      }

      this.nextNoteTime += duration;
      this.absoluteBeat += beats;
      this.step++;
    }
  }

  async start() {
    await this._ensure();
    await this.ctx.resume();
    this.enabled = true;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.step = 0;
    this.absoluteBeat = 0;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.master.gain.exponentialRampToValueAtTime(this.volume, this.ctx.currentTime + 1.4);
    clearInterval(this.timer);
    this.timer = setInterval(() => this._schedule(), 80);
    this._schedule();
    return true;
  }

  stop() {
    this.enabled = false;
    clearInterval(this.timer);
    this.timer = null;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    }
  }

  async toggle() {
    if (this.enabled) {
      this.stop();
      return false;
    }
    await this.start();
    return true;
  }

  chime(strength = 1) {
    if (!this.ctx || !this.enabled) return;
    const notes = [NOTE.E6, NOTE.G6, NOTE.B6];
    const t = this.ctx.currentTime + 0.02;
    notes.forEach((note, i) => {
      this._bell(note, t + i * 0.055, 0.4, 0.17 * strength);
      this._bell(note + 12, t + i * 0.055, 0.3, 0.04 * strength);
    });
  }

  async suspend() {
    if (this.ctx && this.enabled && this.ctx.state === 'running') await this.ctx.suspend();
  }

  async resume() {
    if (this.ctx && this.enabled && this.ctx.state === 'suspended') await this.ctx.resume();
  }
}
