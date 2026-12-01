/**
 * world.ts — génération procédurale de la ville de San Pelago.
 *
 * Quartiers : centre-ville (tours), résidentiel (maisons), industriel (entrepôts),
 * quartier populaire (immeubles anciens), villas (riche). Routes en grille avec
 * trottoirs, lampadaires, arbres. Collisions par AABB dans une grille spatiale.
 * Bâtiments fusionnés par matériau pour limiter les draw calls.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CITY } from "./config";

/* ------------------------------------------------------------------ */
/* PRNG déterministe                                                   */
/* ------------------------------------------------------------------ */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type District = "downtown" | "residentiel" | "industriel" | "populaire" | "villas";

export interface Road {
  /** axe : 0 = rue horizontale (le long de X), 1 = verticale (le long de Z) */
  axis: 0 | 1;
  /** coordonnée fixe (z si axis 0, x si axis 1) */
  at: number;
  /** position du début / fin le long de la rue */
  from: number;
  to: number;
}

export interface AABB { minX: number; minZ: number; maxX: number; maxZ: number; }

export interface ParkingSpot { x: number; z: number; rotY: number; }

export interface WorldData {
  group: THREE.Group;
  span: number;
  streets: number[];        // coordonnées des centres de rues (axe x et z identiques)
  roads: Road[];
  buildings: AABB[];      // collisions
  parkAreas: AABB[];
  treePositions: THREE.Vector3[];
  lampPositions: THREE.Vector3[];
  parkingSpots: ParkingSpot[];
  /** arbres (troncs/couronnes) pour les masquer selon le réglage végétation */
  treeMeshes: THREE.Object3D[];
  districtAt: (x: number, z: number) => District;
  colliders: SpatialHash;
  /** sol "walkable" : toujours y=0 partout pour cette version */
  groundY: number;
}

/* ------------------------------------------------------------------ */
/* Grille spatiale de collisions                                       */
/* ------------------------------------------------------------------ */

const CELL = 32;

export class SpatialHash {
  private cells = new Map<string, AABB[]>();

  private key(cx: number, cz: number): string { return cx + "," + cz; }

  insert(box: AABB): void {
    const x0 = Math.floor(box.minX / CELL), x1 = Math.floor(box.maxX / CELL);
    const z0 = Math.floor(box.minZ / CELL), z1 = Math.floor(box.maxZ / CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const k = this.key(cx, cz);
        let arr = this.cells.get(k);
        if (!arr) { arr = []; this.cells.set(k, arr); }
        arr.push(box);
      }
  }

  /** Renvoie les AABB proches du cercle (x,z,r) — résultat réutilisable, ne pas conserver. */
  query(x: number, z: number, r: number, out: AABB[]): AABB[] {
    out.length = 0;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.cells.get(this.key(cx, cz));
        if (arr) for (const b of arr) if (!out.includes(b)) out.push(b);
      }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* Textures procédurales (canvas)                                      */
/* ------------------------------------------------------------------ */

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}

function toTexture(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** verre de bureau : grille de fenêtres bleutées sur structure sombre */
function officeTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#2b3644"; g.fillRect(0, 0, 256, 256);
  const cell = 64;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const grad = g.createLinearGradient(0, y * cell, 0, y * cell + cell);
    grad.addColorStop(0, "#6f93b8"); grad.addColorStop(0.5, "#3d5a78"); grad.addColorStop(1, "#54749a");
    g.fillStyle = grad;
    g.fillRect(x * cell + 6, y * cell + 6, cell - 12, cell - 12);
    if (Math.random() < 0.3) { g.fillStyle = "rgba(255,240,190,0.35)"; g.fillRect(x * cell + 6, y * cell + 6, cell - 12, cell - 12); }
  }
  return toTexture(c);
}

/** immeuble ancien : brique + fenêtres */
function brickTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#8a5a44"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(60,30,20,0.35)"; g.lineWidth = 1;
  for (let y = 0; y < 256; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  const cw = 64, ch = 64;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = "#d9cfc0"; g.fillRect(x * cw + 12, y * ch + 14, cw - 24, ch - 24);
    g.fillStyle = "#3a4a58"; g.fillRect(x * cw + 16, y * ch + 18, cw - 32, ch - 32);
    g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(x * cw + 16, y * ch + 18, cw - 32, 8);
    g.fillStyle = "#6b4a38"; g.fillRect(x * cw + 12, y * ch + 10, cw - 24, 4);
  }
  return toTexture(c);
}

