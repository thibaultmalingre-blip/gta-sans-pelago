/**
 * cars.ts — véhicules de San Pelago : modèles 3D paramétriques, physique de conduite
 * arcade et circulation autonome (le trafic suit les rues, tourne aux intersections,
 * s'arrête derrière un véhicule lent ou devant le joueur).
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CITY } from "./config";
import { mulberry32, resolveCircle, WorldData } from "./world";

export interface CarDef {
  id: string;
  name: string;
  length: number; width: number; height: number;
  accel: number;      // m/s²
  topSpeed: number;   // m/s
  reverseSpeed: number;
  braking: number;
  grip: number;       // 0..1 virage
  colors: number[];
  wheelR: number;
  kind: "car" | "truck";
}

export const CAR_TYPES: CarDef[] = [
  { id: "berline",  name: "Berline",      length: 4.6, width: 1.85, height: 0.62, accel: 8.5,  topSpeed: 38, reverseSpeed: 8,  braking: 14, grip: 0.62, colors: [0xc8c9cc, 0x2e3138, 0x7a1f1f, 0x1f3a6e, 0x9a9da2, 0x3d4a3a], wheelR: 0.33, kind: "car" },
  { id: "sport",    name: "Voiture de sport", length: 4.3, width: 1.9, height: 0.52, accel: 13, topSpeed: 52, reverseSpeed: 8, braking: 18, grip: 0.85, colors: [0xd4a017, 0xb01212, 0x18a05c, 0x2060c0, 0xe8e8e8, 0x181818], wheelR: 0.32, kind: "car" },
  { id: "muscle",   name: "Muscle car",   length: 4.9, width: 1.95, height: 0.6, accel: 11, topSpeed: 46, reverseSpeed: 9, braking: 13, grip: 0.55, colors: [0x28418c, 0x8c2828, 0x1e1e22, 0xc8791f, 0x4a6e3a], wheelR: 0.35, kind: "car" },
  { id: "suv",      name: "SUV",          length: 4.8, width: 1.95, height: 0.85, accel: 7.5, topSpeed: 34, reverseSpeed: 8, braking: 13, grip: 0.6, colors: [0x50565e, 0x2a2e34, 0x6e5a3a, 0x37455c, 0x8c8f94], wheelR: 0.38, kind: "car" },
  { id: "luxe",     name: "Voiture de luxe", length: 5.1, width: 1.92, height: 0.58, accel: 10.5, topSpeed: 48, reverseSpeed: 8, braking: 16, grip: 0.78, colors: [0x0e0e10, 0xe6e6e8, 0x2a2f38, 0x4a2038, 0x1f3030], wheelR: 0.33, kind: "car" },
  { id: "police",   name: "Voiture de police", length: 4.7, width: 1.9, height: 0.62, accel: 11, topSpeed: 44, reverseSpeed: 9, braking: 17, grip: 0.72, colors: [0xf0f0f2], wheelR: 0.34, kind: "car" },
  { id: "camion",   name: "Camion",       length: 7.5, width: 2.4, height: 1.5, accel: 5, topSpeed: 26, reverseSpeed: 6, braking: 11, grip: 0.5, colors: [0x7a4a28, 0x3a5a7c, 0x606468, 0x8c2a22], wheelR: 0.5, kind: "truck" },
];

/* ------------------------------------------------------------------ */
/* Modèle 3D                                                           */
/* ------------------------------------------------------------------ */

export interface CarMesh {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  brakeLights: THREE.MeshStandardMaterial;
}

const glassMat = new THREE.MeshStandardMaterial({ color: 0x18242f, roughness: 0.12, metalness: 0.7 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.8 });
const wheelGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
wheelGeo.rotateZ(Math.PI / 2);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });

function part(geoms: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: number, x: number, y: number, z: number): void {
  tintGeometry(g, color);
  g.translate(x, y, z);
  geoms.push(g);
}

function tintGeometry(g: THREE.BufferGeometry, hex: number): void {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
}

