/**
 * player.ts — personnage joueur (contrôle à pied + conduite) et caméra troisième personne.
 * Convention : le personnage regarde vers +Z quand rotY = 0 ; les entrées clavier sont
 * relatives à la caméra (W = s'éloigner de la caméra / avancer dans la vue).
 */

import * as THREE from "three";
import { INPUT_CONFIG } from "./config";
import { Input } from "./input";
import { Car, DriveInput, driveCar } from "./cars";
import { resolveCircle, WorldData } from "./world";

const WALK = 2.4, RUN = 5.2, SPRINT = 6.9;

export class Player {
  group: THREE.Group;
  private legL: THREE.Group; private legR: THREE.Group;
  private armL: THREE.Group; private armR: THREE.Group;
  private torso: THREE.Mesh;

  x = 0; z = 0; rotY = 0;
  vy = 0; onGround = true;
  speed = 0;             // vitesse horizontale courante (animation)
  inCar: Car | null = null;
  phase = 0;
  private entering = 0; // timer d'animation entrée/sortie

  constructor(private world: WorldData) {
    this.group = new THREE.Group();
    const mat = (c: number, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const legGeo = new THREE.BoxGeometry(0.17, 0.46, 0.17); legGeo.translate(0, -0.23, 0);
    const armGeo = new THREE.BoxGeometry(0.12, 0.44, 0.12); armGeo.translate(0, -0.22, 0);
    const mk = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number): THREE.Group => {
      const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
      const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true;
      pivot.add(mesh); this.group.add(pivot); return pivot;
    };
    this.legL = mk(legGeo, mat(0x2a3242), -0.11, 0.78);
    this.legR = mk(legGeo, mat(0x2a3242), 0.11, 0.78);
    this.armL = mk(armGeo, mat(0x3a6ec8), -0.27, 1.24);
    this.armR = mk(armGeo, mat(0x3a6ec8), 0.27, 1.24);
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), mat(0x3a6ec8));
    this.torso.position.y = 1.06; this.torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), mat(0xd9a882));
    head.position.y = 1.5; head.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.24), mat(0xc84a3a));
    cap.position.y = 1.66;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.14), mat(0xc84a3a));
    brim.position.set(0, 1.63, 0.17);
    this.group.add(this.torso, head, cap, brim);
  }

  /** Entrée dans une voiture proche. Renvoie la voiture ou null. */
  tryEnterCar(cars: Car[]): Car | null {
    if (this.inCar) return null;
    let best: Car | null = null, bd = 7.5; // 2.7 m
    for (const c of cars) {
      const dx = c.x - this.x, dz = c.z - this.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = c; }
    }
    if (best) { this.inCar = best; this.entering = 0.5; this.group.visible = false; }
    return best;
  }

  exitCar(): void {
    const car = this.inCar;
    if (!car) return;
    this.inCar = null;
    // place le joueur à gauche de la voiture
    const sx = Math.cos(car.rotY), sz = -Math.sin(car.rotY);
    this.x = car.x - sx * (car.def.width / 2 + 0.5);
    this.z = car.z - sz * (car.def.width / 2 + 0.5);
    const res = resolveCircle(this.world.colliders, this.x, this.z, 0.4);
    this.x = res.x; this.z = res.z;
    this.rotY = car.rotY;
    this.group.visible = true;
    this.entering = 0.35;
  }

  /**
   * Mise à jour à pied.
   * camYaw : orientation de la caméra (0 = regarde vers -Z... ici +Z pour rester cohérent).
   */
  updateOnFoot(dt: number, input: Input, camYaw: number, sfx?: (id: string) => void): void {
    if (this.entering > 0) { this.entering -= dt; return; }
    const sprint = input.isHeld("ShiftLeft") || input.isHeld("ShiftRight");
    const target = sprint ? SPRINT : (Math.abs(input.moveX) > 0.01 || Math.abs(input.moveZ) > 0.01 ? RUN : 0);

    // direction relative caméra : W (moveZ +1) = dans la direction regardée par la caméra
    const mx = input.moveX, mz = input.moveZ;
    const mag = Math.hypot(mx, mz);
    let dx = 0, dz = 0;
    if (mag > 0.01) {
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      dx = (mx * cos + mz * sin) / Math.max(1, mag);
      dz = (-mx * sin + mz * cos) / Math.max(1, mag);
      // orientation du personnage vers le déplacement
      const wantRot = Math.atan2(dx, dz);
      let diff = wantRot - this.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rotY += diff * Math.min(1, dt * 12);
      this.speed += (target - this.speed) * Math.min(1, dt * 8);
    } else {
      this.speed += (0 - this.speed) * Math.min(1, dt * 10);
    }

    let nx = this.x + dx * this.speed * dt;
    let nz = this.z + dz * this.speed * dt;
    const res = resolveCircle(this.world.colliders, nx, nz, 0.38);
    this.x = res.x; this.z = res.z;

    // saut / gravité
    if (this.onGround && input.consumeAction("Space")) {
      this.vy = 5.4; this.onGround = false;
      sfx?.("jump");
    }
    if (!this.onGround) {
      this.vy -= 14 * dt;
      this.group.position.y += this.vy * dt;
      if (this.group.position.y <= 0) { this.group.position.y = 0; this.vy = 0; this.onGround = true; }
    }

    // animation
    if (this.speed > 0.1) {
      this.phase += dt * this.speed * 2.1;
      const swing = Math.sin(this.phase) * Math.min(0.7, this.speed * 0.12);
      this.legL.rotation.x = swing; this.legR.rotation.x = -swing;
      this.armL.rotation.x = -swing * 0.75; this.armR.rotation.x = swing * 0.75;
      this.group.position.y = Math.abs(Math.sin(this.phase)) * 0.04 + (this.onGround ? 0 : this.group.position.y);
    } else {
      this.legL.rotation.x *= 0.85; this.legR.rotation.x *= 0.85;
      this.armL.rotation.x *= 0.85; this.armR.rotation.x *= 0.85;
    }
    this.group.position.x = this.x;
    this.group.position.z = this.z;
    this.group.rotation.y = this.rotY;
  }

  /** Construit les entrées de conduite depuis l'Input (clavier ou tactile). */
  driveInput(input: Input): DriveInput {
    // W/avance, S/recule ou frein, A/D direction ; espace = frein à main
    return {
      throttle: input.moveZ,
      brake: input.isHeld("Space") ? 1 : 0,
      steer: -input.moveX,
      handbrake: input.isHeld("Space"),
    };
  }
}