/** béton / panneaux modernes (résidentiel collectif) */
function concreteTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#b9b2a4"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${100 + Math.random() * 60 | 0},${95 + Math.random() * 55 | 0},${85 + Math.random() * 45 | 0},0.12)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const cw = 64, ch = 64;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = "#2f3d4c"; g.fillRect(x * cw + 14, y * ch + 12, cw - 28, ch - 26);
    g.fillStyle = "rgba(140,180,220,0.5)"; g.fillRect(x * cw + 14, y * ch + 12, cw - 28, 14);
    g.fillStyle = "#8f887a"; g.fillRect(x * cw + 10, y * ch + 8, cw - 20, 4);
  }
  return toTexture(c);
}

/** maison : bardage clair avec fenêtres */
function houseTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#e8e0d2"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 10) { g.fillStyle = "rgba(120,100,80,0.12)"; g.fillRect(0, y, 256, 2); }
  const cw = 128, ch = 128;
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    g.fillStyle = "#fdfbf5"; g.fillRect(x * cw + 28, y * ch + 26, cw - 56, ch - 52);
    g.fillStyle = "#5a7d9c"; g.fillRect(x * cw + 34, y * ch + 32, cw - 68, ch - 64);
    g.fillStyle = "rgba(255,255,255,0.4)"; g.fillRect(x * cw + 34, y * ch + 32, cw - 68, 16);
    g.fillStyle = "#fdfbf5"; g.fillRect(x * cw + cw / 2 - 3, y * ch + 32, 6, ch - 64);
  }
  return toTexture(c);
}

/** entrepôt : tôle ondulée + grandes portes */
function warehouseTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#7d838c"; g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) { g.fillStyle = "rgba(40,45,55,0.25)"; g.fillRect(x, 0, 3, 256); g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x + 4, 0, 2, 256); }
  g.fillStyle = "#5b626e"; g.fillRect(48, 120, 160, 136);
  g.strokeStyle = "#3c4149"; g.lineWidth = 3;
  for (let x = 48; x <= 208; x += 16) { g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 256); g.stroke(); }
  g.fillStyle = "#454b55"; g.fillRect(40, 112, 176, 10);
  return toTexture(c);
}

/** asphalte avec marquages */
function roadTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#33363b"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 40 + Math.random() * 30 | 0;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // ligne médiane pointillée
  g.fillStyle = "#c9b34a";
  for (let y = 0; y < 256; y += 64) g.fillRect(124, y, 8, 34);
  return toTexture(c);
}

function sidewalkTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  g.fillStyle = "#9a978f"; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    const v = 130 + Math.random() * 40 | 0;
    g.fillStyle = `rgba(${v},${v},${v - 6},0.3)`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  g.strokeStyle = "rgba(60,58,52,0.5)"; g.lineWidth = 3;
  g.strokeRect(0, 0, 128, 128);
  return toTexture(c);
}

function grassTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = "#5d7a42"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const r = Math.random();
    g.fillStyle = r < 0.5 ? "rgba(70,100,45,0.5)" : r < 0.8 ? "rgba(95,125,60,0.5)" : "rgba(120,140,70,0.4)";
    g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  return toTexture(c);
}

/* ------------------------------------------------------------------ */
/* Génération de la ville                                              */
/* ------------------------------------------------------------------ */

interface MatBucket { material: THREE.MeshStandardMaterial; geoms: THREE.BufferGeometry[]; }

/** remap les UV d'une boîte pour que la texture fasse ~`tileU` m horizontalement et `tileV` verticalement */
function boxUV(g: THREE.BoxGeometry, w: number, h: number, d: number, tileU: number, tileV: number): void {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)), nz = Math.abs(nor.getZ(i));
    const span = nx > 0.5 ? d : nz > 0.5 ? w : Math.max(w, d);
    // pour les faces horizontales (toit) : tuiles moyennes
    const u = uv.getX(i), v = uv.getY(i);
    if (ny(nor.getY(i)) > 0.5) uv.setXY(i, u * span / tileU, v * (Math.max(w, d)) / tileU);
    else uv.setXY(i, u * span / tileU, v * h / tileV);
  }
  function ny(y: number) { return Math.abs(y); }
}