export function buildCarMesh(def: CarDef, color: number): CarMesh {
  const geoms: THREE.BufferGeometry[] = [];
  const L = def.length, W = def.width, H = def.height, r = def.wheelR;
  const truck = def.kind === "truck";

  // châssis
  part(geoms, new THREE.BoxGeometry(W, H * 0.55, L), color, 0, r + H * 0.28, 0);
  // habitacle
  if (!truck) {
    part(geoms, new THREE.BoxGeometry(W * 0.86, H * 0.5, L * 0.44), color, 0, r + H * 0.28 + H * 0.5, -L * 0.04);
    part(geoms, new THREE.BoxGeometry(W * 0.8, H * 0.42, L * 0.4), 0x18242f, 0, r + H * 0.3 + H * 0.48, -L * 0.04);
    // pare-chocs
    part(geoms, new THREE.BoxGeometry(W * 0.98, H * 0.2, 0.18), 0x17181a, 0, r + H * 0.16, L / 2 - 0.02);
    part(geoms, new THREE.BoxGeometry(W * 0.98, H * 0.2, 0.18), 0x17181a, 0, r + H * 0.16, -L / 2 + 0.02);
  } else {
    // cabine + caisse
    part(geoms, new THREE.BoxGeometry(W * 0.9, H * 0.62, L * 0.28), color, 0, r + H * 0.75, L * 0.3);
    part(geoms, new THREE.BoxGeometry(W * 0.86, H * 0.4, L * 0.26), 0x18242f, 0, r + H * 0.72, L * 0.32);
    part(geoms, new THREE.BoxGeometry(W * 0.98, H * 0.9, L * 0.58), color, 0, r + H * 0.75, -L * 0.14);
  }
  // phares
  part(geoms, new THREE.BoxGeometry(0.32, 0.14, 0.08), 0xfff2c8, -W * 0.32, r + H * 0.3, L / 2 + 0.02);
  part(geoms, new THREE.BoxGeometry(0.32, 0.14, 0.08), 0xfff2c8, W * 0.32, r + H * 0.3, L / 2 + 0.02);
  // feux arrière
  part(geoms, new THREE.BoxGeometry(0.3, 0.12, 0.08), 0xa01010, -W * 0.34, r + H * 0.3, -L / 2 - 0.02);
  part(geoms, new THREE.BoxGeometry(0.3, 0.12, 0.08), 0xa01010, W * 0.34, r + H * 0.3, -L / 2 - 0.02);

  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.55 });
  const body = new THREE.Mesh(mergeGeometries(geoms, false), bodyMat);
  body.castShadow = true;

  // gyrophare police
  if (def.id === "police") {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.12, 0.3), darkMat);
    bar.position.set(0, r + H * 0.28 + H * 0.5 + H * 0.5, -L * 0.04);
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x2040ff, emissive: 0x2040ff, emissiveIntensity: 1.4 }));
    blue.position.set(-W * 0.13, bar.position.y + 0.12, bar.position.z);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 1.4 }));
    red.position.set(W * 0.13, bar.position.y + 0.12, bar.position.z);
    const decal = new THREE.Mesh(new THREE.BoxGeometry(W * 0.87, H * 0.3, L * 0.42),
      new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.5 }));
    decal.position.set(0, r + H * 0.28 + H * 0.25, -L * 0.04);
    body.add(bar, blue, red, decal);
  }

  // roues
  const wheels: THREE.Mesh[] = [];
  const wl = truck ? L * 0.34 : L * 0.31;
  const track = W * 0.5 - r * 0.35;
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * track, r, sz * wl);
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.scale.set(0.28, r, r); // épaisseur, rayon, rayon (après rotation X = axe)
    w.castShadow = true;
    pivot.add(w);
    wheels.push(w);
    body.add(pivot);
  }

  const brakeLights = new THREE.MeshStandardMaterial({ color: 0xa01010, emissive: 0xff2222, emissiveIntensity: 0 });
  const group = new THREE.Group();
  group.add(body);
  return { group, wheels, brakeLights };
}

/* ------------------------------------------------------------------ */
/* État de conduite                                                    */
/* ------------------------------------------------------------------ */

export interface Car {
  def: CarDef;
  mesh: CarMesh;
  x: number; z: number; rotY: number;
  speed: number;
  steer: number;
  wheelSpin: number;
}

export function makeCar(def: CarDef, x: number, z: number, rotY: number, color?: number): Car {
  const mesh = buildCarMesh(def, color ?? def.colors[(Math.random() * def.colors.length) | 0]);
  mesh.group.position.set(x, 0, z);
  mesh.group.rotation.y = rotY;
  return { def, mesh, x, z, rotY, speed: 0, steer: 0, wheelSpin: 0 };
}

export interface DriveInput { throttle: number; brake: number; steer: number; handbrake: boolean; }

const collideScratch: ReturnType<WorldData["colliders"]["query"]> = [];

