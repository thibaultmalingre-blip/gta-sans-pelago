/**
 * audio.ts — sons synthétisés en Web Audio : moteur (hauteur selon vitesse),
 * ambiance urbaine, bruit de vent, interface. Aucun fichier audio externe.
 */

export type SfxId = "move" | "hit" | "pickup" | "ui" | "explosion" | "win" | "lose" | "jump" | "carDoor" | "crash" | "countdown";

const MUTE_KEY = "game.muted";

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
}
function writeMuted(v: boolean): void {
  try { localStorage.setItem(MUTE_KEY, v ? "1" : "0"); } catch { /* session seulement */ }
}

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private disposed = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private ambienceStarted = false;
  muted = false;
  /** Volume général 0..1 (réglage du jeu). */
  volume = 0.8;

  private readonly unlock = () => { this.ensureCtx(); this.detachUnlock(); };

  constructor() {
    this.muted = readMuted();
    window.addEventListener("pointerdown", this.unlock);
    window.addEventListener("keydown", this.unlock);
  }

  private detachUnlock(): void {
    window.removeEventListener("pointerdown", this.unlock);
    window.removeEventListener("keydown", this.unlock);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachUnlock();
    this.stopEngine();
    this.master?.disconnect();
    this.master = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== "closed") void ctx.close();
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume * 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master && !this.muted) this.master.gain.value = v * 0.5;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.5;
    return this.muted;
  }

  sfx(id: SfxId): void {
    if (this.disposed || this.muted) return;
    const ctx = this.ensureCtx();
    if (!this.master) return;
    const t = ctx.currentTime;
    const spec: Record<SfxId, [type: OscillatorType, f0: number, f1: number, dur: number, gain: number]> = {
      move: ["triangle", 220, 180, 0.08, 0.15],
      hit: ["square", 160, 60, 0.12, 0.3],
      pickup: ["sine", 660, 990, 0.12, 0.25],
      ui: ["sine", 440, 520, 0.06, 0.15],
      explosion: ["sawtooth", 120, 30, 0.4, 0.4],
      win: ["sine", 523, 1046, 0.5, 0.3],
      lose: ["sawtooth", 220, 55, 0.6, 0.3],
      jump: ["sine", 300, 520, 0.12, 0.18],
      carDoor: ["square", 140, 90, 0.09, 0.22],
      crash: ["sawtooth", 200, 40, 0.25, 0.35],
      countdown: ["sine", 880, 880, 0.09, 0.2],
    };
    const [type, f0, f1, dur, g] = spec[id];
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env.gain.setValueAtTime(g, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + dur);
  }

  /* ---------------- moteur ---------------- */

  /** speed01 ∈ [0,1], throttle ∈ [0,1]. À appeler chaque frame en conduite. */
  engine(speed01: number, throttle: number): void {
    if (this.disposed || this.muted) { this.stopEngine(); return; }
    const ctx = this.ensureCtx();
    if (!this.master) return;
    if (!this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = "lowpass";
      this.engineFilter.frequency.value = 700;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
    }
    const f = 55 + speed01 * 220 + throttle * 25;
    this.engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.05);
    this.engineFilter!.frequency.setTargetAtTime(500 + speed01 * 2200 + throttle * 400, ctx.currentTime, 0.08);
    this.engineGain!.gain.setTargetAtTime(0.05 + speed01 * 0.1 + throttle * 0.05, ctx.currentTime, 0.1);
  }

  stopEngine(): void {
    if (this.engineGain && this.ctx) this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    const osc = this.engineOsc;
    this.engineOsc = null; this.engineGain = null; this.engineFilter = null;
    if (osc) setTimeout(() => { try { osc.stop(); } catch { /* déjà arrêté */ } }, 400);
  }

  /* ---------------- ambiance + musique ---------------- */

  /** Démarre l'ambiance urbaine (souffle filtré + nappe grave). */
  startAmbience(): void {
    if (this.disposed || this.ambienceStarted) return;
    this.ambienceStarted = true;
    const ctx = this.ensureCtx();
    if (!this.master) return;
    // souffle de ville : bruit blanc filtré
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = 320;
    const gain = ctx.createGain(); gain.gain.value = 0.05;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    // nappe musicale discrète
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.05;
    this.musicGain.connect(this.master);
    const bass = ctx.createOscillator(); bass.type = "sine"; bass.frequency.value = 55;
    const fifth = ctx.createOscillator(); fifth.type = "triangle"; fifth.frequency.value = 82.4;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    fifth.connect(g2).connect(this.musicGain);
    bass.connect(this.musicGain);
    bass.start(); fifth.start();
  }

  setMusicVolume(v: number): void {
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(v * 0.12, this.ctx.currentTime, 0.1);
  }
}
