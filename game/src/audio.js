// Sound, synthesised in the browser with WebAudio — no audio files, no
// network. Engine hum follows speed, the tyres hiss on a drift, and the
// start lights beep. Everything is guarded: if audio is unavailable the game
// simply runs silent.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
    this.muted = false;
    this.ready = false;
  }

  // Call from a user gesture (click / key press). Never auto-starts.
  ensure() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();

      // Skid: looped filtered noise.
      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1200;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(this.skidGain);
      this.skidGain.connect(this.ctx.destination);
      noise.start();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  setEngine(speedPx, racing) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + Math.abs(speedPx) * 0.32;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 : 0.02, t, 0.1);
  }

  setSkid(drifting) {
    if (!this.ready || this.muted) return;
    this.skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, this.ctx.currentTime, 0.06);
  }

  beep(freq, dur = 0.12) {
    if (!this.ready || this.muted) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + dur);
    } catch {
      // silent
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ready) {
      this.engineGain.gain.value = 0;
      this.skidGain.gain.value = 0;
    }
    return this.muted;
  }
}