export function buildCity(seed = 20261984): WorldData {
  const rnd = mulberry32(seed);
  const { N, BLOCK, ROAD, SIDEWALK } = CITY;
  const span = N * BLOCK + (N + 1) * ROAD;
  const half = span / 2;
  const asphalt = ROAD - SIDEWALK * 2;

  const group = new THREE.Group();
  const colliders = new SpatialHash();
  const buildings: AABB[] = [];
  const parkAreas: AABB[] = [];
  const treePositions: THREE.Vector3[] = [];
  const lampPositions: THREE.Vector3[] = [];
  const parkingSpots: ParkingSpot[] = [];
  const roads: Road[] = [];
  const treeMeshes: THREE.Object3D[] = [];

  // coordonnées des centres de rues
  const streets: number[] = [];
  for (let k = 0; k <= N; k++) streets.push(-half + ROAD / 2 + k * (BLOCK + ROAD));

  // --- sol : herbe + routes + trottoirs (fusionnés par matériau)
  const grassTex = grassTexture();
  const roadTex = roadTexture();
  const sideTex = sidewalkTexture();

  const groundMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 });
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 1 });

  const groundGeoms: THREE.BufferGeometry[] = [];
  const roadGeoms: THREE.BufferGeometry[] = [];
  const sideGeoms: THREE.BufferGeometry[] = [];

  {
    const g = new THREE.PlaneGeometry(span + 400, span + 400, 1, 1);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (span + 400) / 18, uv.getY(i) * (span + 400) / 18);
    groundGeoms.push(g);
  }

  for (const s of streets) {
    // rue horizontale (le long de X) à z = s
    {
      const g = new THREE.PlaneGeometry(span, asphalt);
      g.rotateX(-Math.PI / 2);
      boxUVFlat(g, span / 10, asphalt / 10);
      g.translate(0, 0.02, s);
      roadGeoms.push(g);
      for (const side of [-1, 1]) {
        const t = new THREE.PlaneGeometry(span, SIDEWALK);
        t.rotateX(-Math.PI / 2);
        boxUVFlat(t, span / 3, 1);
        t.translate(0, 0.04, s + side * (asphalt / 2 + SIDEWALK / 2));
        sideGeoms.push(t);
      }
      roads.push({ axis: 0, at: s, from: -half, to: half });
    }
    // rue verticale à x = s
    {
      const g = new THREE.PlaneGeometry(span, asphalt);
      g.rotateX(-Math.PI / 2);
      boxUVFlat(g, span / 10, asphalt / 10);
      g.rotateY(Math.PI / 2);
      g.translate(s, 0.02, 0);
      roadGeoms.push(g);
      for (const side of [-1, 1]) {
        const t = new THREE.PlaneGeometry(span, SIDEWALK);
        t.rotateX(-Math.PI / 2);
        boxUVFlat(t, span / 3, 1);
        t.rotateY(Math.PI / 2);
        t.translate(s + side * (asphalt / 2 + SIDEWALK / 2), 0.04, 0);
        sideGeoms.push(t);
      }
      roads.push({ axis: 1, at: s, from: -half, to: half });
    }
  }

  function boxUVFlat(g: THREE.BufferGeometry, su: number, sv: number): void {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }

  // --- quartiers
  function districtOf(bi: number, bj: number): District {
    // bi : index le long de X, bj : le long de Z (0 = -half côté)
    const ci = Math.abs(bi - (N - 1) / 2), cj = Math.abs(bj - (N - 1) / 2);
    if (ci <= 1 && cj <= 1) return "downtown";
    if (bj <= 1 && bi <= 2) return "industriel";
    if (bj >= N - 2) return "villas";
    if (bi >= N - 3 && cj <= 1) return "populaire";
    return "residentiel";
  }
  const districtAt = (x: number, z: number): District => {
    const bi = Math.floor((x + half - ROAD) / (BLOCK + ROAD));
    const bj = Math.floor((z + half - ROAD) / (BLOCK + ROAD));
    return districtOf(Math.min(Math.max(bi, 0), N - 1), Math.min(Math.max(bj, 0), N - 1));
  };

  // matériaux de bâtiments (tinte par couleur de sommet pour varier sans multiplier les textures)
  const buckets: Record<string, MatBucket> = {
    office:    { material: new THREE.MeshStandardMaterial({ map: officeTexture(), vertexColors: true, roughness: 0.35, metalness: 0.55 }), geoms: [] },
    brick:     { material: new THREE.MeshStandardMaterial({ map: brickTexture(), vertexColors: true, roughness: 0.9 }), geoms: [] },
    concrete:  { material: new THREE.MeshStandardMaterial({ map: concreteTexture(), vertexColors: true, roughness: 0.85 }), geoms: [] },
    house:     { material: new THREE.MeshStandardMaterial({ map: houseTexture(), vertexColors: true, roughness: 0.8 }), geoms: [] },
    warehouse: { material: new THREE.MeshStandardMaterial({ map: warehouseTexture(), vertexColors: true, roughness: 0.7, metalness: 0.3 }), geoms: [] },
  };
  const tint = new THREE.Color();
  /** tuiles de texture par matériau (fenêtres plus petites sur les maisons) */
  const TILES: Record<string, [number, number]> = {
    office: [6, 8], brick: [6, 8], concrete: [6, 8], house: [3.2, 3.2], warehouse: [10, 6],
  };
  function addBuilding(bucket: string, x: number, z: number, w: number, h: number, d: number, color: number): void {
    const [tileU, tileV] = TILES[bucket] ?? [6, 8];
    const g = new THREE.BoxGeometry(w, h, d);
    boxUV(g, w, h, d, tileU, tileV);
    g.translate(x, h / 2, z);
    tint.setHex(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { colors[i * 3] = tint.r; colors[i * 3 + 1] = tint.g; colors[i * 3 + 2] = tint.b; }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    buckets[bucket].geoms.push(g);
    // toiture en pavillon pour les maisons
    if (bucket === "house") {
      const roofH = Math.min(w, d) * 0.42;
      const roof = new THREE.ConeGeometry(Math.SQRT1_2, roofH, 4, 1);
      roof.rotateY(Math.PI / 4);
      roof.scale(w * 0.78, 1, d * 0.78);
      roof.translate(x, h + roofH / 2 - 0.04, z);
      const rn = roof.attributes.position.count;
      const rc = new Float32Array(rn * 3);
      const roofCol = new THREE.Color().setHSL(0.07 + rnd() * 0.04, 0.35, 0.28 + rnd() * 0.1);
      for (let i = 0; i < rn; i++) { rc[i * 3] = roofCol.r; rc[i * 3 + 1] = roofCol.g; rc[i * 3 + 2] = roofCol.b; }
      roof.setAttribute("color", new THREE.BufferAttribute(rc, 3));
      const uv = roof.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
      buckets[bucket].geoms.push(roof);
    }
    const box: AABB = { minX: x - w / 2, minZ: z - d / 2, maxX: x + w / 2, maxZ: z + d / 2 };
    buildings.push(box);
    colliders.insert(box);
    // toiture : petite structure technique (AC, réservoir…) dans le même bucket
    if (rnd() < 0.7) {
      const rw = 1.5 + rnd() * 2, rh = 0.8 + rnd() * 1.2, rd = 1.5 + rnd() * 2;
      const rg = new THREE.BoxGeometry(rw, rh, rd);
      boxUV(rg, rw, rh, rd, 4, 4);
      rg.translate(x + (rnd() - 0.5) * (w / 3), h + rh / 2, z + (rnd() - 0.5) * (d / 3));
      const rn = rg.attributes.position.count;
      const rc = new Float32Array(rn * 3);
      const grey = 0.35 + rnd() * 0.2;
      for (let i = 0; i < rn; i++) { rc[i * 3] = grey; rc[i * 3 + 1] = grey; rc[i * 3 + 2] = grey * 1.05; }
      rg.setAttribute("color", new THREE.BufferAttribute(rc, 3));
      buckets[bucket].geoms.push(rg);
    }
  }

  const paletteOffice = [0xffffff, 0xdfe7ee, 0xcfd9e4, 0xe8ecf2, 0xb9c7d6];
  const paletteBrick = [0xffffff, 0xe8d8c8, 0xd8c0a8, 0xc8a888, 0xf0e0d0];
  const paletteConcrete = [0xffffff, 0xe0dcd0, 0xd0ccc0, 0xc8c4b8];
  const paletteHouse = [0xffffff, 0xf8f0e0, 0xe8f0f8, 0xf8e8e0, 0xf0f0e8, 0xe8e8f0];
  const paletteWarehouse = [0xffffff, 0xd8dce2, 0xc8ccd4, 0xb8bcc4];

  const pick = <T,>(arr: T[]): T => arr[(rnd() * arr.length) | 0];

  for (let bi = 0; bi < N; bi++) for (let bj = 0; bj < N; bj++) {
    const cx = -half + ROAD + BLOCK / 2 + bi * (BLOCK + ROAD);
    const cz = -half + ROAD + BLOCK / 2 + bj * (BLOCK + ROAD);
    const district = districtOf(bi, bj);
    const inner = BLOCK - SIDEWALK * 2; // zone constructible ~50 m
    const io = SIDEWALK;

    if (district === "downtown") {
      // 1 grande tour ou 2 tours par bloc
      const nT = rnd() < 0.5 ? 1 : 2;
      for (let t = 0; t < nT; t++) {
        const w = nT === 1 ? 26 + rnd() * 12 : 16 + rnd() * 6;
        const d = nT === 1 ? 26 + rnd() * 12 : 16 + rnd() * 6;
        const h = 55 + rnd() * 65;
        const ox = nT === 1 ? 0 : (t === 0 ? -12 : 12);
        const oz = nT === 1 ? 0 : (t === 0 ? -12 : 12);
        addBuilding("office", cx + ox, cz + oz, w, h, d, pick(paletteOffice));
      }
      // arbres d'alignement (bord du bloc, hors zone bâtie)
      for (let k = 0; k < 3; k++) {
        treePositions.push(new THREE.Vector3(cx - inner / 2 + 4 + k * (inner / 3), 0, cz - inner / 2 - 1.5));
        treePositions.push(new THREE.Vector3(cx - inner / 2 + 4 + k * (inner / 3), 0, cz + inner / 2 + 1.5));
      }
    } else if (district === "industriel") {
      const w = inner - 6 - rnd() * 6, d = inner - 6 - rnd() * 6;
      addBuilding("warehouse", cx, cz, w, 9 + rnd() * 4, d, pick(paletteWarehouse));
      if (rnd() < 0.6) {
        // second entrepôt plus petit
        addBuilding("warehouse", cx + (rnd() - 0.5) * 8, cz + (rnd() - 0.5) * 8, w * 0.5, 6 + rnd() * 3, d * 0.5, pick(paletteWarehouse));
      }
      for (let k = 0; k < 2; k++) treePositions.push(new THREE.Vector3(cx + (rnd() - 0.5) * inner, 0, cz + (rnd() - 0.5) * inner));
    } else if (district === "villas") {
      // 4 grandes villas avec jardins
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const vx = cx + sx * inner * 0.25, vz = cz + sz * inner * 0.25;
        const w = 14 + rnd() * 5, d = 12 + rnd() * 5, h = 5 + rnd() * 3;
        addBuilding("house", vx, vz, w, h, d, pick(paletteHouse));
        // piscine (au-delà de l'emprise de la villa)
        const pool: AABB = { minX: vx + 3, minZ: vz + 10, maxX: vx + 11, maxZ: vz + 15 };
        parkAreas.push(pool);
      }
      for (let k = 0; k < 5; k++) treePositions.push(new THREE.Vector3(cx + (rnd() - 0.5) * inner, 0, cz + (rnd() - 0.5) * inner));
    } else if (district === "populaire") {
      // immeubles anciens en L ou barre
      if (rnd() < 0.5) {
        addBuilding("brick", cx, cz - inner * 0.22, inner - 8, 18 + rnd() * 10, 16, pick(paletteBrick));
        addBuilding("brick", cx - inner * 0.22, cz + inner * 0.1, 16, 14 + rnd() * 8, inner * 0.5, pick(paletteBrick));
      } else {
        addBuilding("brick", cx, cz, inner - 10 - rnd() * 6, 20 + rnd() * 12, 18 + rnd() * 6, pick(paletteBrick));
      }
      if (rnd() < 0.4) { // petit parc
        const park: AABB = { minX: cx + 6, minZ: cz + 6, maxX: cx + 18, maxZ: cz + 18 };
        parkAreas.push(park);
        for (let k = 0; k < 4; k++) treePositions.push(new THREE.Vector3(park.minX + 2 + rnd() * 10, 0, park.minZ + 2 + rnd() * 10));
      }
    } else {
      // résidentiel : maisons individuelles en rangée
      const rows = 2;
      for (let r = 0; r < rows; r++) {
        const zrow = cz + (r === 0 ? -1 : 1) * inner * 0.24;
        const nH = 3;
        for (let hh = 0; hh < nH; hh++) {
          const xrow = cx - inner * 0.32 + hh * inner * 0.32;
          const w = 11 + rnd() * 3, d = 10 + rnd() * 3, h = 4.5 + rnd() * 2;
          addBuilding("house", xrow, zrow, w, h, d, pick(paletteHouse));
          if (rnd() < 0.8) treePositions.push(new THREE.Vector3(xrow + w / 2 + 2.5, 0, zrow + (rnd() - 0.5) * 6));
        }
      }
      if (rnd() < 0.35) { // parc résidentiel
        const park: AABB = { minX: cx - 10, minZ: cz - 8, maxX: cx + 10, maxZ: cz + 8 };
        parkAreas.push(park);
        for (let k = 0; k < 5; k++) treePositions.push(new THREE.Vector3(park.minX + 2 + rnd() * 16, 0, park.minZ + 2 + rnd() * 12));
      }
    }
  }

  // fusion des bâtiments par matériau
  for (const key of Object.keys(buckets)) {
    const b = buckets[key];
    if (!b.geoms.length) continue;
    const merged = mergeGeometries(b.geoms, false);
    const mesh = new THREE.Mesh(merged, b.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    for (const g of b.geoms) g.dispose();
  }

  // sols
  const groundMesh = new THREE.Mesh(mergeGeometries(groundGeoms, false), groundMat);
  groundMesh.receiveShadow = true;
  const roadMesh = new THREE.Mesh(mergeGeometries(roadGeoms, false), roadMat);
  roadMesh.receiveShadow = true;
  const sideMesh = new THREE.Mesh(mergeGeometries(sideGeoms, false), sideMat);
  sideMesh.receiveShadow = true;
  group.add(groundMesh, roadMesh, sideMesh);

  // --- lampadaires le long des rues
  const lampSpacing = 30;
  for (const s of streets) {
    for (let p = -half + 12; p < half - 12; p += lampSpacing) {
      lampPositions.push(new THREE.Vector3(p, 0, s - asphalt / 2 - SIDEWALK / 2));
      lampPositions.push(new THREE.Vector3(p + lampSpacing / 2, 0, s + asphalt / 2 + SIDEWALK / 2));
      lampPositions.push(new THREE.Vector3(s - asphalt / 2 - SIDEWALK / 2, 0, p + lampSpacing / 2));
      lampPositions.push(new THREE.Vector3(s + asphalt / 2 + SIDEWALK / 2, 0, p));
    }
  }
  {
    const pole = new THREE.CylinderGeometry(0.09, 0.12, 5.4, 6);
    pole.translate(0, 2.7, 0);
    const arm = new THREE.BoxGeometry(1.4, 0.09, 0.09);
    arm.translate(0.6, 5.3, 0);
    const head = new THREE.BoxGeometry(0.55, 0.14, 0.22);
    head.translate(1.2, 5.24, 0);
    const g = mergeGeometries([pole, arm, head], false);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.6, metalness: 0.6 });
    const lamps = new THREE.InstancedMesh(g, mat, lampPositions.length);
    const m = new THREE.Matrix4();
    lampPositions.forEach((pos, i) => {
      m.makeRotationY((i % 2) * Math.PI); // bras orienté vers la route
      m.setPosition(pos.x, 0, pos.z);
      lamps.setMatrixAt(i, m);
    });
    lamps.castShadow = true;
    group.add(lamps);
    const lampBox: AABB = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 }; // évite une alloc par lampadaire
    for (const pos of lampPositions) {
      lampBox.minX = pos.x - 0.15; lampBox.maxX = pos.x + 0.15;
      lampBox.minZ = pos.z - 0.15; lampBox.maxZ = pos.z + 0.15;
      colliders.insert({ ...lampBox });
    }
  }

  // --- arbres (troncs + couronnes instanciés)
  const trunkG = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6);
  trunkG.translate(0, 1.3, 0);
  const crownG = new THREE.IcosahedronGeometry(2.1, 1);
  crownG.translate(0, 4.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 1 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x4e7a35, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkG, trunkMat, treePositions.length);
  const crowns = new THREE.InstancedMesh(crownG, crownMat, treePositions.length);
  {
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    treePositions.forEach((pos, i) => {
      const s = 0.8 + rnd() * 0.6;
      m.makeScale(s, s * (0.9 + rnd() * 0.3), s);
      m.setPosition(pos.x, 0, pos.z);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      col.setHSL(0.28 + rnd() * 0.06, 0.5, 0.3 + rnd() * 0.12);
      crowns.setColorAt(i, col);
    });
    trunks.castShadow = true; crowns.castShadow = true;
    group.add(trunks, crowns);
    treeMeshes.push(trunks, crowns);
    for (const pos of treePositions) {
      colliders.insert({ minX: pos.x - 0.35, minZ: pos.z - 0.35, maxX: pos.x + 0.35, maxZ: pos.z + 0.35 });
    }
  }

  // --- plans d'eau (piscines des villas)
  {
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f9fc8, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.9 });
    const waters: THREE.BufferGeometry[] = [];
    const rims: THREE.BufferGeometry[] = [];
    for (const p of parkAreas) {
      const w = p.maxX - p.minX, d = p.maxZ - p.minZ;
      const cx = (p.minX + p.maxX) / 2, cz = (p.minZ + p.maxZ) / 2;
      const rim = new THREE.BoxGeometry(w + 1.2, 0.5, d + 1.2);
      rim.translate(cx, 0.25, cz);
      rims.push(rim);
      const water = new THREE.PlaneGeometry(w, d);
      water.rotateX(-Math.PI / 2);
      water.translate(cx, 0.42, cz);
      waters.push(water);
    }
    if (waters.length) {
      group.add(new THREE.Mesh(mergeGeometries(rims, false), rimMat));
      group.add(new THREE.Mesh(mergeGeometries(waters, false), waterMat));
    }
  }

  // --- places de parking le long des rues (voitures stationnées)
  for (const s of streets) {
    for (let p = -half + 20; p < half - 20; p += 14) {
      if (rnd() < 0.75) parkingSpots.push({ x: p, z: s + asphalt / 2 + SIDEWALK + 1.2, rotY: Math.PI / 2 });
      if (rnd() < 0.75) parkingSpots.push({ x: s - asphalt / 2 - SIDEWALK - 1.2, z: p + 7, rotY: 0 });
    }
  }

  // --- limites de la ville (murs invisibles)
  const B = 60; // marge au-delà de la ville
  colliders.insert({ minX: -half - B, minZ: -half - B - 10, maxX: half + B, maxZ: -half - 8 });
  colliders.insert({ minX: -half - B, minZ: half + 8, maxX: half + B, maxZ: half + B + 10 });
  colliders.insert({ minX: -half - B - 10, minZ: -half - B, maxX: -half - 8, maxZ: half + B });
  colliders.insert({ minX: half + 8, minZ: -half - B, maxX: half + B + 10, maxZ: half + B });

  return {
    group, span, streets, roads, buildings, parkAreas,
    treePositions, lampPositions, parkingSpots, treeMeshes, districtAt, colliders, groundY: 0,
  };
}