/** Physique arcade de conduite. Renvoie la vitesse absolue après mise à jour. */
export function driveCar(car: Car, input: DriveInput, dt: number, world: WorldData): { hit: boolean; speedKmh: number } {
  const def = car.def;
  const fwd = input.throttle;        // -1..1
  const steerIn = input.steer;       // -1..1

  // direction : le cap "visé" tourne avec la vitesse
  const speedAbs = Math.abs(car.speed);
  const steerAuthority = Math.min(1, speedAbs / 4) * (1 / (1 + speedAbs * 0.045));
  const targetSteer = steerIn * def.grip * 1.9 * steerAuthority;
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);

  // accélération / frein / ralentissement
  if (fwd > 0.01) {
    car.speed += fwd * def.accel * (1 - Math.max(0, car.speed) / def.topSpeed) * dt * (car.speed < 0 ? 2.2 : 1);
  } else if (fwd < -0.01) {
    // freinage si on avance, marche arrière si à l'arrêt
    if (car.speed > 0.5) car.speed -= def.braking * dt;
    else car.speed += fwd * def.accel * 0.7 * (1 - Math.abs(Math.min(0, car.speed)) / def.reverseSpeed) * dt;
  }
  const brake = input.brake;
  if (brake > 0.01) {
    car.speed -= Math.sign(car.speed) * def.braking * brake * dt;
    if (Math.abs(car.speed) < 0.4 && fwd < 0.01) car.speed = 0;
  }
  // résistances
  car.speed -= car.speed * 0.35 * dt;
  car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 1.2 * dt * (input.handbrake ? 6 : 1));
  if (input.handbrake && speedAbs > 2) car.steer *= 1.4;
  if (Math.abs(car.speed) < 0.02 && fwd === 0) car.speed = 0;

  // rotation : modèle bicyclette simplifié
  const wheelbase = def.length * 0.6;
  if (speedAbs > 0.05) {
    car.rotY += (car.speed / wheelbase) * Math.tan(car.steer) * dt;
  }

  // position
  const sin = Math.sin(car.rotY), cos = Math.cos(car.rotY);
  let nx = car.x + sin * car.speed * dt;
  let nz = car.z + cos * car.speed * dt;

  // collisions : deux cercles (avant / arrière)
  let hit = false;
  const rr = def.width * 0.62;
  for (const off of [def.length * 0.32, -def.length * 0.32]) {
    const px = nx + sin * off, pz = nz + cos * off;
    const res = resolveCircle(world.colliders, px, pz, rr);
    if (res.hit) {
      hit = true;
      nx += res.x - px;
      nz += res.z - pz;
    }
  }
  if (hit && Math.abs(car.speed) > 6) car.speed *= -0.28;
  else if (hit) car.speed *= 0.6;

  car.x = nx; car.z = nz;
  car.wheelSpin += (car.speed / def.wheelR) * dt;

  // application au mesh
  car.mesh.group.position.set(nx, 0, nz);
  car.mesh.group.rotation.y = car.rotY;
  car.mesh.wheels.forEach((w, i) => {
    w.rotation.x = car.wheelSpin;
    const pivot = w.parent!;
    pivot.rotation.y = i < 2 ? car.steer * 1.15 : 0; // roues avant orientées
  });
  car.mesh.brakeLights.emissiveIntensity = (brake > 0.01 || fwd < -0.01) ? 1.6 : 0;

  return { hit, speedKmh: Math.abs(car.speed) * 3.6 };
}

/* ------------------------------------------------------------------ */
/* Trafic autonome + voitures stationnées                              */
/* ------------------------------------------------------------------ */

interface TrafficCar {
  car: Car;
  axis: 0 | 1;       // rue courante
  at: number;        // coordonnée fixe de la rue
  s: number;         // position le long de la rue
  dir: 1 | -1;
  targetSpeed: number;
  braking: boolean;
}

const LANE = 2.4; // décalage de voie (conduite à droite)

export class TrafficSystem {
  parked: Car[] = [];
  private traffic: TrafficCar[] = [];
  private readonly maxTraffic = 30;
  private rnd = mulberry32(777);

  constructor(private world: WorldData, private scene: THREE.Scene) {}

  /** Voitures stationnées (statiques) + trafic roulant. À rappeler quand la densité change. */
  populate(trafficDensity: number, parkedCount: number): void {
    // nettoyage
    for (const t of this.traffic) this.scene.remove(t.car.mesh.group);
    for (const p of this.parked) this.scene.remove(p.mesh.group);
    this.traffic = [];
    this.parked = [];

    const half = this.world.span / 2;
    const { asphalt, SIDEWALK } = { asphalt: CITY.ROAD - CITY.SIDEWALK * 2, SIDEWALK: CITY.SIDEWALK };
    const nTraffic = Math.floor(this.maxTraffic * trafficDensity);

    for (let i = 0; i < nTraffic; i++) {
      const axis = (this.rnd() < 0.5 ? 0 : 1) as 0 | 1;
      const at = this.world.streets[(this.rnd() * this.world.streets.length) | 0];
      const dir = (this.rnd() < 0.5 ? 1 : -1) as 1 | -1;
      const def = CAR_TYPES[(this.rnd() * (CAR_TYPES.length - 2)) | 0]; // pas de police au trafic
      const x = axis === 0 ? -half + this.rnd() * this.world.span : at + dir * LANE;
      const z = axis === 0 ? at + dir * LANE : -half + this.rnd() * this.world.span;
      const car = makeCar(def, x, z, axis === 0 ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI));
      this.scene.add(car.mesh.group);
      this.traffic.push({ car, axis, at, s: axis === 0 ? x : z, dir, targetSpeed: 7 + this.rnd() * 5, braking: false });
    }

