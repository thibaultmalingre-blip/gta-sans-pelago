/**
 * ui.ts — interface du jeu : écran de chargement, menu titre (style GTA VI :
 * verre dépoli, typographie cinématographique), pause, paramètres fonctionnels,
 * HUD (mini-carte, vitesse, argent, quartier, FPS) et contrôles tactiles iOS.
 */

import { GameSettings, PRESETS, QualityPreset } from "./config";
import { Input } from "./input";

export type UIState = "loading" | "title" | "playing" | "paused";

export interface UIServices {
  input: Input;
  hasSave: () => boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onResume: () => void;
  onSave: () => void;
  onQuitToTitle: () => void;
  onSettings: (s: GameSettings) => void;
  getSettings: () => GameSettings;
  setTouchMode: (driving: boolean) => void;
}

const FR_PRESETS: Record<QualityPreset, string> = {
  "tres-faible": "Très faible",
  faible: "Faible",
  moyen: "Moyen",
  eleve: "Élevé",
  ultra: "Ultra",
  personnalise: "Personnalisé",
};

const css = `
#ui * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
#ui { position: absolute; inset: 0; pointer-events: none; font-family: "Segoe UI", system-ui, sans-serif; color: #eef2f6; overflow: hidden; }
#ui .clickable { pointer-events: auto; }

/* ---------- chargement ---------- */
#loading { position: absolute; inset: 0; background: radial-gradient(120% 100% at 50% 0%, #16324a 0%, #0a1420 55%, #060b12 100%); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; transition: opacity .5s ease; z-index: 40; }
#loading.hide { opacity: 0; pointer-events: none; }
#loading .logo { font-size: clamp(34px, 7vw, 64px); font-weight: 800; letter-spacing: .12em; font-style: italic; text-shadow: 0 4px 30px rgba(80,180,255,.35); }
#loading .logo span { color: #ffb347; }
#loading .bar { width: min(320px, 70vw); height: 4px; background: rgba(255,255,255,.14); border-radius: 99px; overflow: hidden; }
#loading .bar i { display: block; height: 100%; width: 0%; background: linear-gradient(90deg, #4ab8ff, #ffb347); border-radius: 99px; transition: width .25s ease; }
#loading .tip { font-size: 13px; opacity: .65; letter-spacing: .06em; }

/* ---------- menus ---------- */
.screen { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 30; background: linear-gradient(180deg, rgba(6,12,20,.25) 0%, rgba(6,12,20,.55) 100%); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
.screen.hidden, .hidden { display: none !important; }
.logo-title { font-size: clamp(40px, 8vw, 84px); font-weight: 800; font-style: italic; letter-spacing: .1em; text-shadow: 0 6px 40px rgba(0,0,0,.6); margin-bottom: 6px; }
.logo-title span { color: #ffb347; }
.logo-sub { font-size: clamp(12px, 2vw, 15px); letter-spacing: .42em; text-transform: uppercase; opacity: .75; margin-bottom: 42px; }
.menu { display: flex; flex-direction: column; gap: 10px; width: min(320px, 82vw); }
.mbtn { pointer-events: auto; cursor: pointer; text-align: left; padding: 13px 22px; font-size: 16px; font-weight: 600; letter-spacing: .04em; color: #eef2f6; background: rgba(16,26,38,.55); border: 1px solid rgba(255,255,255,.12); border-radius: 10px; backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); transition: transform .15s ease, background .15s ease, border-color .15s ease; }
.mbtn:hover, .mbtn:focus-visible { background: rgba(74,184,255,.22); border-color: rgba(120,200,255,.5); transform: translateX(6px); outline: none; }
.mbtn:active { transform: translateX(6px) scale(.98); }
.mbtn:disabled { opacity: .38; cursor: default; transform: none; }
.mbtn.small { font-size: 13px; padding: 9px 16px; }
.footnote { position: absolute; bottom: 18px; font-size: 12px; opacity: .55; letter-spacing: .05em; }

/* ---------- panneau paramètres ---------- */
.panel { pointer-events: auto; width: min(560px, 92vw); max-height: 84vh; overflow-y: auto; background: rgba(12,20,30,.78); border: 1px solid rgba(255,255,255,.14); border-radius: 16px; backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); padding: 22px 24px; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
.panel h2 { font-size: 20px; font-weight: 700; letter-spacing: .05em; margin-bottom: 14px; }
.tabs { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; }
.tab { pointer-events: auto; cursor: pointer; padding: 7px 14px; font-size: 13px; border-radius: 8px; background: rgba(255,255,255,.07); border: 1px solid transparent; color: #cfd8e2; }
.tab.active { background: rgba(74,184,255,.22); border-color: rgba(120,200,255,.45); color: #fff; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 14px; }
.row label { flex: 1; opacity: .92; }
.row input[type=range] { pointer-events: auto; width: 46%; accent-color: #4ab8ff; }
.row .val { width: 44px; text-align: right; font-variant-numeric: tabular-nums; opacity: .8; font-size: 13px; }
.switch { pointer-events: auto; cursor: pointer; position: relative; width: 46px; height: 24px; border-radius: 99px; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.2); transition: background .15s; flex: none; }
.switch.on { background: #2f9e5f; }
.switch i { position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; transition: left .15s; }
.switch.on i { left: 24px; }
.presets { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.preset { pointer-events: auto; cursor: pointer; padding: 7px 12px; font-size: 12px; border-radius: 8px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.14); color: #dfe7ee; }
.preset.active { background: rgba(255,179,71,.25); border-color: rgba(255,179,71,.6); color: #fff; }
.panel .back { margin-top: 16px; display: flex; justify-content: flex-end; gap: 8px; }
.keys { font-size: 13px; line-height: 2; opacity: .9; }
.keys b { display: inline-block; min-width: 86px; color: #ffb347; }

/* ---------- HUD ---------- */
#hud { position: absolute; inset: 0; pointer-events: none; z-index: 10; }
#minimap { position: absolute; top: 14px; left: 14px; width: 148px; height: 148px; border-radius: 12px; border: 1px solid rgba(255,255,255,.25); background: rgba(8,14,20,.72); box-shadow: 0 6px 24px rgba(0,0,0,.45); }
#topright { position: absolute; top: 14px; right: 14px; text-align: right; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
#district { font-size: 15px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; text-shadow: 0 2px 8px rgba(0,0,0,.7); }
#money { font-size: 15px; font-weight: 600; color: #9fe6a0; text-shadow: 0 2px 8px rgba(0,0,0,.7); }
#fps { font-size: 11px; opacity: .75; font-variant-numeric: tabular-nums; }
#speedo { position: absolute; right: 18px; bottom: 20px; text-align: right; text-shadow: 0 2px 10px rgba(0,0,0,.75); }
#speedo .v { font-size: 40px; font-weight: 800; font-style: italic; font-variant-numeric: tabular-nums; }
#speedo .u { font-size: 12px; letter-spacing: .2em; opacity: .8; }
#hint { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); padding: 9px 20px; font-size: 14px; background: rgba(10,18,26,.68); border: 1px solid rgba(255,255,255,.14); border-radius: 99px; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); white-space: nowrap; transition: opacity .3s; }
#hint b { color: #ffb347; }
#notify { position: absolute; top: 22%; left: 50%; transform: translateX(-50%); font-size: 22px; font-weight: 700; letter-spacing: .08em; text-shadow: 0 3px 14px rgba(0,0,0,.8); opacity: 0; transition: opacity .4s; text-align: center; }

/* ---------- tactile ---------- */
#touch { position: absolute; inset: 0; pointer-events: none; display: none; z-index: 20; }
body.is-touch #touch { display: block; }
.tbtn { position: absolute; pointer-events: auto; display: flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 50%; background: rgba(14,24,34,.55); border: 1.5px solid rgba(255,255,255,.3); color: #fff; font-size: 12px; font-weight: 700; letter-spacing: .04em; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); user-select: none; -webkit-user-select: none; touch-action: none; }
.tbtn:active, .tbtn.held { background: rgba(74,184,255,.4); }
#tb-act { right: 24px; bottom: 118px; }
#tb-jump { right: 104px; bottom: 40px; }
#tb-run { right: 24px; bottom: 40px; }
#tb-brake { right: 24px; bottom: 118px; }
#tb-pause { top: 14px; left: 50%; transform: translateX(-50%); width: 46px; height: 34px; border-radius: 10px; }
`;

