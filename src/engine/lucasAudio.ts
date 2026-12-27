class LucasAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private beepBuf: AudioBuffer | null = null;
  private runBuf: AudioBuffer | null = null;
  private runLoopPoints: { start: number; end: number } | null = null;
  private runSource: AudioBufferSourceNode | null = null;
  private runGain: GainNode | null = null;
  private muted = false;
  private volume = 0.8;
  private preloadStarted = false;

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.preloadStarted) {
      this.preloadStarted = true;
      void this.preload();
    }
    return this.ctx;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private async preload() {
    await Promise.all([this.loadBeep(), this.loadRun()]);
  }

  private async loadBeep(): Promise<AudioBuffer | null> {
    if (this.beepBuf) return this.beepBuf;
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      const res = await fetch('./sounds/beep.wav');
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      this.beepBuf = await ctx.decodeAudioData(ab);
      return this.beepBuf;
    } catch {
      return null;
    }
  }

  private async loadRun(): Promise<AudioBuffer | null> {
    if (this.runBuf) return this.runBuf;
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      const res = await fetch('./sounds/run.wav');
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab);
      this.runBuf = buf;
      // Compute clean zero-crossing seamless loop boundaries inside the 3.509s recording
      const sr = buf.sampleRate;
      const ch = buf.getChannelData(0);
      // 3.509s at 102 BPM = 5.965 strokes; loop an exact integer number of strokes (5 strokes = 2.941s)
      const strokeSec = 60 / 102;
      let startIdx = Math.floor(sr * 0.12);
      while (startIdx < ch.length - 10 && !(ch[startIdx - 1] <= 0 && ch[startIdx] > 0)) startIdx++;
      let endIdx = Math.min(ch.length - 16, startIdx + Math.round(sr * strokeSec * 5));
      while (endIdx > startIdx + sr && !(ch[endIdx - 1] <= 0 && ch[endIdx] > 0)) endIdx--;
      this.runLoopPoints = { start: startIdx / sr, end: endIdx / sr };
      return buf;
    } catch {
      return null;
    }
  }

  /**
   * Authentic recorded LUCAS beep.wav — warmed & level-matched!
   * Raw beep.wav peaks at 2350 Hz with 3.5x higher RMS than run.wav, which sounds piercing raw.
   * Passing through a 1550 Hz medical-housing low-pass filter, gentle pitch softening (0.76x),
   * and level-matched gain makes it sound like a real enclosed Stryker membrane piezo beep.
   */
  public async playBeep(gainVal = 0.24, rate = 0.78) {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const buf = this.beepBuf ?? (await this.loadBeep());
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Clamp playbackRate safely <= 0.90 so 2350 Hz fundamental NEVER climbs into harsh 2.6-3 kHz band
    src.playbackRate.value = Math.min(0.9, Math.max(0.62, rate));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1550;
    lp.Q.value = 0.7;

    const notch = ctx.createBiquadFilter();
    notch.type = 'peaking';
    notch.frequency.value = 2350;
    notch.Q.value = 1.4;
    notch.gain.value = -9;

    const g = ctx.createGain();
    g.gain.value = gainVal;

    src.connect(lp);
    lp.connect(notch);
    notch.connect(g);
    g.connect(this.masterGain);
    src.start(0);
  }

  /** Start seamless looping of authentic recorded LUCAS mechanical piston sound (run.wav) */
  public async startPistonLoop() {
    this.stopPistonLoop();
    const ctx = this.unlock();
    if (!ctx || !this.masterGain) return;
    const buf = this.runBuf ?? (await this.loadRun());
    if (!buf) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    if (this.runLoopPoints) {
      src.loopStart = this.runLoopPoints.start;
      src.loopEnd = this.runLoopPoints.end;
    }
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.88, now + 0.08);
    src.connect(g);
    g.connect(this.masterGain);
    src.start(now, this.runLoopPoints?.start ?? 0);

    this.runSource = src;
    this.runGain = g;
  }

  public stopPistonLoop() {
    const oldSrc = this.runSource;
    const oldGain = this.runGain;
    this.runSource = null;
    this.runGain = null;
    if (!oldSrc) return;
    if (oldGain && this.ctx) {
      try {
        oldGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.025);
      } catch {
        // ignore
      }
    }
    window.setTimeout(() => {
      try {
        oldSrc.stop();
      } catch {
        // ignore
      }
    }, 75);
  }

  /** Self-test completion warm double chime */
  public playSelfTestReady() {
    void this.playBeep(0.24, 0.74);
    window.setTimeout(() => void this.playBeep(0.26, 0.84), 170);
  }

  /**
   * Stryker LUCAS 3 v3.1 pre-ventilation alert on compressions 28, 29, 30
   * Softened to warm medical mid-band (960 / 1160 Hz pure sine) — clear without piercing!
   */
  public playPreVentAlert(isFinalBeat30: boolean) {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isFinalBeat30 ? 1160 : 960, now);
    const dur = isFinalBeat30 ? 0.15 : 0.09;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.012);
    g.gain.setValueAtTime(0.11, now + dur - 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  /** Gentle ventilation cue pip in Continuous mode (10/min = every 6s) */
  public playContinuousVentCue() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(860, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Low-battery or fault warning burst (warm 740 Hz sine — zero harsh buzz!) */
  public playWarningAlarm() {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    [0, 0.18, 0.36].forEach((offset) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now + offset);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(0.11, now + offset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.12);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    });
  }

  /** Mechanical pneumatic hiss when lowering / retracting suction cup */
  public playPneumaticShift(lowering: boolean) {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const dur = 0.24;
    const len = Math.floor(ctx.sampleRate * dur);
    const nBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * u) * 0.45;
    }
    const src = ctx.createBufferSource();
    src.buffer = nBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(lowering ? 1600 : 1100, now);
    bp.frequency.exponentialRampToValueAtTime(lowering ? 820 : 1900, now + dur);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = 0.18;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }
}

export const lucasAudio = new LucasAudioEngine();
