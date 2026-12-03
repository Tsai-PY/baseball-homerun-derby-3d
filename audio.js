// Dual-layer Web Audio engine:
// 1) Upbeat ballpark organ BGM
// 2) Physically modeled realistic baseball foley SFX:
//    - Authentic maple wood bat "CRACK!" (real bending/barrel modal frequencies + leather transient)
//    - Authentic alloy/mecha bat "CRACK-PING!" for Gundam (hoop-mode metallic overtones)
//    - Stadium open-air ConvolverNode slapback & bowl reverb
//    - Realistic pitch whoosh, bat swing whoosh, catcher's leather mitt "POP!", crowd roar & horn
// Strict pre-gesture silence + master dynamics compressor to prevent clipping.

export class StadiumAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.reverbSend = null;
    this.muted = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.noiseBuffer = null;
    this.crackImpulseBuffer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 10;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.78;
      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.17;
      this.bgmGain.connect(comp);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(comp);

      // Open-air baseball stadium slapback + diffuse bowl reverb
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this._buildStadiumIR(this.ctx.sampleRate, 0.72);
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'bandpass';
      reverbFilter.frequency.value = 1350;
      reverbFilter.Q.value = 0.55;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.42;
      this.reverbSend.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(comp);

      // Pre-build 1.6s white noise buffer for crowd roar & foley
      const len = Math.floor(this.ctx.sampleRate * 1.6);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // Pre-build ultra-crisp 65ms shaped impulse burst for realistic leather-on-wood transient
      const cLen = Math.floor(this.ctx.sampleRate * 0.065);
      this.crackImpulseBuffer = this.ctx.createBuffer(1, cLen, this.ctx.sampleRate);
      const cData = this.crackImpulseBuffer.getChannelData(0);
      for (let i = 0; i < cLen; i++) {
        const t = i / this.ctx.sampleRate;
        // Double-peak compression spike (ball compresses & rebounds in ~0.9ms)
        const env = Math.exp(-t * 155) + 0.55 * Math.exp(-Math.pow((t - 0.0018) * 900, 2));
        cData[i] = (Math.random() * 2 - 1) * env;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _buildStadiumIR(sampleRate, durationSec) {
    const length = Math.floor(sampleRate * durationSec);
    const ir = this.ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const buf = ir.getChannelData(ch);
      // Early dugout / backstop reflection taps (~28ms, ~56ms, ~95ms)
      const taps = [
        [0.028 + ch * 0.004, 0.45],
        [0.058 + ch * 0.006, 0.30],
        [0.096 - ch * 0.005, 0.20],
        [0.145 + ch * 0.008, 0.14],
      ];
      for (const [sec, amp] of taps) {
        const idx = Math.floor(sec * sampleRate);
        if (idx < length) buf[idx] += amp;
      }
      // Diffuse open-air bowl decay
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const env = Math.pow(1 - t / durationSec, 2.4) * (t < 0.015 ? t / 0.015 : 1);
        buf[i] += (Math.random() * 2 - 1) * env * 0.24;
      }
    }
    return ir;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.78, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  startBgm() {
    if (!this.unlock() || this.bgmTimer) return;
    const melody = [
      523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
      587.33, 0, 659.25, 783.99, 659.25, 0, 523.25, 0,
      698.46, 0, 880.0, 1046.5, 880.0, 0, 783.99, 659.25,
      587.33, 659.25, 783.99, 0, 523.25, 0, 0, 0,
    ];
    const bass = [130.81, 196.0, 130.81, 196.0, 174.61, 220.0, 196.0, 146.83];

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
      const now = this.ctx.currentTime;
      const idx = this.bgmStep % melody.length;
      const freq = melody[idx];
      if (freq > 0) this._organNote(freq, now, 0.16, 0.15);
      if (this.bgmStep % 4 === 0) {
        const bf = bass[(this.bgmStep / 4) % bass.length];
        this._organNote(bf, now, 0.34, 0.18);
      }
      this.bgmStep++;
    }, 185);
  }

  stopBgm() {
    if (this.bgmTimer) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _organNote(freq, start, dur, vol) {
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    osc2.frequency.setValueAtTime(freq * 2, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g);
    osc2.connect(g);
    g.connect(this.bgmGain);
    osc.start(start);
    osc2.start(start);
    osc.stop(start + dur + 0.02);
    osc2.stop(start + dur + 0.02);
  }

  playPitchWhoosh() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1650, now + 0.16);
    filter.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.21);
  }

  playSwingMiss() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.17);
    filter.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.21);
  }

  playCatcherMittPop() {
    if (!this.ctx || this.muted || !this.crackImpulseBuffer) return;
    const now = this.ctx.currentTime;
    // Heavy leather pocket slap
    const src = this.ctx.createBufferSource();
    src.buffer = this.crackImpulseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 720;
    lp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.065);
    og.gain.setValueAtTime(0.45, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /**
   * Physically modeled realistic baseball bat-on-ball impact!
   * @param {number} quality 0..1 hit quality (0.8+ = barreled sweet-spot Home Run CRACK!)
   * @param {'wood'|'metal'} batType 'wood' for OWL Kid maple bat, 'metal' for Gundam alloy bat
   */
  playBatCrack(quality = 0.9, batType = 'wood') {
    if (!this.ctx || this.muted || !this.crackImpulseBuffer) return;
    const now = this.ctx.currentTime;
    const q = Math.max(0.2, Math.min(1.0, quality));
    const gainScale = 0.65 + q * 0.55;
    const pitchJitter = 0.97 + Math.random() * 0.06;

    // Shared crack bus -> dry sfx + stadium open-air reverb!
    const crackBus = this.ctx.createGain();
    crackBus.gain.value = gainScale;
    crackBus.connect(this.sfxGain);
    if (this.reverbSend) crackBus.connect(this.reverbSend);

    // LAYER 1: Ultra-sharp leather-on-barrel compression snap (0–18ms)
    const snapSrc = this.ctx.createBufferSource();
    snapSrc.buffer = this.crackImpulseBuffer;
    const snapHp = this.ctx.createBiquadFilter();
    snapHp.type = 'highpass';
    snapHp.frequency.value = q > 0.65 ? 2100 : 1200;
    const snapPeak = this.ctx.createBiquadFilter();
    snapPeak.type = 'peaking';
    snapPeak.frequency.value = 3600 * pitchJitter;
    snapPeak.Q.value = 1.8;
    snapPeak.gain.value = 9 + q * 5;
    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(1.15, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    snapSrc.connect(snapHp);
    snapHp.connect(snapPeak);
    snapPeak.connect(snapGain);
    snapGain.connect(crackBus);
    snapSrc.start(now);

    // LAYER 2: Mid-high woody/barrel "CRACK!" body (bandpass noise burst, 1100–2800 Hz)
    const bodySrc = this.ctx.createBufferSource();
    bodySrc.buffer = this.crackImpulseBuffer;
    const bodyBp = this.ctx.createBiquadFilter();
    bodyBp.type = 'bandpass';
    bodyBp.frequency.value = (1550 + q * 750) * pitchJitter;
    bodyBp.Q.value = 2.4;
    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(0.95, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
    bodySrc.connect(bodyBp);
    bodyBp.connect(bodyGain);
    bodyGain.connect(crackBus);
    bodySrc.start(now);

    // LAYER 3: Deep ball-compression sub-punch (felt thump 145Hz -> 68Hz)
    const thump = this.ctx.createOscillator();
    const thumpG = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime((165 + q * 40) * pitchJitter, now);
    thump.frequency.exponentialRampToValueAtTime(64, now + 0.052);
    thumpG.gain.setValueAtTime(0.55 * (0.6 + q * 0.5), now);
    thumpG.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    thump.connect(thumpG);
    thumpG.connect(crackBus);
    thump.start(now);
    thump.stop(now + 0.07);

    // LAYER 4: Authentic Maple Wood Modal Resonances (or Alloy Hoop-Mode Ping!)
    if (batType === 'metal') {
      // Realistic alloy/mecha bat: crisp hardwood-like crack + bright metallic hoop ping!
      const metalModes = [
        { freq: 620,  amp: 0.24, decay: 0.055 },
        { freq: 1480, amp: 0.28, decay: 0.075 },
        { freq: 2340, amp: 0.34 * q, decay: 0.165 }, // signature alloy "PING" hoop mode 1
        { freq: 2710, amp: 0.22 * q, decay: 0.145 }, // signature alloy "PING" hoop mode 2
      ];
      metalModes.forEach((m) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(m.freq * pitchJitter, now);
        g.gain.setValueAtTime(m.amp, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + m.decay);
        osc.connect(g);
        g.connect(crackBus);
        osc.start(now);
        osc.stop(now + m.decay + 0.02);
      });
    } else {
      // Authentic MLB Maple Wood Bat modal resonances (sweet-spot CRACK!)
      const woodModes = [
        { freq: 182,  amp: 0.28, decay: 0.045 }, // 1st bending mode
        { freq: 585,  amp: 0.34, decay: 0.038 }, // 2nd bending mode (wood knock)
        { freq: 1260, amp: 0.36 * (0.5 + q * 0.5), decay: 0.032 }, // 3rd bending mode (wood snap)
        { freq: 2280, amp: 0.32 * q, decay: 0.026 }, // sweet-spot maple crack brilliance
      ];
      woodModes.forEach((m) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(m.freq * pitchJitter, now);
        osc.frequency.exponentialRampToValueAtTime(m.freq * pitchJitter * 0.92, now + m.decay);
        g.gain.setValueAtTime(m.amp, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + m.decay);
        osc.connect(g);
        g.connect(crackBus);
        osc.start(now);
        osc.stop(now + m.decay + 0.015);
      });
    }
  }

  playHomeRunCheer() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Stadium horn triad
    [392, 493.88, 587.33].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.13, now + i * 0.06 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.06);
      osc.stop(now + 0.95);
    });

    // Crowd roar swell
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(850, now);
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.55);
  }

  playVictoryFanfare() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._organNote(f, now + idx * 0.11, 0.35, 0.28);
    });
  }
}
