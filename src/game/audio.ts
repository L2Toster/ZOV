import type { SurfaceType, WeaponId } from './types';

/**
 * Procedural Web Audio synthesizer engineered for realistic outdoor tactical FPS acoustics:
 * - Procedural open-terrain valley impulse response (ConvolverNode reverb tail)
 * - Soft-clipper WaveShaper saturation for authentic muzzle blast punch & crack
 * - Distinct multi-layered signatures for AK-12M, KS-23, SV-98, PP-19, RPG-7
 *   (supersonic crack + muzzle blast + chest thump + mechanical bolt + brass casing clink)
 * - Surface-aware dual-transient footsteps (asphalt, gravel, grass, dirt, metal, wood)
 *   plus tactical gear rustle, crouch/sprint/slide variation, and 3D spatial attenuation
 *   with air-absorption low-pass filtering for enemies and remote players
 * - Ambient outdoor wind bed & multi-harmonic vehicle engine + tire hiss
 */
export type MusicMode = 'menu' | 'combat' | 'boss' | 'off';

const VOL_MASTER_KEY = 'sector_zarya_master_vol';
const VOL_MUSIC_KEY = 'sector_zarya_music_vol';
const MAX_ACTIVE_VOICES = 30;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private crackCurve: Float32Array<ArrayBuffer> | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  // Vehicle engine rig (two detuned harmonics + tire hiss noise)
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private tireNoiseSrc: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Subtle outdoor wind ambience bed
  private windSrc: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private muted = false;
  private masterVolume = 0.82;
  private musicVolume = 0.36;
  private musicMode: MusicMode = 'menu';
  private musicStep = 0;
  private musicTimerId: number | null = null;
  private activeVoices = 0;
  private pendingTimeouts = new Set<number>();
  private reloadTimeouts = new Set<number>();
  private disposed = false;
  private listenerX = 0;
  private listenerY = 1.68;
  private listenerZ = 0;
  private listenerYaw = 0;

  constructor() {
    try {
      const m = window.localStorage.getItem(VOL_MASTER_KEY);
      if (m !== null) this.masterVolume = Math.max(0, Math.min(1, parseFloat(m) || 0));
      const mu = window.localStorage.getItem(VOL_MUSIC_KEY);
      if (mu !== null) this.musicVolume = Math.max(0, Math.min(1, parseFloat(mu) || 0));
    } catch {
      // Ignore storage failures
    }
  }

  unlock() {
    if (this.disposed) return;
    if (!this.ctx) {
      try {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.buildNoiseBuffers();
        this.buildSaturationCurve();

        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();

        // Master soft limiter/compressor so stacked explosions + shots stay crisp & loud
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 14;
        comp.ratio.value = 5;
        comp.attack.value = 0.002;
        comp.release.value = 0.14;

        this.sfxGain.connect(comp);
        comp.connect(this.ctx.destination);
        this.musicGain.connect(this.ctx.destination);

        // Outdoor valley impulse response reverb bus
        this.buildOutdoorReverb();
        this.applyGains();
        this.startWindBed();
        this.startEngineOsc();
        this.startMusicLoop();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  dispose() {
    this.disposed = true;
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    for (const id of this.pendingTimeouts) {
      window.clearTimeout(id);
    }
    this.pendingTimeouts.clear();
    this.reloadTimeouts.clear();
    const stopNode = (n: AudioScheduledSourceNode | null) => {
      try {
        n?.stop();
      } catch {
        // Ignore
      }
      try {
        n?.disconnect();
      } catch {
        // Ignore
      }
    };
    stopNode(this.engineOsc);
    stopNode(this.engineSubOsc);
    stopNode(this.tireNoiseSrc);
    stopNode(this.windSrc);

    for (const n of [
      this.engineFilter,
      this.engineGain,
      this.tireFilter,
      this.tireGain,
      this.windFilter,
      this.windGain,
      this.reverbSend,
      this.reverbNode,
      this.sfxGain,
      this.musicGain,
    ]) {
      try {
        n?.disconnect();
      } catch {
        // Ignore
      }
    }

    this.engineOsc = null;
    this.engineSubOsc = null;
    this.tireNoiseSrc = null;
    this.windSrc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.crackCurve = null;
    try {
      this.ctx?.close().catch(() => {});
    } catch {
      // Ignore
    }
    this.ctx = null;
    this.activeVoices = 0;
  }

  private schedule(fn: () => void, ms: number) {
    if (this.disposed) return;
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      if (!this.disposed) fn();
    }, Math.max(0, ms));
    this.pendingTimeouts.add(id);
  }

  private scheduleReload(fn: () => void, ms: number) {
    if (this.disposed) return;
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      this.reloadTimeouts.delete(id);
      if (!this.disposed) fn();
    }, Math.max(0, ms));
    this.pendingTimeouts.add(id);
    this.reloadTimeouts.add(id);
  }

  cancelReloadAudio() {
    for (const id of this.reloadTimeouts) {
      window.clearTimeout(id);
      this.pendingTimeouts.delete(id);
    }
    this.reloadTimeouts.clear();
  }

  private trackVoice(src: AudioScheduledSourceNode, nodes: AudioNode[]) {
    this.activeVoices++;
    let cleaned = false;
    let fallbackId: number | null = null;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackId !== null) {
        window.clearTimeout(fallbackId);
        this.pendingTimeouts.delete(fallbackId);
        fallbackId = null;
      }
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.onended = null;
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore
        }
      }
    };
    src.onended = cleanup;
    fallbackId = window.setTimeout(cleanup, 3800);
    this.pendingTimeouts.add(fallbackId);
  }

  private canSpawnVoice(): boolean {
    return !this.disposed && this.activeVoices < MAX_ACTIVE_VOICES;
  }

  private applyGains() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const effSfx = this.muted ? 0 : this.masterVolume;
    const effMusic = this.muted ? 0 : this.musicVolume * this.masterVolume;
    this.sfxGain?.gain.setTargetAtTime(effSfx, now, 0.04);
    this.musicGain?.gain.setTargetAtTime(effMusic, now, 0.08);
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.032, now, 0.25);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyGains();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem(VOL_MASTER_KEY, String(this.masterVolume));
    } catch {
      // Ignore
    }
    this.applyGains();
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  setMusicVolume(vol: number) {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    try {
      window.localStorage.setItem(VOL_MUSIC_KEY, String(this.musicVolume));
    } catch {
      // Ignore
    }
    this.applyGains();
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  setMusicMode(mode: MusicMode) {
    this.musicMode = mode;
  }

  setListenerPose(x: number, y: number, z: number, yaw: number) {
    if (Number.isFinite(x)) this.listenerX = x;
    if (Number.isFinite(y)) this.listenerY = y;
    if (Number.isFinite(z)) this.listenerZ = z;
    if (Number.isFinite(yaw)) this.listenerYaw = yaw;
  }

  private buildNoiseBuffers() {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 1.6);

    // White noise buffer (cracks, transients, metal clicks)
    const white = this.ctx.createBuffer(1, len, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wd[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = white;

    // Pink-weighted noise buffer (natural outdoor body roar, wind, dirt/grass footsteps)
    const pink = this.ctx.createBuffer(1, len, sr);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    this.pinkNoiseBuffer = pink;
  }

  private buildSaturationCurve() {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Gentle warm analog saturation (no harsh buzzing distortion)
      curve[i] = Math.tanh(x * 1.15);
    }
    this.crackCurve = curve;
  }

  private buildOutdoorReverb() {
    if (!this.ctx || !this.sfxGain) return;
    try {
      const sr = this.ctx.sampleRate;
      const dur = 0.85;
      const len = Math.floor(sr * dur);
      const ir = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const early =
            (Math.abs(t - 0.055) < 0.01 ? 0.45 : 0) +
            (Math.abs(t - 0.145 + ch * 0.016) < 0.014 ? 0.28 : 0);
          const env = Math.exp(-t * 3.8) * Math.min(1, t / 0.012);
          const n = Math.random() * 2 - 1;
          lp = lp * 0.82 + n * 0.18; // Deep warm low-frequency outdoor tail
          d[i] = lp * (env * 0.62 + early * 0.35);
        }
      }
      const conv = this.ctx.createConvolver();
      conv.buffer = ir;
      const rvFilter = this.ctx.createBiquadFilter();
      rvFilter.type = 'lowpass';
      rvFilter.frequency.value = 3400;
      const send = this.ctx.createGain();
      send.gain.value = 0.28;
      send.connect(conv);
      conv.connect(rvFilter);
      rvFilter.connect(this.sfxGain);
      this.reverbNode = conv;
      this.reverbSend = send;
    } catch {
      this.reverbNode = null;
      this.reverbSend = null;
    }
  }

  private startWindBed() {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 340;
    f.Q.value = 0.7;
    const g = this.ctx.createGain();
    g.gain.value = this.muted ? 0 : 0.03;
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start();
    this.windSrc = src;
    this.windFilter = f;
    this.windGain = g;
  }

  private connectSpatial(
    srcHead: AudioNode,
    ctx: AudioContext,
    out: GainNode,
    x: number,
    y: number,
    z: number,
    refDist: number,
    maxDist: number,
    createdNodes: AudioNode[],
    minAtten = 0,
    sendToReverb = false
  ): { atten: number; dist: number } {
    const dx = x - this.listenerX;
    const dy = y - this.listenerY;
    const dz = z - this.listenerZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxDist && minAtten <= 0) return { atten: 0, dist };

    // Realistic inverse-distance curve with gentle floor for distant gunfire across large map
    const rawAtten = refDist / (dist + refDist * 0.52);
    const atten = Math.max(minAtten, Math.min(1, rawAtten));
    if (atten <= 0.012) return { atten: 0, dist };

    const cosY = Math.cos(this.listenerYaw);
    const sinY = Math.sin(this.listenerYaw);
    const right = dx * cosY - dz * sinY;
    const fwd = -dx * sinY - dz * cosY;

    const panner = ctx.createStereoPanner();
    const pan = dist < 0.3 ? 0 : Math.max(-0.98, Math.min(0.98, right / Math.max(2.0, dist * 0.58)));
    panner.pan.value = pan;

    // Air absorption: distant sounds lose high treble; behind-head sounds get subtle HRTF rolloff
    const airCutoff = Math.max(920, 17500 - dist * 58);
    const rearCap = fwd < -0.2 ? 3200 : 18000;
    const distFilter = ctx.createBiquadFilter();
    distFilter.type = 'lowpass';
    distFilter.frequency.value = Math.min(airCutoff, rearCap);

    const distGain = ctx.createGain();
    distGain.gain.value = atten;

    srcHead.connect(distFilter);
    distFilter.connect(panner);
    panner.connect(distGain);
    distGain.connect(out);

    if (sendToReverb && this.reverbSend) {
      const rv = ctx.createGain();
      rv.gain.value = Math.min(0.85, 0.2 + dist / 120);
      distGain.connect(rv);
      rv.connect(this.reverbSend);
      createdNodes.push(rv);
    }

    createdNodes.push(distFilter, panner, distGain);
    return { atten, dist };
  }

  private startEngineOsc() {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 50;

    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 25;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 175;
    filter.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.value = 0;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(g).connect(this.sfxGain);
    osc.start();
    sub.start();

    this.engineOsc = osc;
    this.engineSubOsc = sub;
    this.engineFilter = filter;
    this.engineGain = g;

    if (this.pinkNoiseBuffer) {
      const tSrc = this.ctx.createBufferSource();
      tSrc.buffer = this.pinkNoiseBuffer;
      tSrc.loop = true;
      const tf = this.ctx.createBiquadFilter();
      tf.type = 'bandpass';
      tf.frequency.value = 620;
      tf.Q.value = 0.8;
      const tg = this.ctx.createGain();
      tg.gain.value = 0;
      tSrc.connect(tf).connect(tg).connect(this.sfxGain);
      tSrc.start();
      this.tireNoiseSrc = tSrc;
      this.tireFilter = tf;
      this.tireGain = tg;
    }
  }

  updateCarEngine(speedAbs: number, active: boolean) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const safeSpeed = Number.isFinite(speedAbs) ? Math.abs(speedAbs) : 0;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.14);
        this.tireGain?.gain.setTargetAtTime(0, now, 0.14);
        return;
      }
      // Subtle simulated gear curve
      const rpmBase = 42 + ((safeSpeed * 1.15) % 10) * 6.5 + Math.min(20, safeSpeed) * 2.2;
      const targetGain = 0.055 + Math.min(1, safeSpeed / 18) * 0.075;
      this.engineOsc.frequency.setTargetAtTime(rpmBase, now, 0.08);
      this.engineSubOsc?.frequency.setTargetAtTime(rpmBase * 0.5, now, 0.08);
      this.engineFilter?.frequency.setTargetAtTime(160 + safeSpeed * 18, now, 0.08);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);

      if (this.tireGain && this.tireFilter) {
        this.tireFilter.frequency.setTargetAtTime(480 + safeSpeed * 28, now, 0.1);
        this.tireGain.gain.setTargetAtTime(Math.min(0.065, safeSpeed * 0.0038), now, 0.1);
      }
    } catch {
      // Ignore Web Audio state errors
    }
  }

  private startMusicLoop() {
    if (this.musicTimerId !== null) return;
    this.musicTimerId = window.setInterval(() => {
      if (
        this.disposed ||
        document.hidden ||
        !this.ctx ||
        !this.musicGain ||
        this.ctx.state !== 'running' ||
        this.muted ||
        this.musicVolume <= 0.01
      ) {
        return;
      }
      // Gentle organic wind modulation
      if (this.windFilter && this.musicStep % 8 === 0) {
        this.windFilter.frequency.setTargetAtTime(260 + Math.random() * 210, this.ctx.currentTime, 1.4);
      }
      if (this.musicMode === 'off' || !this.canSpawnVoice()) {
        this.musicStep++;
        return;
      }
      try {
        const now = this.ctx.currentTime;
        const step = this.musicStep++;

        if (this.musicMode === 'menu') {
          if (step % 12 === 0) {
            const roots = [110, 98, 87.31, 82.41];
            const root = roots[Math.floor(step / 12) % roots.length];
            this.playPadChord(now, [root, root * 1.189, root * 1.498], 2.8, 0.08);
          }
          if (step % 16 === 4 && this.canSpawnVoice()) {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, now);
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.024, now + 0.05);
            g.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);
            osc.connect(g).connect(this.musicGain);
            this.trackVoice(osc, [osc, g]);
            osc.start(now);
            osc.stop(now + 1.4);
          }
        } else {
          const isBoss = this.musicMode === 'boss';
          const bassPattern = isBoss
            ? [55, 55, 65.41, 55, 73.42, 55, 65.41, 49]
            : [55, 55, 0, 55, 65.41, 0, 49, 55];
          const note = bassPattern[step % 8];
          if (note > 0 && this.canSpawnVoice()) {
            const osc = this.ctx.createOscillator();
            osc.type = isBoss ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(note, now);
            const f = this.ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.setValueAtTime(isBoss ? 380 : 230, now);
            f.frequency.exponentialRampToValueAtTime(95, now + 0.22);
            const g = this.ctx.createGain();
            g.gain.setValueAtTime(isBoss ? 0.13 : 0.095, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
            osc.connect(f).connect(g).connect(this.musicGain);
            this.trackVoice(osc, [osc, f, g]);
            osc.start(now);
            osc.stop(now + 0.25);
          }
          if ((step % 4 === 0 || (isBoss && step % 4 === 2)) && this.canSpawnVoice()) {
            const k = this.ctx.createOscillator();
            k.type = 'sine';
            k.frequency.setValueAtTime(118, now);
            k.frequency.exponentialRampToValueAtTime(34, now + 0.14);
            const kg = this.ctx.createGain();
            kg.gain.setValueAtTime(isBoss ? 0.14 : 0.1, now);
            kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
            k.connect(kg).connect(this.musicGain);
            this.trackVoice(k, [k, kg]);
            k.start(now);
            k.stop(now + 0.17);
          }
          if (step % 16 === 0) {
            const chord = isBoss ? [110, 130.81, 164.81, 207.65] : [110, 130.81, 164.81];
            this.playPadChord(now, chord, 2.3, isBoss ? 0.068 : 0.045);
          }
        }
      } catch {
        // Ignore transient Web Audio errors
      }
    }, 240);
  }

  private playPadChord(startTime: number, freqs: number[], dur: number, peak: number) {
    if (!this.ctx || !this.musicGain) return;
    for (const freq of freqs) {
      if (!this.canSpawnVoice()) break;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, startTime);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, startTime);
      filter.frequency.linearRampToValueAtTime(660, startTime + dur * 0.4);
      filter.frequency.linearRampToValueAtTime(270, startTime + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, startTime);
      g.gain.linearRampToValueAtTime(peak / freqs.length, startTime + dur * 0.25);
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);
      osc.connect(filter).connect(g).connect(this.musicGain);
      this.trackVoice(osc, [osc, filter, g]);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.05);
    }
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (
      this.disposed ||
      this.muted ||
      !this.ctx ||
      !this.sfxGain ||
      this.ctx.state !== 'running' ||
      !this.canSpawnVoice()
    ) {
      return null;
    }
    return { ctx: this.ctx, out: this.sfxGain };
  }

  /** Helper: metallic spinning brass shell casing bouncing on ground */
  private playBrassCasing(delayMs: number, highPitch = false) {
    this.schedule(() => {
      const r = this.ready();
      if (!r) return;
      const now = r.ctx.currentTime;
      const baseF = (highPitch ? 4400 : 3500) + Math.random() * 850;
      const bounce = (offset: number, amp: number) => {
        if (!this.canSpawnVoice()) return;
        const osc = r.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseF * (1 + offset * 0.25), now + offset);
        const g = r.ctx.createGain();
        g.gain.setValueAtTime(0.001, now + offset);
        g.gain.linearRampToValueAtTime(amp, now + offset + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0005, now + offset + 0.038);
        osc.connect(g).connect(r.out);
        this.trackVoice(osc, [osc, g]);
        osc.start(now + offset);
        osc.stop(now + offset + 0.042);
      };
      bounce(0, 0.022);
      bounce(0.085 + Math.random() * 0.04, 0.013);
      bounce(0.15 + Math.random() * 0.05, 0.007);
    }, delayMs);
  }

  /** Helper: supersonic sharp transient crack */
  private spawnCrackLayer(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    vol: number,
    freqStart: number,
    dur: number
  ) {
    if (!this.noiseBuffer || !this.canSpawnVoice()) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(freqStart, now);
    hp.frequency.exponentialRampToValueAtTime(850, now + dur);

    const nodes: AudioNode[] = [src, hp];
    let tail: AudioNode = hp;
    if (this.crackCurve) {
      const ws = ctx.createWaveShaper();
      ws.curve = this.crackCurve;
      tail.connect(ws);
      tail = ws;
      nodes.push(ws);
    }

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    tail.connect(g);
    g.connect(dest);
    nodes.push(g);

    this.trackVoice(src, nodes);
    src.start(now, Math.random() * 0.35);
    src.stop(now + dur + 0.02);
  }

  /** Helper: send gunshot tail into outdoor valley convolver reverb */
  private sendReverbBurst(ctx: AudioContext, now: number, amount: number, startFreq: number, dur: number) {
    if (!this.reverbSend || !this.pinkNoiseBuffer || !this.canSpawnVoice()) return;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(startFreq, now);
    f.frequency.exponentialRampToValueAtTime(220, now + dur);
    f.Q.value = 0.65;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amount, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f).connect(g).connect(this.reverbSend);
    this.trackVoice(src, [src, f, g]);
    src.start(now, Math.random() * 0.2);
    src.stop(now + dur + 0.02);
  }

  playCarDoor() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    // Heavy car door rubber seal thud
    const osc = r.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.18);
    // Latch click
    this.playClick(0.11, 1380);
  }

  playCarCrash() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1350, now);
    f.frequency.exponentialRampToValueAtTime(110, now + 0.34);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.38);
    this.sendReverbBurst(r.ctx, now, 0.25, 640, 0.4);
  }

  /** Helper: send gunshot tail into outdoor valley convolver reverb + multi-tap hill slapbacks */
  private sendValleySlapback(amount: number, cutoff: number, durSec: number, tapsMs: number[] = [185, 395]) {
    tapsMs.forEach((delay, idx) => {
      const scale = Math.pow(0.56, idx + 1);
      this.schedule(() => {
        const r = this.ready();
        if (!r || !this.pinkNoiseBuffer || !this.canSpawnVoice()) return;
        const now = r.ctx.currentTime;
        const src = r.ctx.createBufferSource();
        src.buffer = this.pinkNoiseBuffer;
        const f = r.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(Math.max(420, cutoff * Math.pow(0.62, idx + 1)), now);
        f.frequency.exponentialRampToValueAtTime(160, now + durSec);
        const g = r.ctx.createGain();
        g.gain.setValueAtTime(amount * scale * 0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + durSec * (0.9 + idx * 0.25));
        const pan = r.ctx.createStereoPanner();
        pan.pan.value = idx % 2 === 0 ? -0.34 : 0.36;
        src.connect(f).connect(g).connect(pan).connect(r.out);
        if (this.reverbSend) g.connect(this.reverbSend);
        this.trackVoice(src, [src, f, g, pan]);
        src.start(now, Math.random() * 0.3);
        src.stop(now + durSec * (0.95 + idx * 0.25));
      }, delay);
    });
  }

  /** Core helper: unmuffled, full-bodied foreground gunpowder blast + chest punch */
  private spawnGunBoom(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    vol: number,
    lpStart: number,
    lpEnd: number,
    dur: number,
    subStartHz: number,
    subEndHz: number,
    subVol: number,
    subDur: number,
    reverbAmt = 0.28,
    crackVol = 0,
    crackHz = 4800,
    crackDur = 0.045
  ) {
    if (!this.pinkNoiseBuffer || !this.canSpawnVoice()) return;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(lpStart, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, lpEnd), now + dur);
    lp.Q.value = 0.45;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp).connect(g).connect(dest);
    if (this.reverbSend && reverbAmt > 0.01) {
      const rv = ctx.createGain();
      rv.gain.value = reverbAmt;
      g.connect(rv).connect(this.reverbSend);
      this.trackVoice(src, [src, lp, g, rv]);
    } else {
      this.trackVoice(src, [src, lp, g]);
    }
    src.start(now, Math.random() * 0.45);
    src.stop(now + dur + 0.03);

    // Clean, unmuffled dry muzzle report transient (no WaveShaper buzz, pure crisp powder blast)
    if (crackVol > 0.01 && this.noiseBuffer && this.canSpawnVoice()) {
      const cSrc = ctx.createBufferSource();
      cSrc.buffer = this.noiseBuffer;
      const cf = ctx.createBiquadFilter();
      cf.type = 'bandpass';
      cf.frequency.setValueAtTime(crackHz, now);
      cf.frequency.exponentialRampToValueAtTime(Math.max(900, crackHz * 0.32), now + crackDur);
      cf.Q.value = 0.55;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(crackVol, now + 0.001);
      cg.gain.exponentialRampToValueAtTime(0.001, now + crackDur);
      cSrc.connect(cf).connect(cg).connect(dest);
      this.trackVoice(cSrc, [cSrc, cf, cg]);
      cSrc.start(now, Math.random() * 0.4);
      cSrc.stop(now + crackDur + 0.02);
    }

    if (this.canSpawnVoice()) {
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(subStartHz, now);
      sub.frequency.exponentialRampToValueAtTime(Math.max(20, subEndHz), now + subDur);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(subVol, now + 0.002);
      sg.gain.exponentialRampToValueAtTime(0.001, now + subDur);
      sub.connect(sg).connect(dest);
      this.trackVoice(sub, [sub, sg]);
      sub.start(now);
      sub.stop(now + subDur + 0.02);
    }
  }

  /** AK-12M (5.45×39): open, crisp, punchy full-range gunfire report */
  playRifleShot() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const p = 0.95 + Math.random() * 0.1;
    this.spawnGunBoom(
      r.ctx, r.out, now,
      1.22, 6200 * p, 340, 0.28,
      165 * p, 38, 0.72, 0.13,
      0.32,
      0.56, 3200 * p, 0.048
    );
  }

  /** KS-23 (23mm heavy shotgun): colossal wide-open cannon roar & heavy chest impact */
  playShotgunBlast() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    this.spawnGunBoom(
      r.ctx, r.out, now,
      1.48, 5200, 190, 0.48,
      138, 24, 1.0, 0.3,
      0.46,
      0.72, 2450, 0.072
    );
    this.schedule(() => {
      this.playSteelSlide(0.18, 920, 440, 0.11);
      this.playMechImpact(0.18, 1250, 210);
      this.schedule(() => {
        this.playSteelSlide(0.2, 520, 1180, 0.105);
        this.playMechImpact(0.22, 1520, 250);
      }, 145);
    }, 270);
  }

  /** SV-98 (7.62×54R): thunderous, ultra-powerful open-air sniper boom with massive pressure wave & canyon tail */
  playSniperShot() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    // Layer 1: Huge open-range full-spectrum crack + powder blast + deep chest concussion
    this.spawnGunBoom(
      r.ctx, r.out, now,
      1.85, 8600, 180, 0.74,
      152, 22, 1.25, 0.42,
      0.72,
      0.95, 3600, 0.088
    );
    // Layer 2: Delayed heavy air-pressure rolling tail across the valley
    this.spawnGunBoom(
      r.ctx, r.out, now + 0.016,
      0.95, 2200, 110, 0.96,
      92, 20, 0.62, 0.56,
      0.45
    );
    // Layer 3: Subtle second distant ridge reflection for huge rifle scale
    this.schedule(() => {
      const r2 = this.ready();
      if (!r2 || !this.pinkNoiseBuffer) return;
      this.spawnGunBoom(r2.ctx, r2.out, r2.ctx.currentTime, 0.36, 1250, 130, 0.62, 0, 0, 0, 0.05, 0.28);
    }, 210);
  }

  /** Heavy, tactile steel manual bolt-cycle synced with the SV-98 post-shot animation */
  playSniperBoltCycle(delayMs = 240) {
    this.schedule(() => {
      this.playMechImpact(0.2, 1480, 240);
      this.playSteelSlide(0.18, 1280, 560, 0.125);
      this.playMechImpact(0.14, 2100, 320);
      this.schedule(() => {
        this.playSteelSlide(0.19, 620, 1420, 0.115);
        this.playMechImpact(0.26, 1620, 285);
      }, 220);
    }, delayMs);
  }

  /** PP-19 (9×19): sharp, punchy open SMG bark */
  playSmgShot() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const p = 0.92 + Math.random() * 0.16;
    this.spawnGunBoom(
      r.ctx, r.out, now,
      0.96, 5400 * p, 420, 0.155,
      188 * p, 52, 0.54, 0.08,
      0.22,
      0.44, 3600 * p, 0.036
    );
  }

  /** RPG-7: huge unmuffled pressurized tube blast + roaring booster ignition whoosh */
  playLauncherShot() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    this.spawnGunBoom(
      r.ctx, r.out, now,
      1.52, 3400, 120, 0.56,
      146, 24, 1.05, 0.38,
      0.56,
      0.58, 1950, 0.095
    );

    if (this.canSpawnVoice()) {
      const whoosh = r.ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuffer;
      const wf = r.ctx.createBiquadFilter();
      wf.type = 'lowpass';
      wf.frequency.setValueAtTime(1400, now);
      wf.frequency.linearRampToValueAtTime(2800, now + 0.14);
      wf.frequency.exponentialRampToValueAtTime(220, now + 0.96);
      const wg = r.ctx.createGain();
      wg.gain.setValueAtTime(0.16, now);
      wg.gain.linearRampToValueAtTime(0.84, now + 0.06);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 1.02);
      whoosh.connect(wf).connect(wg).connect(r.out);
      this.trackVoice(whoosh, [whoosh, wf, wg]);
      whoosh.start(now);
      whoosh.stop(now + 1.04);
    }
  }

  playClick(vol = 0.09, freq = 1150) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(Math.min(3600, freq), now);
    f.Q.value = 2.8;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol * 1.4, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.032);
  }

  /** Realistic metal-on-metal sliding friction with bright micro-grain */
  private playSteelSlide(vol = 0.16, startFreq = 1200, endFreq = 540, dur = 0.11) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(startFreq, now);
    f.frequency.exponentialRampToValueAtTime(Math.max(160, endFreq), now + dur);
    f.Q.value = 2.4;
    const hp = r.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 420;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.01);
    g.gain.setValueAtTime(vol * 0.85, now + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(f).connect(hp).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, hp, g]);
    src.start(now, Math.random() * 0.45);
    src.stop(now + dur + 0.02);
  }

  /** Metallic bolt / magazine / tube sliding scrape (public alias) */
  playMetallicScrape(vol = 0.14, startFreq = 1150, endFreq = 540, dur = 0.095) {
    this.playSteelSlide(vol, startFreq, endFreq, dur);
  }

  /** Multi-layered mechanical latch/receiver impact (sharp steel transient + damped chassis resonance) */
  private playMechImpact(vol = 0.2, snapFreq = 1650, bodyFreq = 240, resonanceHz = 0) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;

    // 1. Crisp mechanical contact transient (white noise burst, NOT oscillator beep)
    const nSrc = r.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const nf = r.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(snapFreq, now);
    nf.frequency.exponentialRampToValueAtTime(Math.max(400, snapFreq * 0.5), now + 0.032);
    nf.Q.value = 1.9;
    const ng = r.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(vol * 1.35, now + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    nSrc.connect(nf).connect(ng).connect(r.out);
    this.trackVoice(nSrc, [nSrc, nf, ng]);
    nSrc.start(now, Math.random() * 0.5);
    nSrc.stop(now + 0.045);

    // 2. Heavy receiver/magazine body thud
    if (this.canSpawnVoice()) {
      const body = r.ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(bodyFreq, now);
      body.frequency.exponentialRampToValueAtTime(52, now + 0.055);
      const blp = r.ctx.createBiquadFilter();
      blp.type = 'lowpass';
      blp.frequency.value = Math.max(260, bodyFreq * 2.2);
      const bg = r.ctx.createGain();
      bg.gain.setValueAtTime(vol * 0.85, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      body.connect(blp).connect(bg).connect(r.out);
      this.trackVoice(body, [body, blp, bg]);
      body.start(now);
      body.stop(now + 0.068);
    }

    // 3. Subtle steel spring/chamber ring when requested (e.g. AK bolt release, SV-98 lock)
    if (resonanceHz > 0 && this.canSpawnVoice()) {
      const ring = r.ctx.createOscillator();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(resonanceHz, now);
      ring.frequency.exponentialRampToValueAtTime(resonanceHz * 0.94, now + 0.09);
      const rg = r.ctx.createGain();
      rg.gain.setValueAtTime(vol * 0.22, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      ring.connect(rg).connect(r.out);
      this.trackVoice(ring, [ring, rg]);
      ring.start(now);
      ring.stop(now + 0.1);
    }
  }

  /** Heavy polymer/steel magazine latch clack */
  playSolidClack(vol = 0.18, snapFreq = 1480, bodyFreq = 230) {
    this.playMechImpact(vol, snapFreq, bodyFreq);
  }

  /** Subtle tactical fabric/vest pouch grab sound */
  private playGearRustle(vol = 0.09, dur = 0.13) {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const bp = r.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, now);
    bp.frequency.linearRampToValueAtTime(1750, now + dur * 0.5);
    bp.Q.value = 0.7;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(g).connect(r.out);
    this.trackVoice(src, [src, bp, g]);
    src.start(now, Math.random() * 0.5);
    src.stop(now + dur + 0.02);
  }

  /** Tactile brass/23mm shell sliding into shotgun loading gate & tube spring click */
  private playShellThumbLoad(vol = 0.19) {
    const r = this.ready();
    if (!r) return;
    this.playGearRustle(vol * 0.35, 0.08);
    this.playSteelSlide(vol * 0.78, 1720, 860, 0.068);
    this.scheduleReload(() => this.playMechImpact(vol * 1.05, 1950, 290, 2450), 54);
  }

  /** Hollow tube / gear pouch thump for RPG-7 or drum tap */
  private playHollowThump(vol = 0.2, startFreq = 165, endFreq = 58, dur = 0.11) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    if (this.noiseBuffer && this.canSpawnVoice()) {
      this.playSteelSlide(vol * 0.32, startFreq * 2.2, startFreq * 1.1, dur * 0.85);
    }
  }

  /** Synchronized multi-stage realistic mechanical reload foley for all 5 firearms */
  playReloadSequence(weaponId: WeaponId, durationSec: number) {
    this.cancelReloadAudio();
    const d = Math.max(0.45, durationSec) * 1000;

    if (weaponId === 'rifle') {
      // AK-12M: vest rustle -> paddle latch click -> mag rock-out -> fresh mag slide -> front lip catch + firm rock-lock -> bolt pull back -> heavy forward slam + spring ring
      this.scheduleReload(() => this.playGearRustle(0.08, 0.11), d * 0.04);
      this.scheduleReload(() => this.playMechImpact(0.18, 1380, 240), d * 0.11);
      this.scheduleReload(() => this.playSteelSlide(0.18, 1180, 560, 0.125), d * 0.21);
      this.scheduleReload(() => this.playGearRustle(0.1, 0.14), d * 0.34);
      this.scheduleReload(() => this.playSteelSlide(0.17, 620, 1280, 0.115), d * 0.47);
      this.scheduleReload(() => this.playMechImpact(0.28, 1650, 285, 1980), d * 0.58);
      this.scheduleReload(() => this.playSteelSlide(0.24, 1780, 720, 0.1), d * 0.76);
      this.scheduleReload(() => this.playMechImpact(0.3, 2150, 320, 2650), d * 0.89);
    } else if (weaponId === 'shotgun') {
      // KS-23: cant & gear -> 4 heavy 23mm shells pushed past loading gate -> massive dual-bar pump rack back & forward
      this.scheduleReload(() => {
        this.playGearRustle(0.09, 0.12);
        this.playHollowThump(0.16, 150, 58, 0.085);
      }, d * 0.08);
      this.scheduleReload(() => this.playShellThumbLoad(0.19), d * 0.21);
      this.scheduleReload(() => this.playShellThumbLoad(0.2), d * 0.35);
      this.scheduleReload(() => this.playShellThumbLoad(0.21), d * 0.49);
      this.scheduleReload(() => this.playShellThumbLoad(0.22), d * 0.63);
      this.scheduleReload(() => {
        this.playSteelSlide(0.26, 980, 440, 0.105);
        this.playMechImpact(0.22, 1180, 200);
      }, d * 0.78);
      this.scheduleReload(() => {
        this.playSteelSlide(0.28, 560, 1340, 0.098);
        this.playMechImpact(0.32, 1580, 270, 1820);
      }, d * 0.91);
    } else if (weaponId === 'sniper') {
      // SV-98: unlock bolt -> heavy bolt slide back -> mag release & scrape out -> pouch -> seat fresh mag + click -> bolt forward -> lock detent
      this.scheduleReload(() => this.playMechImpact(0.2, 1560, 255), d * 0.06);
      this.scheduleReload(() => this.playSteelSlide(0.2, 1380, 540, 0.12), d * 0.15);
      this.scheduleReload(() => this.playMechImpact(0.18, 1120, 205), d * 0.27);
      this.scheduleReload(() => this.playSteelSlide(0.16, 940, 490, 0.125), d * 0.33);
      this.scheduleReload(() => this.playGearRustle(0.09, 0.12), d * 0.43);
      this.scheduleReload(() => this.playSteelSlide(0.19, 580, 1180, 0.12), d * 0.53);
      this.scheduleReload(() => this.playMechImpact(0.3, 1480, 265, 1740), d * 0.64);
      this.scheduleReload(() => this.playSteelSlide(0.22, 640, 1520, 0.115), d * 0.77);
      this.scheduleReload(() => this.playMechImpact(0.34, 1860, 315, 2240), d * 0.89);
    } else if (weaponId === 'smg') {
      // PP-19: fast helical drum release -> twist out -> snap fresh drum in -> slap -> crisp charging handle snap
      this.scheduleReload(() => this.playMechImpact(0.17, 1620, 260), d * 0.1);
      this.scheduleReload(() => this.playSteelSlide(0.17, 1580, 740, 0.095), d * 0.22);
      this.scheduleReload(() => this.playGearRustle(0.08, 0.1), d * 0.35);
      this.scheduleReload(() => this.playHollowThump(0.19, 215, 76, 0.075), d * 0.47);
      this.scheduleReload(() => this.playMechImpact(0.26, 1920, 295, 2320), d * 0.59);
      this.scheduleReload(() => this.playSteelSlide(0.2, 1980, 880, 0.08), d * 0.78);
      this.scheduleReload(() => this.playMechImpact(0.28, 2420, 345, 2850), d * 0.9);
    } else {
      // RPG-7: shoulder tilt & sling rustle -> long hollow steel slide of PG-7V warhead down muzzle -> deep chamber seat thump -> twist index -> detent pin click -> hammer cock
      this.scheduleReload(() => {
        this.playGearRustle(0.12, 0.18);
        this.playHollowThump(0.2, 148, 54, 0.12);
      }, d * 0.08);
      this.scheduleReload(() => this.playSteelSlide(0.24, 680, 360, 0.32), d * 0.26);
      this.scheduleReload(() => this.playHollowThump(0.32, 128, 40, 0.16), d * 0.54);
      this.scheduleReload(() => this.playSteelSlide(0.18, 520, 1220, 0.11), d * 0.66);
      this.scheduleReload(() => this.playMechImpact(0.32, 1560, 235, 1420), d * 0.76);
      this.scheduleReload(() => this.playMechImpact(0.26, 2180, 290, 2720), d * 0.9);
    }
  }

  playReloadStart() {
    this.playClick(0.13, 680);
    this.schedule(() => this.playClick(0.11, 490), 145);
  }

  playReloadComplete() {
    this.playClick(0.14, 960);
    this.schedule(() => this.playClick(0.16, 1580), 95);
  }

  /**
   * Realistic surface-aware footstep (heel impact + toe roll + subtle tactical kit rustle).
   * Supports asphalt, gravel, grass, dirt, metal, and wood!
   */
  playFootstep(sprinting: boolean, surface: SurfaceType = 'grass', crouching = false) {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const gainScale = crouching ? 0.48 : sprinting ? 1.35 : 0.92;
    const pitchJitter = 0.88 + Math.random() * 0.24;

    const makeStepLayer = (offset: number, amp: number, dur: number) => {
      if (!this.canSpawnVoice()) return;
      const useWhite = surface === 'gravel' || surface === 'metal';
      const src = r.ctx.createBufferSource();
      src.buffer = useWhite ? this.noiseBuffer! : this.pinkNoiseBuffer!;
      const f = r.ctx.createBiquadFilter();
      if (surface === 'asphalt') {
        f.type = 'bandpass';
        f.frequency.setValueAtTime(520 * pitchJitter, now + offset);
        f.Q.value = 1.1;
      } else if (surface === 'gravel') {
        f.type = 'highpass';
        f.frequency.setValueAtTime(1150 * pitchJitter, now + offset);
      } else if (surface === 'metal') {
        f.type = 'bandpass';
        f.frequency.setValueAtTime(840 * pitchJitter, now + offset);
        f.Q.value = 3.2;
      } else if (surface === 'wood') {
        f.type = 'bandpass';
        f.frequency.setValueAtTime(290 * pitchJitter, now + offset);
        f.Q.value = 2.0;
      } else if (surface === 'dirt') {
        f.type = 'lowpass';
        f.frequency.setValueAtTime(560 * pitchJitter, now + offset);
      } else {
        // grass
        f.type = 'bandpass';
        f.frequency.setValueAtTime(780 * pitchJitter, now + offset);
        f.Q.value = 0.65;
      }
      const g = r.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(amp * gainScale, now + offset + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      src.connect(f).connect(g).connect(r.out);
      this.trackVoice(src, [src, f, g]);
      src.start(now + offset, Math.random() * 0.6);
      src.stop(now + offset + dur + 0.02);
    };

    // Heel strike + toe roll
    makeStepLayer(0, surface === 'gravel' ? 0.14 : surface === 'grass' ? 0.12 : 0.16, 0.068);
    makeStepLayer(sprinting ? 0.045 : 0.065, 0.085, 0.062);

    // Subtle low boot impact thump
    if (!crouching && this.canSpawnVoice()) {
      const th = r.ctx.createOscillator();
      th.type = 'sine';
      const baseF = surface === 'wood' ? 128 : surface === 'metal' ? 160 : 94;
      th.frequency.setValueAtTime(baseF * pitchJitter, now);
      th.frequency.exponentialRampToValueAtTime(34, now + 0.055);
      const tg = r.ctx.createGain();
      tg.gain.setValueAtTime((sprinting ? 0.12 : 0.065) * gainScale, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      th.connect(tg).connect(r.out);
      this.trackVoice(th, [th, tg]);
      th.start(now);
      th.stop(now + 0.068);
    }

    // Subtle tactical vest/gear rustle when sprinting
    if (sprinting && this.canSpawnVoice()) {
      const gear = r.ctx.createBufferSource();
      gear.buffer = this.pinkNoiseBuffer;
      const gf = r.ctx.createBiquadFilter();
      gf.type = 'highpass';
      gf.frequency.value = 2100;
      const gg = r.ctx.createGain();
      gg.gain.setValueAtTime(0.032, now + 0.02);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      gear.connect(gf).connect(gg).connect(r.out);
      this.trackVoice(gear, [gear, gf, gg]);
      gear.start(now + 0.02, Math.random() * 0.5);
      gear.stop(now + 0.11);
    }
  }

  playHitmarker(headshot: boolean) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 2150 : 1120, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1360 : 620, now + (headshot ? 0.085 : 0.048));
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(headshot ? 0.22 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.1 : 0.055));
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playKillConfirm() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.12);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /**
   * 3D spatialized footsteps for enemies, allies, and remote players!
   * Includes stereo direction, rear-head darkening, air absorption, and gear thump.
   */
  playRemoteFootstep(
    x: number,
    y: number,
    z: number,
    sprinting: boolean,
    superSprinting: boolean,
    surface: SurfaceType = 'gravel'
  ) {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const maxDist = superSprinting ? 44 : sprinting ? 36 : 26;
    const refDist = superSprinting ? 9.5 : sprinting ? 7.8 : 5.4;

    const src = r.ctx.createBufferSource();
    src.buffer = surface === 'gravel' || surface === 'metal' ? this.noiseBuffer : this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    const baseFreq =
      surface === 'gravel' ? 1400 : surface === 'metal' ? 920 : surface === 'asphalt' ? 620 : 480;
    f.frequency.setValueAtTime(
      (baseFreq + (superSprinting ? 220 : sprinting ? 110 : 0)) * (0.9 + Math.random() * 0.2),
      now
    );
    f.Q.value = surface === 'metal' ? 2.4 : 0.9;

    const g = r.ctx.createGain();
    const vol = superSprinting ? 0.36 : sprinting ? 0.26 : 0.16;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.088);
    src.connect(f).connect(g);
    const nodes: AudioNode[] = [src, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes).atten <= 0) {
      src.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now, Math.random() * 0.45);
    src.stop(now + 0.1);

    if (this.canSpawnVoice()) {
      const thump = r.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(sprinting ? 104 : 84, now);
      thump.frequency.exponentialRampToValueAtTime(34, now + 0.068);
      const tg = r.ctx.createGain();
      tg.gain.setValueAtTime(superSprinting ? 0.24 : sprinting ? 0.17 : 0.1, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      thump.connect(tg);
      const tNodes: AudioNode[] = [thump, tg];
      if (this.connectSpatial(tg, r.ctx, r.out, x, y, z, refDist, maxDist, tNodes).atten > 0) {
        this.trackVoice(thump, tNodes);
        thump.start(now);
        thump.stop(now + 0.08);
      } else {
        thump.disconnect();
        tg.disconnect();
      }
    }
  }

  /**
   * 3D spatialized realistic distant/close weapon shot across the large 417k m² map.
   * Includes crack, booming muzzle body, distance air-absorption, and valley echo!
   */
  playRemoteWeaponShot(x: number, y: number, z: number, weaponId: string) {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const isSniper = weaponId === 'sniper';
    const isShotgun = weaponId === 'shotgun';
    const isLauncher = weaponId === 'launcher';
    const isSmg = weaponId === 'smg';
    const refDist = isSniper || isLauncher ? 40 : isShotgun ? 30 : 25;
    const maxDist = isSniper || isLauncher ? 260 : 195;

    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    const startFreq = isSniper ? 7800 : isShotgun ? 4800 : isLauncher ? 3200 : isSmg ? 4800 : 5600;
    const endFreq = isLauncher ? 130 : isSniper ? 180 : isSmg ? 380 : 280;
    const dur = isSniper ? 0.68 : isShotgun ? 0.46 : isLauncher ? 0.56 : isSmg ? 0.15 : 0.28;
    f.frequency.setValueAtTime(startFreq * (0.93 + Math.random() * 0.14), now);
    f.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const g = r.ctx.createGain();
    const baseGain = isSniper ? 1.55 : isShotgun ? 1.18 : isLauncher ? 1.08 : isSmg ? 0.72 : 1.0;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(baseGain, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);
    src.connect(f).connect(g);
    const nodes: AudioNode[] = [src, f, g];

    const sp = this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes, 0.05, true);
    if (sp.atten <= 0) {
      for (const n of nodes) {
        try { n.disconnect(); } catch {}
      }
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now, Math.random() * 0.35);
    src.stop(now + dur + 0.05);

    if (this.canSpawnVoice()) {
      const punch = r.ctx.createOscillator();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(isSniper ? 132 : isLauncher ? 128 : 142, now);
      punch.frequency.exponentialRampToValueAtTime(24, now + 0.18);
      const pg = r.ctx.createGain();
      pg.gain.setValueAtTime(isSniper || isLauncher ? 0.7 : 0.46, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      punch.connect(pg);
      const pNodes: AudioNode[] = [punch, pg];
      if (this.connectSpatial(pg, r.ctx, r.out, x, y, z, refDist, maxDist, pNodes, 0.04).atten > 0) {
        this.trackVoice(punch, pNodes);
        punch.start(now);
        punch.stop(now + 0.22);
      } else {
        punch.disconnect();
        pg.disconnect();
      }
    }
  }

  playRemoteExplosion(x: number, y: number, z: number) {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const refDist = 42;
    const maxDist = 290;

    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1450, now);
    f.frequency.exponentialRampToValueAtTime(52, now + 1.15);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    src.connect(f).connect(g);
    const nodes: AudioNode[] = [src, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes, 0.08, true).atten <= 0) {
      src.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now);
    src.stop(now + 1.3);

    if (this.canSpawnVoice()) {
      const boom = r.ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(98, now);
      boom.frequency.exponentialRampToValueAtTime(20, now + 0.68);
      const bg = r.ctx.createGain();
      bg.gain.setValueAtTime(0.75, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      boom.connect(bg);
      const bNodes: AudioNode[] = [boom, bg];
      if (this.connectSpatial(bg, r.ctx, r.out, x, y, z, refDist, maxDist, bNodes, 0.08).atten > 0) {
        this.trackVoice(boom, bNodes);
        boom.start(now);
        boom.stop(now + 0.74);
      } else {
        boom.disconnect();
        bg.disconnect();
      }
    }
  }

  playRemoteCarPulse(x: number, y: number, z: number, speedAbs: number) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48 + Math.min(24, Math.abs(speedAbs)) * 3.8, now);
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 195;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(f).connect(g);
    const nodes: AudioNode[] = [osc, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, 12, 68, nodes).atten <= 0) {
      osc.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(osc, nodes);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playEnemyShot(distance: number, heavy: boolean, x?: number, y?: number, z?: number) {
    if (typeof x === 'number' && typeof z === 'number') {
      this.playRemoteWeaponShot(x, y ?? 1.5, z, heavy ? 'shotgun' : 'rifle');
      return;
    }
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const safeDist = Number.isFinite(distance) ? Math.max(0, distance) : 24;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(heavy ? 680 : 1480, now);
    f.frequency.exponentialRampToValueAtTime(220, now + (heavy ? 0.34 : 0.16));
    const g = r.ctx.createGain();
    const atten = Math.max(0.12, Math.min(1, 28 / (safeDist + 8)));
    g.gain.setValueAtTime((heavy ? 0.62 : 0.38) * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.36 : 0.18));
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.38);
  }

  playEnemyWindup(archetype: 'assault' | 'heavy' | 'marksman') {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = archetype === 'marksman' ? 'sine' : 'sawtooth';
    const startF = archetype === 'heavy' ? 140 : archetype === 'marksman' ? 680 : 420;
    const endF = archetype === 'heavy' ? 320 : archetype === 'marksman' ? 1450 : 620;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + 0.28);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playPlayerHurt() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(126, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playExplosion() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    this.spawnCrackLayer(r.ctx, r.out, now, 0.5, 1900, 0.11);

    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1350, now);
    f.frequency.exponentialRampToValueAtTime(48, now + 1.15);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 1.3);

    if (this.canSpawnVoice()) {
      const boom = r.ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(98, now);
      boom.frequency.exponentialRampToValueAtTime(20, now + 0.68);
      const bg = r.ctx.createGain();
      bg.gain.setValueAtTime(0.75, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      boom.connect(bg).connect(r.out);
      this.trackVoice(boom, [boom, bg]);
      boom.start(now);
      boom.stop(now + 0.74);
    }

    this.sendReverbBurst(r.ctx, now, 0.85, 520, 1.2);
  }

  playPickup(isMed: boolean) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const notes = isMed ? [523, 659, 784] : [392, 523];
    notes.forEach((n, idx) => {
      if (!this.canSpawnVoice()) return;
      const osc = r.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n, now + idx * 0.06);
      const g = r.ctx.createGain();
      g.gain.setValueAtTime(0.11, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.14);
      osc.connect(g).connect(r.out);
      this.trackVoice(osc, [osc, g]);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.15);
    });
  }

  playCaptureChime(friendly: boolean) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const notes = friendly ? [440, 554.37, 659.25] : [392, 311.13, 261.63];
    notes.forEach((f, idx) => {
      if (!this.canSpawnVoice()) return;
      const osc = r.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      const g = r.ctx.createGain();
      g.gain.setValueAtTime(0.13, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.34);
      osc.connect(g).connect(r.out);
      this.trackVoice(osc, [osc, g]);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.36);
    });
  }

  playWaveBanner() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    [293.66, 440, 587.33].forEach((f, idx) => {
      if (!this.canSpawnVoice()) return;
      const osc = r.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.11);
      const g = r.ctx.createGain();
      g.gain.setValueAtTime(0.1, now + idx * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.4);
      osc.connect(g).connect(r.out);
      this.trackVoice(osc, [osc, g]);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.42);
    });
  }

  playSlide() {
    const r = this.ready();
    if (!r || !this.pinkNoiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1020, now);
    f.frequency.exponentialRampToValueAtTime(280, now + 0.54);
    f.Q.value = 1.4;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.6);
  }

  playWeaponPickup() {
    const r = this.ready();
    if (!r) return;
    this.playClick(0.15, 680);
    this.schedule(() => this.playClick(0.16, 1080), 80);
    this.schedule(() => this.playClick(0.18, 1520), 170);
  }

  playBossAlert() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.35);
    osc.frequency.linearRampToValueAtTime(78, now + 0.9);
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 460;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(f).connect(g).connect(r.out);
    this.trackVoice(osc, [osc, f, g]);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  playOutcome(victory: boolean) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const notes = victory ? [392, 493.88, 587.33, 783.99] : [261.63, 233.08, 196.0, 146.83];
    notes.forEach((f, idx) => {
      if (!this.canSpawnVoice()) return;
      const osc = r.ctx.createOscillator();
      osc.type = victory ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.16);
      const g = r.ctx.createGain();
      g.gain.setValueAtTime(victory ? 0.12 : 0.08, now + idx * 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.52);
      osc.connect(g).connect(r.out);
      this.trackVoice(osc, [osc, g]);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.55);
    });
  }
}