export class GameUI {
  readonly root: HTMLDivElement;
  private services!: UIServices;
  private state: UIState = "loading";

  // éléments
  private elLoading!: HTMLDivElement;
  private elTitle!: HTMLDivElement;
  private elPause!: HTMLDivElement;
  private elSettings!: HTMLDivElement;
  private elHud!: HTMLDivElement;
  private minimap!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private elDistrict!: HTMLDivElement;
  private elMoney!: HTMLDivElement;
  private elFps!: HTMLDivElement;
  private elSpeedo!: HTMLDivElement;
  private elSpeedV!: HTMLSpanElement;
  private elHint!: HTMLDivElement;
  private elNotify!: HTMLDivElement;
  private settingsReturnTo: "title" | "pause" = "title";
  private notifyTimer = 0;

  constructor() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    this.root = document.createElement("div");
    this.root.id = "ui";
  }

  init(services: UIServices): void {
    this.services = services;
    this.buildLoading();
    this.buildTitle();
    this.buildPause();
    this.buildSettings();
    this.buildHud();
    this.buildTouch();
    if ("ontouchstart" in window) document.body.classList.add("is-touch");
  }

  /* ---------------- construction ---------------- */

  private btn(label: string, onClick: () => void, small = false): HTMLButtonElement {
    const b = document.createElement("button");
    b.className = "mbtn clickable" + (small ? " small" : "");
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  private buildLoading(): void {
    this.elLoading = document.createElement("div");
    this.elLoading.id = "loading";
    this.elLoading.innerHTML = `
      <div class="logo">SAN <span>PELAGO</span></div>
      <div class="bar"><i></i></div>
      <div class="tip">Chargement de la ville…</div>`;
    this.root.appendChild(this.elLoading);
  }

  setLoadProgress(p: number): void {
    if (!this.elLoading) return;
    const bar = this.elLoading.querySelector(".bar i") as HTMLElement;
    if (bar) bar.style.width = `${Math.round(p * 100)}%`;
  }

  hideLoading(): void {
    if (!this.elLoading) return;
    this.elLoading.classList.add("hide");
    setTimeout(() => this.elLoading.remove(), 600);
  }

  private buildTitle(): void {
    this.elTitle = document.createElement("div");
    this.elTitle.className = "screen";
    this.elTitle.innerHTML = `
      <div class="logo-title">SAN <span>PELAGO</span></div>
      <div class="logo-sub">État de San Pelago · Côte du Pacifique</div>
      <div class="menu"></div>
      <div class="footnote">Un monde ouvert dans votre navigateur — Chromebook &amp; iPhone</div>`;
    const menu = this.elTitle.querySelector(".menu")!;
    const bNew = this.btn("Nouvelle partie", () => this.services.onNewGame());
    const bCont = this.btn("Continuer", () => this.services.onContinue());
    bCont.disabled = !this.services.hasSave();
    this.continueButton = bCont;
    menu.append(
      bNew, bCont,
      this.btn("Paramètres", () => this.openSettings("title")),
      this.btn("Quitter", () => { window.close(); this.notify("Vous pouvez fermer cet onglet"); }),
    );
    this.root.appendChild(this.elTitle);
  }

  private continueButton!: HTMLButtonElement;

  private buildPause(): void {
    this.elPause = document.createElement("div");
    this.elPause.className = "screen hidden";
    this.elPause.innerHTML = `<div class="logo-title" style="font-size:40px">PAUSE</div><div class="menu"></div>`;
    const menu = this.elPause.querySelector(".menu")!;
    menu.append(
      this.btn("Reprendre", () => this.services.onResume()),
      this.btn("Sauvegarder", () => { this.services.onSave(); this.notify("Partie sauvegardée"); }),
      this.btn("Paramètres", () => this.openSettings("pause")),
      this.btn("Quitter au menu titre", () => this.services.onQuitToTitle()),
    );
    this.root.appendChild(this.elPause);
  }

  private buildSettings(): void {
    this.elSettings = document.createElement("div");
    this.elSettings.className = "screen hidden";
    this.root.appendChild(this.elSettings);
  }

  private buildHud(): void {
    this.elHud = document.createElement("div");
    this.elHud.id = "hud";
    this.elHud.innerHTML = `
      <canvas id="minimap" width="296" height="296"></canvas>
      <div id="topright">
        <div id="district"></div>
        <div id="money"></div>
        <div id="fps"></div>
      </div>
      <div id="speedo" class="hidden"><span class="v">0</span><div class="u">KM/H</div></div>
      <div id="hint" style="opacity:0"></div>
      <div id="notify"></div>`;
    this.root.appendChild(this.elHud);
    this.minimap = this.elHud.querySelector("#minimap")!;
    this.minimapCtx = this.minimap.getContext("2d")!;
    this.elDistrict = this.elHud.querySelector("#district")!;
    this.elMoney = this.elHud.querySelector("#money")!;
    this.elFps = this.elHud.querySelector("#fps")!;
    this.elSpeedo = this.elHud.querySelector("#speedo")!;
    this.elSpeedV = this.elSpeedo.querySelector(".v")!;
    this.elHint = this.elHud.querySelector("#hint")!;
    this.elNotify = this.elHud.querySelector("#notify")!;
    this.elHud.classList.add("hidden");
  }

  private buildTouch(): void {
    const t = document.createElement("div");
    t.id = "touch";
    const s = this.services;
    const mkBtn = (id: string, label: string, code: string, hold = false): HTMLDivElement => {
      const b = document.createElement("div");
      b.className = "tbtn";
      b.id = id;
      b.textContent = label;
      const down = (e: Event) => {
        e.preventDefault();
        b.classList.add("held");
        if (hold) s.input.setVirtualHeld(code, true);
        else s.input.pressVirtual(code);
      };
      const up = (e: Event) => {
        e.preventDefault();
        b.classList.remove("held");
        if (hold) s.input.setVirtualHeld(code, false);
      };
      b.addEventListener("touchstart", down, { passive: false });
      b.addEventListener("touchend", up, { passive: false });
      b.addEventListener("touchcancel", up, { passive: false });
      return b;
    };
    this.tbAct = mkBtn("tb-act", "ENTRER", "KeyE");
    this.tbJump = mkBtn("tb-jump", "SAUTER", "Space");
    this.tbRun = mkBtn("tb-run", "SPRINT", "ShiftLeft", true);
    this.tbBrake = mkBtn("tb-brake", "FREIN", "Space", true);
    this.tbPause = mkBtn("tb-pause", "II", "Escape");
    t.append(this.tbAct, this.tbJump, this.tbRun, this.tbBrake, this.tbPause);
    this.root.appendChild(t);
    this.setTouchMode(false);
  }

  private tbAct!: HTMLDivElement;
  private tbJump!: HTMLDivElement;
  private tbRun!: HTMLDivElement;
  private tbBrake!: HTMLDivElement;
  private tbPause!: HTMLDivElement;

  /** Adaptation des boutons : à pied / en voiture. */
  setTouchMode(driving: boolean): void {
    if (!this.tbAct) return;
    this.tbAct.textContent = driving ? "SORTIR" : "ENTRER";
    this.tbJump.style.display = driving ? "none" : "flex";
    this.tbRun.style.display = driving ? "none" : "flex";
    this.tbBrake.style.display = driving ? "flex" : "none";
  }

  /* ---------------- états ---------------- */

  setState(s: UIState): void {
    this.state = s;
    this.elTitle.classList.toggle("hidden", s !== "title");
    this.elPause.classList.toggle("hidden", s !== "paused");
    this.elSettings.classList.add("hidden");
    this.elHud.classList.toggle("hidden", s === "loading" || s === "title");
    if (s === "title") {
      const b = this.continueButton;
      if (b) b.disabled = !this.services.hasSave();
    }
  }

  getState(): UIState { return this.state; }

  /* ---------------- paramètres ---------------- */

  private openSettings(from: "title" | "pause"): void {
    this.settingsReturnTo = from;
    this.elSettings.classList.remove("hidden");
    this.renderSettings("graphismes");
  }

  private closeSettings(): void {
    this.elSettings.classList.add("hidden");
    this.services.onSettings(this.services.getSettings());
  }

  private renderSettings(tab: string): void {
    const s = { ...this.services.getSettings() };
    const wrap = this.elSettings;
    const setAnd = (patch: Partial<GameSettings>) => {
      const cur = this.services.getSettings();
      this.services.onSettings({ ...cur, ...patch });
      this.renderSettings(tab);
    };

    let body = "";
    if (tab === "graphismes") {
      const pct = (v: number) => `${Math.round(v * 100)} %`;
      body = `
        <div class="presets">${(Object.keys(PRESETS) as QualityPreset[]).map(p =>
          `<button class="preset ${s.preset === p ? "active" : ""}" data-preset="${p}">${FR_PRESETS[p]}</button>`).join("")}
          <button class="preset ${s.preset === "personnalise" ? "active" : ""}" data-preset="personnalise">${FR_PRESETS.personnalise}</button></div>
        <div class="row"><label>Résolution (échelle)</label><input type="range" id="q-pr" min="0.6" max="2" step="0.05" value="${s.pixelRatio}"><span class="val" id="q-pr-v">${Math.round(s.pixelRatio * 100)} %</span></div>
        <div class="row"><label>Distance d'affichage</label><input type="range" id="q-vd" min="80" max="350" step="10" value="${s.viewDistance}"><span class="val" id="q-vd-v">${s.viewDistance} m</span></div>
        <div class="row"><label>Densité du trafic</label><input type="range" id="q-td" min="0" max="1" step="0.05" value="${s.trafficDensity}"><span class="val" id="q-td-v">${pct(s.trafficDensity)}</span></div>
        <div class="row"><label>Densité des piétons</label><input type="range" id="q-pd" min="0" max="1" step="0.05" value="${s.pedDensity}"><span class="val" id="q-pd-v">${pct(s.pedDensity)}</span></div>
        <div class="row"><label>Ombres dynamiques</label><div class="switch ${s.shadows ? "on" : ""}" id="q-sh"><i></i></div></div>
        <div class="row"><label>Végétation</label><div class="switch ${s.vegetation ? "on" : ""}" id="q-vg"><i></i></div></div>
        <div class="row"><label>Effets visuels</label><div class="switch ${s.postFX ? "on" : ""}" id="q-fx"><i></i></div></div>`;
    } else if (tab === "audio") {
      body = `
        <div class="row"><label>Volume général</label><input type="range" id="a-vo" min="0" max="1" step="0.05" value="${s.masterVolume}"><span class="val" id="a-vo-v">${Math.round(s.masterVolume * 100)} %</span></div>
        <div class="row"><label>Musique</label><input type="range" id="a-mu" min="0" max="1" step="0.05" value="${s.musicVolume}"><span class="val" id="a-mu-v">${Math.round(s.musicVolume * 100)} %</span></div>`;
    } else if (tab === "affichage") {
      body = `
        <div class="row"><label>Compteur de FPS</label><div class="switch ${s.showFps ? "on" : ""}" id="d-fps"><i></i></div></div>
        <div class="row"><label>Secousse de caméra</label><div class="switch ${s.cameraShake ? "on" : ""}" id="d-sh"><i></i></div></div>
        <div class="row"><label>Limiter à 30 images/s<br><small style="opacity:.6">fluidité sur Chromebook</small></label><div class="switch ${s.limitFps ? "on" : ""}" id="d-lf"><i></i></div></div>`;
    } else {
      body = `<div class="keys">
        <b>Z / W / ↑</b> avancer &nbsp;·&nbsp; <b>S / ↓</b> reculer / freiner<br>
        <b>Q / A / ←</b> gauche &nbsp;·&nbsp; <b>D / →</b> droite<br>
        <b>Maj</b> sprinter &nbsp;·&nbsp; <b>Espace</b> sauter / frein à main<br>
        <b>E</b> entrer / sortir d'un véhicule<br>
        <b>Souris</b> caméra (cliquer pour verrouiller) &nbsp;·&nbsp; <b>Échap</b> pause<br>
        <b style="min-width:0">Tactile (iPhone)</b> : joystick gauche pour se déplacer, glisser à droite pour la caméra.</div>`;
    }

    wrap.innerHTML = `<div class="panel">
      <h2>Paramètres</h2>
      <div class="tabs">
        ${["graphismes", "audio", "affichage", "commandes"].map(t => `<button class="tab ${tab === t ? "active" : ""}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
      </div>
      ${body}
      <div class="back">${this.btn("Retour", () => this.closeSettings(), true).outerHTML}</div>
    </div>`;

    // boutons d'onglets + retour (recréés via innerHTML : rebrancher)
    wrap.querySelectorAll<HTMLButtonElement>(".tab").forEach(b =>
      b.addEventListener("click", () => this.renderSettings(b.dataset.tab!)));
    const back = wrap.querySelector<HTMLButtonElement>(".back .mbtn");
    back?.addEventListener("click", () => this.closeSettings());

    // préréglages
    wrap.querySelectorAll<HTMLButtonElement>(".preset").forEach(b =>
      b.addEventListener("click", () => {
        const p = b.dataset.preset as QualityPreset;
        if (p === "personnalise") setAnd({ preset: "personnalise" });
        else setAnd({ ...PRESETS[p], preset: p });
      }));

    // sliders
    const bindRange = (id: string, valId: string, key: keyof GameSettings, fmt: (v: number) => string, custom = true) => {
      const el = wrap.querySelector<HTMLInputElement>(id);
      const val = wrap.querySelector<HTMLSpanElement>(valId);
      if (!el) return;
      el.addEventListener("input", () => {
        const v = parseFloat(el.value);
        const cur = this.services.getSettings();
        this.services.onSettings({ ...cur, [key]: v, ...(custom ? { preset: "personnalise" as QualityPreset } : {}) });
        if (val) val.textContent = fmt(v);
        if (custom) wrap.querySelectorAll<HTMLElement>(".preset").forEach(x => x.classList.toggle("active", x.dataset.preset === "personnalise"));
      });
    };
    bindRange("#q-pr", "#q-pr-v", "pixelRatio", v => `${Math.round(v * 100)} %`);
    bindRange("#q-vd", "#q-vd-v", "viewDistance", v => `${v} m`);
    bindRange("#q-td", "#q-td-v", "trafficDensity", v => `${Math.round(v * 100)} %`);
    bindRange("#q-pd", "#q-pd-v", "pedDensity", v => `${Math.round(v * 100)} %`);
    bindRange("#a-vo", "#a-vo-v", "masterVolume", v => `${Math.round(v * 100)} %`, false);
    bindRange("#a-mu", "#a-mu-v", "musicVolume", v => `${Math.round(v * 100)} %`, false);

    // interrupteurs
    const bindSwitch = (id: string, key: keyof GameSettings, custom = true) => {
      const el = wrap.querySelector<HTMLDivElement>(id);
      if (!el) return;
      el.addEventListener("click", () => {
        const cur = this.services.getSettings();
        const v = !(cur[key] as boolean);
        this.services.onSettings({ ...cur, [key]: v, ...(custom ? { preset: "personnalise" as QualityPreset } : {}) });
        el.classList.toggle("on", v);
      });
    };
    bindSwitch("#q-sh", "shadows");
    bindSwitch("#q-vg", "vegetation");
    bindSwitch("#q-fx", "postFX");
    bindSwitch("#d-fps", "showFps", false);
    bindSwitch("#d-sh", "cameraShake", false);
    bindSwitch("#d-lf", "limitFps", false);
  }

  /* ---------------- HUD ---------------- */

  updateHud(data: { district: string; money: number; fps: number; showFps: boolean }): void {
    this.elDistrict.textContent = data.district;
    this.elMoney.textContent = `${data.money.toLocaleString("fr-FR")} $`;
    this.elFps.textContent = data.showFps ? `${data.fps} FPS` : "";
  }

  updateSpeed(kmh: number | null): void {
    this.elSpeedo.classList.toggle("hidden", kmh === null);
    if (kmh !== null) this.elSpeedV.textContent = String(Math.round(kmh));
  }

  hint(html: string | null): void {
    if (html) { this.elHint.innerHTML = html; this.elHint.style.opacity = "1"; }
    else this.elHint.style.opacity = "0";
  }

  notify(text: string): void {
    this.elNotify.textContent = text;
    this.elNotify.style.opacity = "1";
    this.notifyTimer = 2.4;
  }

  tick(dt: number): void {
    if (this.notifyTimer > 0) {
      this.notifyTimer -= dt;
      if (this.notifyTimer <= 0) this.elNotify.style.opacity = "0";
    }
  }

  /** Dessine la mini-carte (nord fixe, flèche du joueur). */
  drawMinimap(data: {
    span: number; streets: number[]; roadWidth: number;
    px: number; pz: number; pRot: number;
    cars: { x: number; z: number }[]; trees: boolean;
  }): void {
    const ctx = this.minimapCtx;
    const W = this.minimap.width, H = this.minimap.height;
    const scale = (W - 16) / data.span;
    const toX = (x: number) => W / 2 + x * scale;
    const toY = (z: number) => H / 2 + z * scale;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#22331f";
    ctx.fillRect(0, 0, W, H);
    // rues
    ctx.strokeStyle = "#4a4e55";
    ctx.lineWidth = Math.max(2, data.roadWidth * scale);
    ctx.beginPath();
    for (const s of data.streets) {
      ctx.moveTo(toX(-data.span / 2), toY(s));
      ctx.lineTo(toX(data.span / 2), toY(s));
      ctx.moveTo(toX(s), toY(-data.span / 2));
      ctx.lineTo(toX(s), toY(data.span / 2));
    }
    ctx.stroke();
    // voitures
    ctx.fillStyle = "#d8b24a";
    for (const c of data.cars) {
      ctx.fillRect(toX(c.x) - 1.5, toY(c.z) - 1.5, 3, 3);
    }
    // joueur (flèche)
    ctx.save();
    ctx.translate(toX(data.px), toY(data.pz));
    ctx.rotate(data.pRot);
    ctx.fillStyle = "#4ab8ff";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2.4); ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