/* ------------------------------------------------------------------ */
/* Aide : cercle contre AABBs (résolution de collision)              */
/* ------------------------------------------------------------------ */

const queryOut: AABB[] = [];

/** Pousse le cercle (x,z,r) hors des boîtes. Renvoie true s'il y a eu contact. */
export function resolveCircle(colliders: SpatialHash, x: number, z: number, r: number): { x: number; z: number; hit: boolean } {
  colliders.query(x, z, r + 1, queryOut);
  let nx = x, nz = z, hit = false;
  for (const b of queryOut) {
    const cx = Math.max(b.minX, Math.min(nx, b.maxX));
    const cz = Math.max(b.minZ, Math.min(nz, b.maxZ));
    const dx = nx - cx, dz = nz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      hit = true;
      const d = Math.sqrt(d2) || 0.0001;
      const push = (r - d) / d;
      if (d2 > 0.000001) { nx += dx * push; nz += dz * push; }
      else {
        // centre à l'intérieur : pousser vers le côté le plus proche
        const l = nx - b.minX, ri = b.maxX - nx, t = nz - b.minZ, bo = b.maxZ - nz;
        const m = Math.min(l, ri, t, bo);
        if (m === l) nx = b.minX - r; else if (m === ri) nx = b.maxX + r;
        else if (m === t) nz = b.minZ - r; else nz = b.maxZ + r;
      }
    }
  }
  return { x: nx, z: nz, hit };
}