    // stationnées
    const spots = [...this.world.parkingSpots];
    for (let i = spots.length - 1; i > 0; i--) { const j = (this.rnd() * (i + 1)) | 0; [spots[i], spots[j]] = [spots[j], spots[i]]; }
    for (let i = 0; i < Math.min(parkedCount, spots.length); i++) {
      const spot = spots[i];
      const def = CAR_TYPES[(this.rnd() * CAR_TYPES.length) | 0];
      const car = makeCar(def, spot.x, spot.z, spot.rotY + (this.rnd() - 0.5) * 0.04);
      this.scene.add(car.mesh.group);
      this.parked.push(car);
    }
  }

  /** Met à jour le trafic. playerCar = voiture conduite par le joueur (évitement). */
  update(dt: number, playerCar: Car | null, viewDistance: number): void {
    const half = this.world.span / 2 - 8;
    for (const t of this.traffic) {
      const c = t.car;
      // culling simple : loin du joueur → figé
      if (playerCar) {
        const dx = c.x - playerCar.x, dz = c.z - playerCar.z;
        if (dx * dx + dz * dz > viewDistance * viewDistance) continue;
      }

      // vitesse cible : ralentir si un obstacle devant (trafic ou joueur)
      let want = t.targetSpeed;
      const lookX = t.axis === 0 ? c.x + (t.dir === 1 ? 1 : -1) * 9 : c.x;
      const lookZ = t.axis === 1 ? c.z + (t.dir === 1 ? 1 : -1) * 9 : c.z;
      for (const o of this.traffic) {
        if (o === t) continue;
        const dx = o.car.x - lookX, dz = o.car.z - lookZ;
        if (dx * dx + dz * dz < 64) { want = Math.min(want, o.car.speed); break; }
      }
      if (playerCar) {
        const dx = playerCar.x - lookX, dz = playerCar.z - lookZ;
        if (dx * dx + dz * dz < 56) want = 0;
      }
      c.speed += (want - c.speed) * Math.min(1, dt * 3);

      // avance le long de la rue
      t.s += c.speed * t.dir * dt;
      if (t.s > half - 6) { t.s = half - 6; t.dir = -1; }
      if (t.s < -half + 6) { t.s = -half + 6; t.dir = 1; }

      // intersection éventuelle : tourne parfois dans la rue perpendiculaire
      const street = this.nearestStreetAhead(t);
      if (street !== null && this.rnd() < 0.004) {
        const oldAt = t.at;
        t.axis = (1 - t.axis) as 0 | 1;
        t.at = street;
        t.s = oldAt;
      }

      // pose
      const lane = t.dir * LANE;
      if (t.axis === 0) { c.x = t.s; c.z = t.at + lane; c.rotY = t.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      else { c.x = t.at - lane; c.z = t.s; c.rotY = t.dir > 0 ? 0 : Math.PI; }
      // conduite à droite : la voie doit être du bon côté selon le sens
      c.mesh.group.position.set(c.x, 0, c.z);
      c.mesh.group.rotation.y = c.rotY;
      c.wheelSpin += (c.speed / c.def.wheelR) * dt;
      for (const w of c.mesh.wheels) w.rotation.x = c.wheelSpin;
    }
  }

  private nearestStreetAhead(t: TrafficCar): number | null {
    for (const s of this.world.streets) {
      const d = (s - t.s) * t.dir;
      if (d > 4 && d < 12) return s;
    }
    return null;
  }

  /** Toutes les voitures du monde (stationnées + trafic) — pour entrer dans un véhicule. */
  getCars(): Car[] {
    const out: Car[] = [...this.parked];
    for (const t of this.traffic) out.push(t.car);
    return out;
  }

  /** Retire une voiture du trafic (le joueur la conduit). Renvoie true si c'était une voiture du trafic. */
  claim(car: Car): boolean {
    const i = this.traffic.findIndex(t => t.car === car);
    if (i >= 0) { this.traffic.splice(i, 1); return true; }
    return false;
  }

  /** Distance du véhicule de trafic le plus proche (pour les collisions joueur). */
  nearestTraffic(x: number, z: number, maxDist: number): Car | null {
    let best: Car | null = null, bd = maxDist * maxDist;
    for (const t of this.traffic) {
      const dx = t.car.x - x, dz = t.car.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = t.car; }
    }
    return best;
  }
}
