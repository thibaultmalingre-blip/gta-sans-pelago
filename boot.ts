/**
 * boot.ts — San Pelago : assemble le monde, les systèmes et l'interface.
 *
 * États : chargement → titre (caméra cinématique sur la ville) → jeu ⇄ pause.
 * Le jeu tourne entièrement dans le navigateur : Chrome (Chromebook) et
 * Safari iOS (contrôles tactiles détectés automatiquement).
 */

import * as THREE from "three";
import { GameLoop } from "./engine";
import { Input } from "./input";
import { AudioSystem } from "./audio";
import { buildCity, WorldData } from "./world";
import { Car, driveCar, TrafficSystem } from "./cars";
import { PedSystem } from "./peds";
import { CameraRig, Player } from "./player";
import { GameUI, UIState } from "./ui";
import { CITY, DEFAULT_SETTINGS, GameSettings } from "./config";
import { saveGame, settingsStore } from "./save";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number };
    __GAME_READY__?: boolean;
  }
}

const DISTRICT_NAMES: Record<string, string> = {
  downtown: "Centre-ville",
  residentiel: "Quartier résidentiel",
  industriel: "Zone industrielle",
  populaire: "Quartier populaire",
  villas: "San Pelago Hills",
};

let session: { dispose: () => void } | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();

  /* ---------- base ---------- */
  const settings: GameSettings = { ...DEFAULT_SETTINGS, ...settingsStore.load() };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.antialias, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = settings.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const skyDay = new THREE.Color(0x87b7e8);
  scene.background = skyDay;
  scene.fog = new THREE.Fog(0xa8c4de, settings.viewDistance * 0.55, settings.viewDistance);

  const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 900);

  // lumières : fin d'après-midi dorée
  const hemi = new THREE.HemisphereLight(0xbcd8f0, 0x4a5540, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe3b8, 1.9);
  sun.position.set(120, 160, 60);
  sun.castShadow = settings.shadows;
  if (settings.shadows) {
    sun.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
    const ext = 90;
    sun.shadow.camera.left = -ext; sun.shadow.camera.right = ext;
    sun.shadow.camera.top = ext; sun.shadow.camera.bottom = -ext;
    sun.shadow.camera.far = 500;
    sun.shadow.bias = -0.0006;
  }
  scene.add(sun, sun.target);

  /* ---------- UI ---------- */
  const ui = new GameUI();
  document.getElementById("ui-overlay")?.appendChild(ui.root);

  const input = new Input(canvas);
  const audio = new AudioSystem();

  /* ---------- monde ---------- */
  ui.setLoadProgress(0.25);
  const world: WorldData = buildCity();
  scene.add(world.group);
  ui.setLoadProgress(0.7);

  const traffic = new TrafficSystem(world, scene);
  const peds = new PedSystem(world, scene);
  const player = new Player(world);
  scene.add(player.group);

  const rig = new CameraRig(camera);

  let money = 350;
  let playedSeconds = 0;
  let fps = 60;
  let fpsAccum = 0, fpsFrames = 0;
  let uiState: UIState = "loading";
  let cinematicT = 0;
  let saveTimer = 0;
  let minimapTimer = 0;
  let lastCrashSpeed = 0;

  // spawn : près du centre-ville, quartier animé
  const spawnX = world.streets[4];
  const spawnZ = -40;

  function applySettings(s: GameSettings): void {
    Object.assign(settings, s);
    settingsStore.write(settings);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.pixelRatio));
    renderer.shadowMap.enabled = settings.shadows;
    sun.castShadow = settings.shadows;
    if (settings.shadows) {
      sun.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); (sun.shadow as { map: THREE.RenderTarget | null }).map = null; }
    }
    scene.fog = new THREE.Fog(0xa8c4de, settings.viewDistance * 0.55, settings.viewDistance);
    camera.far = Math.max(400, settings.viewDistance * 2.4);
    camera.updateProjectionMatrix();
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    for (const m of world.treeMeshes) m.visible = settings.vegetation;
    traffic.populate(settings.trafficDensity, Math.floor(42 * settings.trafficDensity));
    peds.populate(settings.pedDensity);
    audio.setVolume(settings.masterVolume);
    audio.setMusicVolume(settings.musicVolume);
    if (ui) ui.setTouchMode(!!player.inCar);
  }

  function doSave(): void {
    saveGame.write({ version: 1, x: player.x, z: player.z, rotY: player.rotY, money, playedSeconds });
  }

  function newGame(): void {
    saveGame.clear();
    money = 350;
    playedSeconds = 0;
    player.x = spawnX; player.z = spawnZ; player.rotY = Math.PI;
    if (player.inCar) player.exitCar();
    player.group.visible = true;
    setState("playing");
    ui.notify("Bienvenue à San Pelago");
    audio.startAmbience();
  }

  function continueGame(): void {
    const s = saveGame.load();
    if (s) {
      player.x = s.x; player.z = s.z; player.rotY = s.rotY;
      money = s.money; playedSeconds = s.playedSeconds;
    } else {
      player.x = spawnX; player.z = spawnZ; player.rotY = Math.PI;
    }
    if (player.inCar) player.exitCar();
    setState("playing");
    ui.notify("Partie chargée");
    audio.startAmbience();
  }

  function setState(s: UIState): void {
    uiState = s;
    ui.setState(s);
  }

  ui.init({
    input,
    hasSave: () => saveGame.has(),
    onNewGame: newGame,
    onContinue: continueGame,
    onResume: () => setState("playing"),
    onSave: doSave,
    onQuitToTitle: () => { doSave(); setState("title"); },
    onSettings: (s) => applySettings(s),
    getSettings: () => ({ ...settings }),
    setTouchMode: () => {},
  });

  applySettings(settings);
  ui.setLoadProgress(1);

  // chargement : la ville existe déjà (génération synchrone rapide) — petit délai pour l'écran de chargement
  setTimeout(() => {
    ui.hideLoading();
    setState("title");
    window.__GAME_READY__ = true;
  }, 700);

  /* ---------- boucle ---------- */

  const clock = { last: performance.now() / 1000, limitAcc: 0 };

  function update(dt: number): void {
    ui.tick(dt);
    playedSeconds += dt;

    // pause globale par Échap
    if (input.consumeAction("Escape")) {
      if (uiState === "playing") setState("paused");
      else if (uiState === "paused") setState("playing");
    }

    // démarrage rapide depuis le titre (Espace / Entrée)
    if (uiState === "title" && (input.consumeAction("Space") || input.consumeAction("Enter"))) {
      saveGame.has() ? continueGame() : newGame();
    }

    const playing = uiState === "playing";
    const simulate = playing || uiState === "title"; // la ville vit derrière le menu titre

    if (simulate) {
      const pSpeed = player.inCar ? Math.abs(player.inCar.speed) : player.speed;
      traffic.update(dt, player.inCar, settings.viewDistance + 60);
      peds.update(dt, player.x, player.z, pSpeed, settings.viewDistance);
    }

    if (playing) {
      rig.applyLook(input);

      if (player.inCar) {
        const car = player.inCar;
        const dIn = player.driveInput(input);
        const res = driveUpdate(car, dIn, dt);
        if (input.consumeAction("KeyE")) {
          audio.sfx("carDoor");
          player.exitCar();
          ui.setTouchMode(false);
          ui.updateSpeed(null);
          audio.stopEngine();
        } else {
          audio.engine(Math.min(1, Math.abs(car.speed) / car.def.topSpeed), Math.max(0, dIn.throttle));
          rig.followCar(car, dt, res.speedKmh, settings.cameraShake);
          ui.updateSpeed(res.speedKmh);
          if (res.hit && res.speedKmh > 25 && performance.now() - lastCrashSpeed > 600) {
            lastCrashSpeed = performance.now();
            audio.sfx("crash");
            rig.addShake(Math.min(0.7, res.speedKmh / 80));
          }
          ui.hint(`<b>E</b> Sortir · <b>Espace</b> Frein à main`);
        }
      } else {
        if (input.consumeAction("KeyE")) {
          const car = player.tryEnterCar(traffic.getCars());
          if (car) {
            traffic.claim(car); // si c'était une voiture du trafic, elle devient celle du joueur
            car.speed = 0;
            audio.sfx("carDoor");
            input.consumeAction("Space"); // évite un saut/feu frein différé
            ui.setTouchMode(true);
            ui.hint(null);
          }
        }
        player.updateOnFoot(dt, input, rig.yaw, (id) => audio.sfx(id as "jump"));
        audio.stopEngine();
        rig.followOnFoot(player, dt);
        ui.updateSpeed(null);
        // indice contextuel
        if (!player.inCar) {
          const near = traffic.getCars().some(c => {
            const dx = c.x - player.x, dz = c.z - player.z;
            return dx * dx + dz * dz < 7;
          });
          ui.hint(near ? `<b>E</b> Entrer dans le véhicule` : null);
        }
      }

      // ombre : le soleil suit le joueur (zone d'ombre fixe autour de lui)
      sun.position.set(player.x + 120, 160, player.z + 60);
      sun.target.position.set(player.x, 0, player.z);

      // sauvegarde automatique toutes les 20 s
      saveTimer += dt;
      if (saveTimer > 20) { saveTimer = 0; doSave(); }

      // HUD
      fpsAccum += dt; fpsFrames++;
      if (fpsAccum >= 0.5) { fps = Math.round(fpsFrames / fpsAccum); fpsAccum = 0; fpsFrames = 0; }
      ui.updateHud({
        district: DISTRICT_NAMES[world.districtAt(player.x, player.z)] ?? "San Pelago",
        money, fps, showFps: settings.showFps,
      });
      minimapTimer += dt;
      if (minimapTimer > 0.12) {
        minimapTimer = 0;
        ui.drawMinimap({
          span: world.span,
          streets: world.streets,
          roadWidth: CITY.ROAD - CITY.SIDEWALK,
          px: player.x, pz: player.z,
          pRot: player.inCar ? player.inCar.rotY : player.rotY,
          cars: traffic.parked.slice(0, 24),
          trees: settings.vegetation,
        });
      }
    } else if (uiState === "title" || uiState === "paused") {
      // caméra cinématique : vol lent au-dessus de la ville
      if (uiState === "title") {
        cinematicT += dt * 0.05;
        const r = world.span * 0.42;
        const cx = Math.cos(cinematicT) * r;
        const cz = Math.sin(cinematicT) * r;
        camera.position.set(cx, 95 + Math.sin(cinematicT * 0.7) * 18, cz);
        camera.lookAt(0, 0, 0);
        audio.stopEngine();
      }
    }
  }

  function driveUpdate(car: Car, dIn: ReturnType<Player["driveInput"]>, dt: number) {
    // collision avec le trafic : cercles
    const res = driveCar(car, dIn, dt, world);
    const other = traffic.nearestTraffic(car.x, car.z, 3.4);
    if (other) {
      const dx = car.x - other.x, dz = car.z - other.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const minD = (car.def.width + other.def.width) / 2 + 0.2;
      if (d < minD) {
        car.x = other.x + (dx / d) * minD;
        car.z = other.z + (dz / d) * minD;
        car.speed *= 0.55;
        audio.sfx("hit");
      }
    }
    return res;
  }

  const loop = new GameLoop({
    update,
    render: () => {
      // limite optionnelle à ~30 images/s (fluidité Chromebook)
      if (settings.limitFps) {
        const now = performance.now() / 1000;
        if (now - clock.last < 1 / 30) return;
      }
      clock.last = performance.now() / 1000;
      renderer.render(scene, camera);
    },
  });
  loop.start();

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener("resize", onResize);

  // verrouillage du pointeur (souris) en jeu : Échap libère la souris ET ouvre la pause
  const isTouch = "ontouchstart" in window;
  const onCanvasClick = () => {
    if (uiState === "playing" && !isTouch && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock?.();
    }
  };
  canvas.addEventListener("click", onCanvasClick);
  const onLockChange = () => {
    if (!document.pointerLockElement && uiState === "playing" && !isTouch) setState("paused");
  };
  document.addEventListener("pointerlockchange", onLockChange);

  window.__gameProbe = () => ({ x: player.x, y: player.group.position.y, z: player.z });
  // crochet de test/débogage : téléportation et liste des voitures proches
  (window as unknown as { __debug?: unknown }).__debug = {
    tp: (x: number, z: number) => { player.x = x; player.z = z; },
    nearestCar: () => {
      let best: Car | null = null, bd = Infinity;
      for (const c of traffic.getCars()) {
        const dx = c.x - player.x, dz = c.z - player.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bd) { bd = d2; best = c; }
      }
      return best ? { x: best.x, z: best.z } : null;
    },
    inCar: () => player.inCar !== null,
    money: () => money,
    shadows: () => renderer.shadowMap.enabled,
    renderInfo: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };

  session = {
    dispose: () => {
      loop.stop();
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("click", onCanvasClick);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      input.dispose();
      audio.dispose();
      ui.root.remove();
      renderer.dispose();
      delete window.__gameProbe;
      window.__GAME_READY__ = false;
    },
  };
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}
