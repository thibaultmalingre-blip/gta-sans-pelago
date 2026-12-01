/**
 * config.ts — réglages globaux du jeu San Pelago.
 */

export const INPUT_CONFIG = {
  MOUSE_SENS_X: 0.0026,
  MOUSE_SENS_Y: 0.0022,
  INVERT_X: false,
  INVERT_Y: false,
} as const;

/* ------------------------------------------------------------------ */
/* Ville                                                               */
/* ------------------------------------------------------------------ */

export const CITY = {
  /** nombre de blocs par côté */
  N: 9,
  /** taille d'un bloc (bâtiments) en mètres */
  BLOCK: 56,
  /** largeur d'une rue en mètres (trottoirs compris) */
  ROAD: 16,
  /** trottoir */
  SIDEWALK: 3,
} as const;

/** Profils graphiques — chaque réglage a un effet réel sur le rendu. */
export type QualityPreset = "tres-faible" | "faible" | "moyen" | "eleve" | "ultra" | "personnalise";

export interface QualitySettings {
  preset: QualityPreset;
  /** ratio de pixels (dpr) — la "résolution" */
  pixelRatio: number;
  /** ombres dynamiques */
  shadows: boolean;
  shadowSize: number;
  /** distance d'affichage (m) : au-delà, les petits éléments sont cachés */
  viewDistance: number;
  /** densité du trafic (0..1) */
  trafficDensity: number;
  /** densité des piétons (0..1) */
  pedDensity: number;
  /** végétation détaillée */
  vegetation: boolean;
  /** effets de post-traitement (bloom, vignette via CSS/canvas) */
  postFX: boolean;
  /** anti-crénelage MSAA samples */
  antialias: boolean;
}

export const PRESETS: Record<Exclude<QualityPreset, "personnalise">, Omit<QualitySettings, "preset">> = {
  "tres-faible": { pixelRatio: 0.75, shadows: false, shadowSize: 0, viewDistance: 90, trafficDensity: 0.45, pedDensity: 0.4, vegetation: false, postFX: false, antialias: false },
  faible:        { pixelRatio: 1,    shadows: false, shadowSize: 0, viewDistance: 130, trafficDensity: 0.65, pedDensity: 0.6,  vegetation: true,  postFX: false, antialias: false },
  moyen:         { pixelRatio: 1.25, shadows: true,  shadowSize: 1024, viewDistance: 180, trafficDensity: 0.8, pedDensity: 0.75, vegetation: true, postFX: true, antialias: false },
  eleve:         { pixelRatio: 1.6,  shadows: true,  shadowSize: 2048, viewDistance: 240, trafficDensity: 0.85, pedDensity: 0.8, vegetation: true, postFX: true, antialias: true },
  ultra:         { pixelRatio: 2,    shadows: true,  shadowSize: 2048, viewDistance: 320, trafficDensity: 1, pedDensity: 1, vegetation: true, postFX: true, antialias: true },
};

export const DEFAULT_QUALITY: QualityPreset = "faible"; // profil par défaut : Chromebook ARM

export interface GameSettings extends QualitySettings {
  masterVolume: number; // 0..1
  musicVolume: number;  // 0..1
  showFps: boolean;
  limitFps: boolean;
  cameraShake: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  ...PRESETS[DEFAULT_QUALITY],
  preset: DEFAULT_QUALITY,
  masterVolume: 0.8,
  musicVolume: 0.5,
  showFps: true,
  limitFps: false,
  cameraShake: true,
};
