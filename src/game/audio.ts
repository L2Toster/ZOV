/**
 * Procedural Web Audio synthesizer for realistic tactical FPS feedback:
 * master SFX & music volume sliders, dynamic menu/combat/boss soundtrack,
 * weapon cracks, reload clicks, footsteps, hitmarker pings, explosions,
 * and civilian car engine hum.
 *
 * Includes strict automatic AudioNode disconnection on end, active voice
 * capping, hidden-tab gating, and tracked timeout cleanup so prolonged
 * gameplay never leaks audio nodes or stalls the browser audio thread.
 */
export type MusicMode = 'menu' | 'combat' | 'boss' | 'off';

const VOL_MASTER_KEY = 'sector_zarya_master_vol';
const VOL_MUSIC_KEY = 'sector_zarya_music_vol';
const MAX_ACTIVE_VOICES = 28;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private muted = false;
  private masterVolume = 0.78;
  private musicVolume = 0.45;
  private musicMode: MusicMode = 'menu';
  private musicStep = 0;
  private musicTimerId: number | null = null;
  private activeVoices = 0;
  private pendingTimeouts = new Set<number>();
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
        this.buildNoiseBuffer();

        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain.connect(this.ctx.destination);
        this.musicGain.connect(this.ctx.destination);
        this.applyGains();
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
    try {
      this.engineOsc?.stop();
    } catch {
      // Ignore
    }
    try {
      this.engineOsc?.disconnect();
      this.engineFilter?.disconnect();
      this.engineGain?.disconnect();
      this.sfxGain?.disconnect();
      this.musicGain?.disconnect();
    } catch {
      // Ignore
    }
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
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
    }, ms);
    this.pendingTimeouts.add(id);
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
    // Safety net in case a browser drops onended callbacks during backgrounding or load spikes
    fallbackId = window.setTimeout(cleanup, 3600);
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
    minAtten = 0
  ): number {
    const dx = x - this.listenerX;
    const dy = y - this.listenerY;
    const dz = z - this.listenerZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxDist && minAtten <= 0) return 0;

    const rawAtten = refDist / (dist + refDist * 0.65);
    const atten = Math.max(minAtten, Math.min(1, rawAtten));
    if (atten <= 0.015) return 0;

    const cosY = Math.cos(this.listenerYaw);
    const sinY = Math.sin(this.listenerYaw);
    const right = dx * cosY - dz * sinY;
    const fwd = -dx * sinY - dz * cosY;

    const panner = ctx.createStereoPanner();
    const pan = dist < 0.35 ? 0 : Math.max(-0.96, Math.min(0.96, right / Math.max(2.6, dist * 0.62)));
    panner.pan.value = pan;

    const rearFilter = ctx.createBiquadFilter();
    rearFilter.type = 'lowpass';
    rearFilter.frequency.value = fwd < -0.35 ? 1950 : 16500;

    const distGain = ctx.createGain();
    distGain.gain.value = atten;

    srcHead.connect(rearFilter);
    rearFilter.connect(panner);
    panner.connect(distGain);
    distGain.connect(out);
    createdNodes.push(rearFilter, panner, distGain);
    return atten;
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private startEngineOsc() {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 54;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    osc.connect(filter).connect(g).connect(this.sfxGain);
    osc.start();
    this.engineOsc = osc;
    this.engineFilter = filter;
    this.engineGain = g;
  }

  updateCarEngine(speedAbs: number, active: boolean) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const safeSpeed = Number.isFinite(speedAbs) ? Math.abs(speedAbs) : 0;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.12);
        return;
      }
      const targetFreq = 46 + Math.min(28, safeSpeed) * 4.4;
      const targetGain = 0.045 + Math.min(1, safeSpeed / 20) * 0.065;
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.08);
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
      if (this.musicMode === 'off' || !this.canSpawnVoice()) return;
      try {
      const now = this.ctx.currentTime;
      const step = this.musicStep++;

      if (this.musicMode === 'menu') {
        if (step % 12 === 0) {
          const roots = [110, 98, 87.31, 82.41];
          const root = roots[Math.floor(step / 12) % roots.length];
          this.playPadChord(now, [root, root * 1.189, root * 1.498], 2.8, 0.085);
        }
        if (step % 16 === 4 && this.canSpawnVoice()) {
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, now);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.028, now + 0.05);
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
          f.frequency.setValueAtTime(isBoss ? 380 : 240, now);
          f.frequency.exponentialRampToValueAtTime(95, now + 0.22);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(isBoss ? 0.14 : 0.11, now);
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
          kg.gain.setValueAtTime(isBoss ? 0.16 : 0.12, now);
          kg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          k.connect(kg).connect(this.musicGain);
          this.trackVoice(k, [k, kg]);
          k.start(now);
          k.stop(now + 0.17);
        }

        if (this.noiseBuffer && (step % 2 === 1 || isBoss) && this.canSpawnVoice()) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const hf = this.ctx.createBiquadFilter();
          hf.type = 'highpass';
          hf.frequency.value = 5200;
          const hg = this.ctx.createGain();
          hg.gain.setValueAtTime(isBoss ? 0.032 : 0.02, now);
          hg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
          src.connect(hf).connect(hg).connect(this.musicGain);
          this.trackVoice(src, [src, hf, hg]);
          src.start(now);
          src.stop(now + 0.05);
        }

        if (step % 16 === 0) {
          const chord = isBoss ? [110, 130.81, 164.81, 207.65] : [110, 130.81, 164.81];
          this.playPadChord(now, chord, 2.3, isBoss ? 0.075 : 0.055);
        }
      }
      } catch {
        // Ignore transient Web Audio errors during context state changes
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
      filter.frequency.linearRampToValueAtTime(680, startTime + dur * 0.4);
      filter.frequency.linearRampToValueAtTime(280, startTime + dur);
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

  playCarDoor() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.14);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playCarCrash() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(840, now);
    f.frequency.exponentialRampToValueAtTime(120, now + 0.25);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.3);
  }

  playRifleShot() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;

    const noise = r.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = r.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650 * pitchVar, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    filter.Q.value = 1.1;

    const gain = r.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    noise.connect(filter).connect(gain).connect(r.out);
    this.trackVoice(noise, [noise, filter, gain]);
    noise.start(now);
    noise.stop(now + 0.18);

    if (this.canSpawnVoice()) {
      const osc = r.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185 * pitchVar, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
      const og = r.ctx.createGain();
      og.gain.setValueAtTime(0.28, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(og).connect(r.out);
      this.trackVoice(osc, [osc, og]);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  }

  playShotgunBlast() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;

    const noise = r.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = r.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.34);

    const gain = r.ctx.createGain();
    gain.gain.setValueAtTime(0.46, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    noise.connect(filter).connect(gain).connect(r.out);
    this.trackVoice(noise, [noise, filter, gain]);
    noise.start(now);
    noise.stop(now + 0.4);

    if (this.canSpawnVoice()) {
      const sub = r.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(125, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.24);
      const sg = r.ctx.createGain();
      sg.gain.setValueAtTime(0.48, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      sub.connect(sg).connect(r.out);
      this.trackVoice(sub, [sub, sg]);
      sub.start(now);
      sub.stop(now + 0.27);
    }

    this.schedule(() => {
      this.playClick(0.11, 820);
      this.schedule(() => this.playClick(0.12, 1140), 110);
    }, 240);
  }

  playClick(vol = 0.09, freq = 1400) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), now + 0.03);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playReloadStart() {
    this.playClick(0.12, 740);
    this.schedule(() => this.playClick(0.08, 520), 160);
  }

  playReloadComplete() {
    this.playClick(0.12, 980);
    this.schedule(() => this.playClick(0.14, 1520), 95);
  }

  playFootstep(sprinting: boolean) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime((sprinting ? 480 : 340) + Math.random() * 140, now);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.09 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.1);
  }

  playHitmarker(headshot: boolean) {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1980 : 1080, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1320 : 620, now + (headshot ? 0.09 : 0.05));
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(headshot ? 0.2 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.11 : 0.06));
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playKillConfirm() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playRemoteFootstep(x: number, y: number, z: number, sprinting: boolean, superSprinting: boolean) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const maxDist = superSprinting ? 34 : sprinting ? 28 : 20;
    const refDist = superSprinting ? 7.5 : sprinting ? 6.2 : 4.5;

    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime((superSprinting ? 720 : sprinting ? 560 : 420) + Math.random() * 140, now);
    f.Q.value = 0.85;
    const g = r.ctx.createGain();
    const vol = superSprinting ? 0.24 : sprinting ? 0.18 : 0.11;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(f).connect(g);
    const nodes: AudioNode[] = [src, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes) <= 0) {
      src.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now);
    src.stop(now + 0.095);

    if (this.canSpawnVoice()) {
      const thump = r.ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(sprinting ? 102 : 84, now);
      thump.frequency.exponentialRampToValueAtTime(36, now + 0.065);
      const tg = r.ctx.createGain();
      tg.gain.setValueAtTime(superSprinting ? 0.18 : sprinting ? 0.14 : 0.08, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      thump.connect(tg);
      const tNodes: AudioNode[] = [thump, tg];
      if (this.connectSpatial(tg, r.ctx, r.out, x, y, z, refDist, maxDist, tNodes) > 0) {
        this.trackVoice(thump, tNodes);
        thump.start(now);
        thump.stop(now + 0.08);
      } else {
        thump.disconnect();
        tg.disconnect();
      }
    }
  }

  playRemoteWeaponShot(x: number, y: number, z: number, weaponId: string) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const isSniper = weaponId === 'sniper';
    const isShotgun = weaponId === 'shotgun';
    const isLauncher = weaponId === 'launcher';
    const isSmg = weaponId === 'smg';
    const refDist = isSniper || isLauncher ? 24 : 16;
    const maxDist = isSniper || isLauncher ? 120 : 95;

    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = isShotgun || isLauncher ? 'lowpass' : 'bandpass';
    const startFreq = isSniper ? 2900 : isShotgun ? 2100 : isLauncher ? 880 : isSmg ? 2100 : 1550;
    const endFreq = isLauncher ? 140 : isSniper ? 240 : isSmg ? 560 : 320;
    const dur = isSniper ? 0.36 : isShotgun ? 0.3 : isLauncher ? 0.28 : isSmg ? 0.085 : 0.15;
    f.frequency.setValueAtTime(startFreq * (0.94 + Math.random() * 0.12), now);
    f.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    const g = r.ctx.createGain();
    const baseGain = isSniper ? 0.44 : isShotgun ? 0.4 : isLauncher ? 0.36 : isSmg ? 0.24 : 0.32;
    g.gain.setValueAtTime(baseGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.03);
    src.connect(f).connect(g);

    const nodes: AudioNode[] = [src, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes, 0.04) <= 0) {
      src.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now);
    src.stop(now + dur + 0.05);

    if (this.canSpawnVoice()) {
      const punch = r.ctx.createOscillator();
      punch.type = isLauncher ? 'sine' : 'triangle';
      punch.frequency.setValueAtTime(isSniper ? 175 : isLauncher ? 135 : 165, now);
      punch.frequency.exponentialRampToValueAtTime(36, now + 0.14);
      const pg = r.ctx.createGain();
      pg.gain.setValueAtTime(isSniper || isLauncher ? 0.34 : 0.2, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      punch.connect(pg);
      const pNodes: AudioNode[] = [punch, pg];
      if (this.connectSpatial(pg, r.ctx, r.out, x, y, z, refDist, maxDist, pNodes, 0.04) > 0) {
        this.trackVoice(punch, pNodes);
        punch.start(now);
        punch.stop(now + 0.17);
      } else {
        punch.disconnect();
        pg.disconnect();
      }
    }
  }

  playRemoteExplosion(x: number, y: number, z: number) {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const refDist = 26;
    const maxDist = 135;

    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1150, now);
    f.frequency.exponentialRampToValueAtTime(62, now + 0.85);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.62, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(f).connect(g);
    const nodes: AudioNode[] = [src, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, refDist, maxDist, nodes, 0.08) <= 0) {
      src.disconnect();
      f.disconnect();
      g.disconnect();
      return;
    }
    this.trackVoice(src, nodes);
    src.start(now);
    src.stop(now + 1.0);

    if (this.canSpawnVoice()) {
      const boom = r.ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(94, now);
      boom.frequency.exponentialRampToValueAtTime(22, now + 0.56);
      const bg = r.ctx.createGain();
      bg.gain.setValueAtTime(0.56, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      boom.connect(bg);
      const bNodes: AudioNode[] = [boom, bg];
      if (this.connectSpatial(bg, r.ctx, r.out, x, y, z, refDist, maxDist, bNodes, 0.08) > 0) {
        this.trackVoice(boom, bNodes);
        boom.start(now);
        boom.stop(now + 0.64);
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
    osc.frequency.setValueAtTime(48 + Math.min(20, Math.abs(speedAbs)) * 3.8, now);
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 185;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(f).connect(g);
    const nodes: AudioNode[] = [osc, f, g];
    if (this.connectSpatial(g, r.ctx, r.out, x, y, z, 9, 44, nodes) <= 0) {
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
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const safeDist = Number.isFinite(distance) ? Math.max(0, distance) : 24;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(heavy ? 480 : 1150, now);
    f.frequency.exponentialRampToValueAtTime(180, now + (heavy ? 0.28 : 0.13));
    const g = r.ctx.createGain();

    if (typeof x === 'number' && typeof z === 'number') {
      g.gain.setValueAtTime(heavy ? 0.34 : 0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.15));
      src.connect(f).connect(g);
      const nodes: AudioNode[] = [src, f, g];
      if (this.connectSpatial(g, r.ctx, r.out, x, y ?? 1.5, z, 20, 95, nodes, 0.1) <= 0) {
        src.disconnect();
        f.disconnect();
        g.disconnect();
        return;
      }
      this.trackVoice(src, nodes);
    } else {
      const atten = Math.max(0.12, Math.min(1, 24 / (safeDist + 8)));
      g.gain.setValueAtTime((heavy ? 0.3 : 0.18) * atten, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.3 : 0.15));
      src.connect(f).connect(g).connect(r.out);
      this.trackVoice(src, [src, f, g]);
    }
    src.start(now);
    src.stop(now + 0.32);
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
    g.gain.setValueAtTime(0.045, now);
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
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playExplosion() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(1100, now);
    f.frequency.exponentialRampToValueAtTime(65, now + 0.85);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.6, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 1.0);

    if (this.canSpawnVoice()) {
      const boom = r.ctx.createOscillator();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(92, now);
      boom.frequency.exponentialRampToValueAtTime(22, now + 0.55);
      const bg = r.ctx.createGain();
      bg.gain.setValueAtTime(0.55, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      boom.connect(bg).connect(r.out);
      this.trackVoice(boom, [boom, bg]);
      boom.start(now);
      boom.stop(now + 0.62);
    }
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
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(920, now);
    f.frequency.exponentialRampToValueAtTime(340, now + 0.52);
    f.Q.value = 1.6;
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.58);
  }

  playSniperShot() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3600, now);
    f.frequency.exponentialRampToValueAtTime(280, now + 0.45);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.5);

    if (this.canSpawnVoice()) {
      const osc = r.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
      const og = r.ctx.createGain();
      og.gain.setValueAtTime(0.5, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(og).connect(r.out);
      this.trackVoice(osc, [osc, og]);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    this.schedule(() => {
      this.playClick(0.11, 1280);
      this.schedule(() => this.playClick(0.1, 860), 115);
      this.schedule(() => this.playClick(0.12, 1460), 230);
    }, 340);
  }

  playSmgShot() {
    const r = this.ready();
    if (!r || !this.noiseBuffer) return;
    const now = r.ctx.currentTime;
    const p = 0.92 + Math.random() * 0.16;
    const src = r.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = r.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200 * p, now);
    f.frequency.exponentialRampToValueAtTime(640, now + 0.08);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(f).connect(g).connect(r.out);
    this.trackVoice(src, [src, f, g]);
    src.start(now);
    src.stop(now + 0.1);
  }

  playLauncherShot() {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const osc = r.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    const g = r.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(r.out);
    this.trackVoice(osc, [osc, g]);
    osc.start(now);
    osc.stop(now + 0.26);
    this.playClick(0.18, 280);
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
