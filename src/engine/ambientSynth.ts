export class AmbientShowAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private active = false;

  start() {
    if (this.active) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.setValueAtTime(0.001, this.ctx.currentTime);
    this.master.gain.exponentialRampToValueAtTime(0.18, this.ctx.currentTime + 1.5);
    this.master.connect(this.ctx.destination);
    this.active = true;
    this.step = 0;

    // Gentle cinematic night-sky chord progression (Dm9 - Bbmaj7 - Fmaj7 - Csus4)
    const chords = [
      [146.83, 220.0, 261.63, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [174.61, 261.63, 329.63, 440.0],
      [130.81, 196.0, 261.63, 349.23],
    ];

    const triggerChord = () => {
      if (!this.ctx || !this.master || !this.active) return;
      const now = this.ctx.currentTime;
      const notes = chords[this.step % chords.length];
      this.step++;

      for (const freq of notes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(950, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.9);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        osc.start(now);
        osc.stop(now + 4.0);
      }
    };

    triggerChord();
    this.timer = window.setInterval(triggerChord, 3400);
  }

  stop() {
    this.active = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
    }
  }
}