/* ------------------------------------------------------------------ */
/* Caméra troisième personne                                           */
/* ------------------------------------------------------------------ */

export class CameraRig {
  yaw = 0;       // 0 = caméra derrière le personnage regardant +Z
  pitch = 0.32;  // vers le bas
  distance = 4.4;
  private targetDist = 4.4;
  private shake = 0;
  private tmp = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  applyLook(input: Input): void {
    const look = input.consumeLook();
    this.yaw += look.yaw * (INPUT_CONFIG.INVERT_X ? -1 : 1);
    this.pitch += look.pitch * (INPUT_CONFIG.INVERT_Y ? -1 : 1);
    this.pitch = Math.max(-0.15, Math.min(1.1, this.pitch));
  }

  addShake(amount: number): void { this.shake = Math.min(1, this.shake + amount); }

  /** Caméra à pied : suit le personnage. */
  followOnFoot(p: Player, dt: number): void {
    this.targetDist = 4.4;
    this.distance += (this.targetDist - this.distance) * Math.min(1, dt * 6);
    this.place(p.x, 1.35, p.z, dt);
  }

  /** Caméra de conduite : plus loin, plus haute. speedKmh pour l'effet de vitesse. */
  followCar(car: Car, dt: number, speedKmh: number, camShake: boolean): void {
    this.targetDist = 6.4 + Math.min(2.2, speedKmh * 0.02);
    this.distance += (this.targetDist - this.distance) * Math.min(1, dt * 4);
    if (camShake && speedKmh > 60) this.shake = Math.min(0.4, this.shake + dt * 0.5);
    this.place(car.x, 1.6, car.z, dt);
  }

  private place(tx: number, ty: number, tz: number, dt: number): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // position de la caméra derrière la cible
    let ox = -sy * cp * this.distance;
    let oy = sp * this.distance + 0.6;
    let oz = -cy * cp * this.distance;
    // éviter que la caméra passe sous le sol
    if (oy < 0.5) oy = 0.5;
    let cxp = tx + ox, cyp = ty + oy, czp = tz + oz;
    // secousse
    if (this.shake > 0.001) {
      cxp += (Math.random() - 0.5) * this.shake * 0.35;
      cyp += (Math.random() - 0.5) * this.shake * 0.25;
      this.shake *= Math.pow(0.02, dt);
    } else this.shake = 0;
    this.camera.position.set(cxp, cyp, czp);
    this.tmp.set(tx, ty, tz);
    this.camera.lookAt(this.tmp);
  }
}
