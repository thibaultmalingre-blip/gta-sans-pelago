/**
 * peds.ts — piétons de San Pelago : silhouettes articulées low-poly,
 * déplacement sur les trottoirs, comportements (marche, pause, fuite),
 * réaction aux véhicules rapides.
 */

import * as THREE from "three";
import { CITY } from "./config";
import { mulberry32, resolveCircle, WorldData } from "./world";

const SKIN = [0xd9a882, 0xb97f56, 0x8a5a3a, 0xe8c49a, 0x6e4a30];
const SHIRT = [0xc84a3a, 0x3a6ec8, 0x48a05a, 0xd8c23a, 0xe8e4da, 0x8a4ac8, 0x2a2e38, 0xe87a2a, 0x4ac8c0];
const PANTS = [0x2a3242, 0x4a4a52, 0x6e5a3a, 0x324a6e, 0x22242a, 0x8a8a92];

const legGeo = new THREE.BoxGeometry(0.16, 0.42, 0.16);
legGeo.translate(0, -0.21, 0); // pivot haut
const armGeo = new THREE.BoxGeometry(0.11, 0.4, 0.11);
armGeo.translate(0, -0.2, 0);
const torsoGeo = new THREE.BoxGeometry(0.38, 0.5, 0.2);
const headGeo = new THREE.BoxGeometry(0.2, 0.24, 0.2);
const hairGeo = new THREE.BoxGeometry(0.22, 0.08, 0.22);

interface Ped {
  group: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  x: number; z: number; rotY: number;
  axis: 0 | 1; at: number; s: number; dir: 1 | -1;
  speed: number; baseSpeed: number;
  phase: number;
  state: "walk" | "idle" | "flee";
  idleTimer: number;
  fleeDir: number;
}

export class PedSystem {
  readonly list: Ped[] = [];
  private rnd = mulberry32(4242);
  private readonly max = 36;

  constructor(private world: WorldData, private scene: THREE.Scene) {}

  populate(density: number): void {
    for (const p of this.list) this.scene.remove(p.group);
    this.list.length = 0;
    const half = this.world.span / 2;
    const count = Math.floor(this.max * density);
    const walkOffset = CITY.ROAD / 2 - CITY.SIDEWALK / 2; // centre du trottoir
    for (let i = 0; i < count; i++) {
      const axis = (this.rnd() < 0.5 ? 0 : 1) as 0 | 1;
      const street = this.world.streets[(this.rnd() * this.world.streets.length) | 0];
      const side = this.rnd() < 0.5 ? -1 : 1;
      const at = street + side * walkOffset;
      const s = -half + 10 + this.rnd() * (this.world.span - 20);
      const dir = (this.rnd() < 0.5 ? 1 : -1) as 1 | -1;
      const ped = this.makePed();
      ped.axis = axis; ped.at = at; ped.s = s; ped.dir = dir;
      ped.baseSpeed = 1.1 + this.rnd() * 0.8;
      ped.speed = ped.baseSpeed;
      this.place(ped);
      this.scene.add(ped.group);
      this.list.push(ped);
    }
  }

  private makePed(): Ped {
    const g = new THREE.Group();
    const skin = SKIN[(this.rnd() * SKIN.length) | 0];
    const shirt = SHIRT[(this.rnd() * SHIRT.length) | 0];
    const pants = PANTS[(this.rnd() * PANTS.length) | 0];
    const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });

    const torso = new THREE.Mesh(torsoGeo, mat(shirt));
    torso.position.y = 0.95;
    const head = new THREE.Mesh(headGeo, mat(skin));
    head.position.y = 1.32;
    const hair = new THREE.Mesh(hairGeo, mat(0x2a2018));
    hair.position.y = 1.46;
    const mkLimb = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      pivot.add(mesh);
      g.add(pivot);
      return pivot;
    };
    const legL = mkLimb(legGeo, mat(pants), -0.1, 0.72);
    const legR = mkLimb(legGeo, mat(pants), 0.1, 0.72);
    const armL = mkLimb(armGeo, mat(shirt), -0.25, 1.16);
    const armR = mkLimb(armGeo, mat(shirt), 0.25, 1.16);
    torso.castShadow = true; head.castShadow = true;
    g.add(torso, head, hair);
    return {
      group: g, legL, legR, armL, armR,
      x: 0, z: 0, rotY: 0, axis: 0, at: 0, s: 0, dir: 1,
      speed: 1.2, baseSpeed: 1.2, phase: this.rnd() * 6.28,
      state: "walk", idleTimer: 0, fleeDir: 1,
    };
  }

  private place(p: Ped): void {
    if (p.axis === 0) { p.x = p.s; p.z = p.at; }
    else { p.x = p.at; p.z = p.s; }
    p.rotY = p.axis === 0 ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (p.dir > 0 ? 0 : Math.PI);
  }

  update(dt: number, px: number, pz: number, playerSpeed: number, viewDistance: number): void {
    const half = this.world.span / 2;
    for (const p of this.list) {
      const dx = p.x - px, dz = p.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > viewDistance * viewDistance) { p.group.visible = false; continue; }
      p.group.visible = true;
      const near = d2 < 3600; // 60 m : animation + comportement

      // fuite si le joueur fonce sur le piéton
      const danger = playerSpeed > 7 && d2 < 130;
      if (danger && p.state !== "flee") {
        p.state = "flee";
        p.fleeDir = dx * Math.sin(p.rotY) + dz * Math.cos(p.rotY) > 0 ? 1 : -1;
      }

      if (p.state === "flee") {
        p.speed = 4.2;
        if (!danger) { p.idleTimer = 0.8; p.state = "idle"; p.speed = 0; }
      } else if (p.state === "idle") {
        p.idleTimer -= dt;
        p.speed = 0;
        if (p.idleTimer <= 0) { p.state = "walk"; p.speed = p.baseSpeed; }
      } else if (near && this.rnd() < 0.0012) {
        p.state = "idle";
        p.idleTimer = 1.5 + this.rnd() * 3;
        p.speed = 0;
      }

      p.s += p.speed * p.dir * dt * (p.state === "flee" ? -p.fleeDir : 1);
      if (p.s > half - 8) { p.s = half - 8; p.dir = -1; }
      if (p.s < -half + 8) { p.s = -half + 8; p.dir = 1; }
      // parfois tourne à une intersection
      if (p.state === "walk" && this.rnd() < 0.0022) {
        p.axis = (1 - p.axis) as 0 | 1;
        p.s = this.world.streets[(this.rnd() * this.world.streets.length) | 0];
      }
      this.place(p);

      // collision avec le décor (empêche de traverser les bâtiments en tournant)
      const res = resolveCircle(this.world.colliders, p.x, p.z, 0.35);
      p.x = res.x; p.z = res.z;
      if (p.axis === 0) p.s = p.x; else p.s = p.z;

      // animation de marche
      if (p.speed > 0.05) {
        p.phase += dt * p.speed * 4.2;
        const swing = Math.sin(p.phase) * 0.55;
        p.legL.rotation.x = swing;
        p.legR.rotation.x = -swing;
        p.armL.rotation.x = -swing * 0.7;
        p.armR.rotation.x = swing * 0.7;
      } else {
        p.legL.rotation.x *= 0.9; p.legR.rotation.x *= 0.9;
        p.armL.rotation.x *= 0.9; p.armR.rotation.x *= 0.9;
      }
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = p.state === "flee" ? p.rotY + Math.PI * (0.5 - 0.5 * p.fleeDir) : p.rotY;
    }
  }
}
