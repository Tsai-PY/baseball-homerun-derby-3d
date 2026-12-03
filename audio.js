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

      // Pre-build 4.0s stereo noise buffer for huge stadium crowd roar & applause
      const len = Math.floor(this.ctx.sampleRate * 4.0);
      this.noiseBuffer = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = this.noiseBuffer.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          // Pink-tilted noise sounds far more natural for human crowd voices
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.22) * 1.4));
        }
      }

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

  /** Rising crowd "OHHH!" anticipation swell right off the bat on crushed hits */
  playNoDoubterGasp() {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(480, now);
    formant.frequency.exponentialRampToValueAtTime(1050, now + 0.95);
    formant.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

    src.connect(formant);
    formant.connect(g);
    g.connect(this.sfxGain);
    if (this.reverbSend) g.connect(this.reverbSend);
    src.start(now, Math.random() * 0.5, 1.2);
  }

  /** Full-stadium 40,000-fan Home Run eruption: vocal roar + applause + whistles + foghorn + fireworks! */
  playHomeRunCheer(isMonster = false) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = isMonster ? 3.8 : 3.2;

    const cheerBus = this.ctx.createGain();
    cheerBus.gain.value = isMonster ? 1.12 : 0.96;
    cheerBus.connect(this.sfxGain);
    if (this.reverbSend) cheerBus.connect(this.reverbSend);

    // LAYER 1: Wide stereo 3-formant human crowd roar ("YEAAAH!! / WOOO!!")
    const formants = [
      { f0: 460,  f1: 580,  q: 1.4, vol: 0.42 }, // Chest roar warmth
      { f0: 1050, f1: 1320, q: 1.8, vol: 0.48 }, // Vocal "AH/YEAH" core
      { f0: 2250, f1: 2650, q: 1.6, vol: 0.24 }, // Excited stadium brilliance
    ];
    formants.forEach((fm, idx) => {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(fm.f0, now);
      bp.frequency.exponentialRampToValueAtTime(fm.f1, now + 0.45);
      bp.frequency.exponentialRampToValueAtTime(fm.f0 * 0.92, now + dur);
      bp.Q.value = fm.q;

      // Subtle organic crowd swell modulation
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 2.6 + idx * 1.1;
      lfoGain.gain.value = fm.vol * 0.14;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(fm.vol, now + 0.18);
      g.gain.setValueAtTime(fm.vol * 0.95, now + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);

      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);

      src.connect(bp);
      bp.connect(g);
      g.connect(cheerBus);

      src.start(now, idx * 0.15, dur + 0.05);
      lfo.start(now);
      lfo.stop(now + dur + 0.05);
    });

    // LAYER 2: Dense Stadium Applause / Clapping Cascade
    const clapCount = isMonster ? 34 : 26;
    for (let i = 0; i < clapCount; i++) {
      const delay = 0.08 + (i / clapCount) * (dur * 0.78) + Math.random() * 0.08;
      const clapSrc = this.ctx.createBufferSource();
      clapSrc.buffer = this.crackImpulseBuffer;
      const clapBp = this.ctx.createBiquadFilter();
      clapBp.type = 'bandpass';
      clapBp.frequency.value = 1500 + Math.random() * 1900;
      clapBp.Q.value = 1.4;
      const cg = this.ctx.createGain();
      const peak = (0.12 + Math.random() * 0.14) * (1 - (delay / dur) * 0.55);
      cg.gain.setValueAtTime(peak, now + delay);
      cg.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.042);
      clapSrc.connect(clapBp);
      clapBp.connect(cg);
      cg.connect(cheerBus);
      clapSrc.start(now + delay);
    }

    // LAYER 3: Excited Fan Whistles & "WOO!" Cheers
    const whistleCount = isMonster ? 5 : 3;
    for (let i = 0; i < whistleCount; i++) {
      const t0 = now + 0.18 + i * 0.32 + Math.random() * 0.15;
      const baseF = 1650 + Math.random() * 750;
      const osc = this.ctx.createOscillator();
      const wg = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseF * 0.85, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.18, t0 + 0.14);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.96, t0 + 0.36);
      wg.gain.setValueAtTime(0.0001, t0);
      wg.gain.linearRampToValueAtTime(0.045, t0 + 0.05);
      wg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
      osc.connect(wg);
      wg.connect(cheerBus);
      osc.start(t0);
      osc.stop(t0 + 0.4);
    }

    // LAYER 4: Ballpark Home Run Foghorn & Victory Triad
    [130.81, 196.0, 261.63, 392.0].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + 0.03 * i);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(0.001, now + 0.03 * i);
      g.gain.linearRampToValueAtTime(i < 2 ? 0.12 : 0.08, now + 0.03 * i + 0.06);
      g.gain.setValueAtTime(i < 2 ? 0.1 : 0.07, now + 0.65);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      osc.connect(lp);
      lp.connect(g);
      g.connect(cheerBus);
      osc.start(now + 0.03 * i);
      osc.stop(now + 1.2);
    });

    // LAYER 5: Outfield Celebration Firework Booms
    const booms = isMonster ? [0.35, 0.85, 1.45] : [0.4, 1.05];
    booms.forEach((delay) => {
      const t0 = now + delay;
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(88, t0);
      sub.frequency.exponentialRampToValueAtTime(32, t0 + 0.28);
      sg.gain.setValueAtTime(0.26, t0);
      sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
      sub.connect(sg);
      sg.connect(cheerBus);
      sub.start(t0);
      sub.stop(t0 + 0.34);
    });
  }

  playSafeOutChime(isGood = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isGood ? [587.33, 880.0] : [311.13, 233.08];
    notes.forEach((f, idx) => {
      this._organNote(f, now + idx * 0.09, 0.2, 0.22);
    });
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
