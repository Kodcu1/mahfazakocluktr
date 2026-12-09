import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type {
  CharacterAnimationState,
  CharacterAppearanceConfig,
  CharacterCatalogItem,
  CharacterGenderAppearance,
} from '../../types';
import { DEFAULT_CHARACTER_CATALOG } from '../../config/fantasyAcademyCatalog';
import { buildStudyAnimationClips } from './studyAnimationBuilder';
import { buildStudyRoomScene, type StudyRoomSceneHandles } from './studyRoomSceneBuilder';

THREE.Cache.enabled = true;

export const FRAME_COLOR_MAP: Record<string, { main: string; glow: string }> = {
  'frame-obsidian': { main: '#64748B', glow: '#94A3B8' },
  'frame-oak-scroll': { main: '#B45309', glow: '#FCD34D' },
  'frame-cobalt': { main: '#0EA5E9', glow: '#38BDF8' },
  'frame-silver-compass': { main: '#CBD5E1', glow: '#E2E8F0' },
  'frame-emerald': { main: '#10B981', glow: '#34D399' },
  'frame-amethyst': { main: '#8B5CF6', glow: '#A78BFA' },
  'frame-crimson-arena': { main: '#F43F5E', glow: '#FB7185' },
  'frame-sunfire': { main: '#F59E0B', glow: '#FDE68A' },
  'frame-frost-crown': { main: '#22D3EE', glow: '#A5F3FC' },
  'frame-rose-princess': { main: '#F472B6', glow: '#FBCFE8' },
  'frame-celestial-prism': { main: '#E879F9', glow: '#F5D0FE' },
  'frame-astral-nebula': { main: '#818CF8', glow: '#C7D2FE' },
  'frame-kuzgun-sezon': { main: '#14B8A6', glow: '#5EEAD4' },
};

function resolveFinishMaterialProps(
  finish: CharacterCatalogItem['materialFinish'],
  emissiveHex: string
): { roughness: number; metalness: number; emissive?: string; emissiveIntensity: number } {
  switch (finish) {
    case 'metallic':
      return { roughness: 0.25, metalness: 0.78, emissive: emissiveHex, emissiveIntensity: 0.08 };
    case 'satin':
      return { roughness: 0.44, metalness: 0.16, emissiveIntensity: 0 };
    case 'crystal':
      return { roughness: 0.16, metalness: 0.34, emissive: emissiveHex, emissiveIntensity: 0.24 };
    case 'runic':
      return { roughness: 0.34, metalness: 0.38, emissive: emissiveHex, emissiveIntensity: 0.34 };
    case 'celestial':
      return { roughness: 0.18, metalness: 0.56, emissive: emissiveHex, emissiveIntensity: 0.46 };
    case 'matte':
    default:
      return { roughness: 0.8, metalness: 0.06, emissiveIntensity: 0 };
  }
}

export interface LoadedHeroRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<CharacterAnimationState, THREE.AnimationAction>>;
  activeState: CharacterAnimationState;
  setAnimationState: (next: CharacterAnimationState, immediate?: boolean) => void;
  update: (dt: number, elapsedSec: number, reducedMotion: boolean, isPaused?: boolean) => void;
  dispose: () => void;
  diagnostics: {
    skinnedMeshCount: number;
    boneCount: number;
    clipNames: string[];
    topHeight?: number;
  };
}

const ASSET_PATHS = {
  femaleBase: '/assets/characters/hero_female_base.glb',
  maleBase: '/assets/characters/hero_male_base.glb',
  hairstyles: '/assets/characters/hero_hairstyles.glb',
  femaleOutfits: '/assets/characters/female_outfits.glb',
  maleOutfits: '/assets/characters/male_outfits.glb',
  animations: '/assets/characters/academy_animations.glb',
} as const;

const ANIM_CLIP_MAP: Record<CharacterAnimationState, { primary: string; fallback: string; loop: boolean; timeScale?: number }> = {
  idle: { primary: 'Idle_Loop', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  walk: { primary: 'Walk_Loop', fallback: 'Walk_Formal_Loop', loop: true, timeScale: 1 },
  run: { primary: 'Jog_Fwd_Loop', fallback: 'Sprint_Loop', loop: true, timeScale: 1 },
  victory: { primary: 'Yes', fallback: 'Sword_Attack', loop: true, timeScale: 1 },
  celebration: { primary: 'Dance_Loop', fallback: 'Yes', loop: true, timeScale: 1 },
  equip: { primary: 'Idle_FoldArms_Loop', fallback: 'Interact', loop: true, timeScale: 1 },
  level_up: { primary: 'Spell_Simple_Shoot', fallback: 'Jump_Start', loop: true, timeScale: 0.92 },
  chest_reward: { primary: 'Chest_Open', fallback: 'Interact', loop: true, timeScale: 0.95 },
  greeting: { primary: 'Idle_Talking_Loop', fallback: 'Yes', loop: true, timeScale: 1 },
  study_prepare: { primary: 'Study_Prepare', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  study_write: { primary: 'Study_Write', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  study_read: { primary: 'Study_Read', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  study_think: { primary: 'Study_Think', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  study_break_stretch: { primary: 'Study_Break_Stretch', fallback: 'Idle_Loop', loop: true, timeScale: 1 },
  study_break_drink: { primary: 'Study_Break_Drink', fallback: 'Idle_Talking_Loop', loop: true, timeScale: 1 },
};

const sharedLoader = new GLTFLoader();
sharedLoader.setMeshoptDecoder(MeshoptDecoder);

const gltfCache = new Map<string, Promise<GLTF>>();
const dynamicTextureCache = new Map<string, THREE.CanvasTexture>();

function loadCachedGlb(url: string): Promise<GLTF> {
  let pending = gltfCache.get(url);
  if (!pending) {
    pending = sharedLoader.loadAsync(url).catch((err) => {
      gltfCache.delete(url);
      throw err;
    });
    gltfCache.set(url, pending);
  }
  return pending;
}

export function preloadHeroGenderAssets(gender: CharacterGenderAppearance): void {
  void loadCachedGlb(gender === 'kiz' ? ASSET_PATHS.femaleBase : ASSET_PATHS.maleBase);
  void loadCachedGlb(gender === 'kiz' ? ASSET_PATHS.femaleOutfits : ASSET_PATHS.maleOutfits);
  void loadCachedGlb(ASSET_PATHS.hairstyles);
  void loadCachedGlb(ASSET_PATHS.animations);
}

/**
 * Computes a neutral-calibrated tint against the Quaternius Light BaseColor peach reference (#F3C6A5)
 * so all 5 skin swatches produce natural realistic skin shading without oversaturation.
 */
function computeCalibratedSkinMultiplier(hex: string): THREE.Color {
  const target = new THREE.Color(hex);
  const ref = new THREE.Color('#F3C6A5');
  const r = THREE.MathUtils.clamp(target.r / Math.max(0.08, ref.r), 0.38, 1.18);
  const g = THREE.MathUtils.clamp(target.g / Math.max(0.08, ref.g), 0.34, 1.16);
  const b = THREE.MathUtils.clamp(target.b / Math.max(0.08, ref.b), 0.30, 1.18);
  return new THREE.Color(r, g, b);
}

function liftDarkHairTint(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (lum < 0.015) {
    // Pure black hair: subtle charcoal-indigo lift so specular anime highlights remain visible
    return new THREE.Color('#272B3A');
  }
  if (lum < 0.055) {
    // Dark brown / deep burgundy: scale luminance gently while preserving true hue
    const boost = 0.055 / Math.max(0.015, lum);
    return new THREE.Color(
      Math.min(1, c.r * boost),
      Math.min(1, c.g * boost),
      Math.min(1, c.b * boost)
    );
  }
  return c;
}

function getSoftBlushTexture(tintHex = '#F43F5E'): THREE.CanvasTexture | null {
  const key = `blush:${tintHex}`;
  const cached = dynamicTextureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = new THREE.Color(tintHex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.52)`);
  grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.22)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  dynamicTextureCache.set(key, tex);
  return tex;
}

/**
 * Generates an iris-only recolored eye texture on an offscreen canvas with luminous gradient ring
 * and crisp dual anime catchlights for stylized Fantasy Academy characters.
 */
function getRecoloredEyeTexture(sourceMap: THREE.Texture, eyeHex: string, isFemale = true): THREE.Texture {
  const key = `eye:${eyeHex}:${isFemale ? 'f' : 'm'}:anime_v1`;
  const cached = dynamicTextureCache.get(key);
  if (cached) return cached;

  const img = sourceMap.image as HTMLImageElement | ImageBitmap | undefined;
  if (!img || typeof document === 'undefined') return sourceMap;

  const w = img.width || 256;
  const h = img.height || 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceMap;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const target = new THREE.Color(eyeHex);
  const lighter = target.clone().lerp(new THREE.Color('#FFFFFF'), 0.38);
  const darker = target.clone().multiplyScalar(0.5);

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;
  let midColHits = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r - b > 22 && r > 45) {
      const px = (i / 4) % w;
      const py = Math.floor(i / 4 / w);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (Math.abs(px - w * 0.5) <= 2) midColHits++;

      const shade = THREE.MathUtils.clamp((0.299 * r + 0.587 * g + 0.114 * b) / 108, 0.44, 1.55);
      const isLowerHalf = py > h * 0.5;
      const irisTone = isLowerHalf ? lighter : target;
      d[i] = Math.min(255, Math.round(irisTone.r * 255 * shade));
      d[i + 1] = Math.min(255, Math.round(irisTone.g * 255 * shade));
      d[i + 2] = Math.min(255, Math.round(irisTone.b * 255 * shade));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  if (maxX > minX && maxY > minY) {
    const drawAnimeIrisAccents = (cx: number, cy: number, radius: number) => {
      ctx.save();
      // Defined anime limbal ring around iris edge for depth
      ctx.strokeStyle = `rgba(${Math.round(darker.r * 255)}, ${Math.round(darker.g * 255)}, ${Math.round(darker.b * 255)}, 0.62)`;
      ctx.lineWidth = Math.max(1.5, radius * 0.15);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.92, 0, Math.PI * 2);
      ctx.stroke();

      // Primary upper anime specular catchlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.beginPath();
      ctx.arc(cx - radius * 0.3, cy - radius * 0.3, Math.max(2.4, radius * (isFemale ? 0.25 : 0.21)), 0, Math.PI * 2);
      ctx.fill();

      // Secondary lower light reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(cx + radius * 0.26, cy + radius * 0.26, Math.max(1.4, radius * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    if (midColHits === 0 && spanX > w * 0.35) {
      const rRadius = Math.max(7, spanY * 0.36);
      drawAnimeIrisAccents(minX + spanX * 0.22, (minY + maxY) * 0.5, rRadius);
      drawAnimeIrisAccents(maxX - spanX * 0.22, (minY + maxY) * 0.5, rRadius);
    } else {
      const rRadius = Math.max(7, Math.min(spanX, spanY) * 0.4);
      drawAnimeIrisAccents((minX + maxX) * 0.5, (minY + maxY) * 0.5, rRadius);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = sourceMap.flipY;
  tex.needsUpdate = true;
  dynamicTextureCache.set(key, tex);
  return tex;
}

/**
 * Recolors fabric/tunic areas on the Quaternius Peasant / Ranger BaseColor texture
 * while keeping leather straps, belts, skin/gloves, and steel buckles intact!
 */
function getRecoloredOutfitTexture(
  sourceMap: THREE.Texture,
  cacheKey: string,
  palette: {
    fabricHex: string;
    trimHex?: string;
    mode: 'ranger' | 'peasant';
  }
): THREE.Texture {
  const fullKey = `${cacheKey}:${palette.fabricHex}:${palette.trimHex || ''}`;
  const cached = dynamicTextureCache.get(fullKey);
  if (cached) return cached;

  const img = sourceMap.image as HTMLImageElement | ImageBitmap | undefined;
  if (!img || typeof document === 'undefined') return sourceMap;

  const w = img.width || 512;
  const h = img.height || 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceMap;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const fab = new THREE.Color(palette.fabricHex);
  const trim = new THREE.Color(palette.trimHex || palette.fabricHex);

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

    if (palette.mode === 'ranger') {
      // Shift green fabric tunic & trousers (g noticeably higher than r & b)
      if (g > r + 10 && g > b + 8) {
        const lum = THREE.MathUtils.clamp((0.299 * r + 0.587 * g + 0.114 * b) / 145, 0.35, 1.35);
        d[i] = Math.min(255, Math.round(fab.r * 255 * lum));
        d[i + 1] = Math.min(255, Math.round(fab.g * 255 * lum));
        d[i + 2] = Math.min(255, Math.round(fab.b * 255 * lum));
      }
    } else {
      // Peasant base: bright ivory/cream shirt + warm ochre tunic -> tint fabric cleanly, keep dark brown leather & silver
      const lumVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const isWarmCloth = r >= g - 4 && g >= b && lumVal > 110 && sat > 0.12 && sat < 0.72;
      const isCreamSleeve = lumVal > 175 && sat < 0.35;
      if (isCreamSleeve) {
        const lum = THREE.MathUtils.clamp(lumVal / 215, 0.55, 1.15);
        d[i] = Math.min(255, Math.round(trim.r * 255 * lum));
        d[i + 1] = Math.min(255, Math.round(trim.g * 255 * lum));
        d[i + 2] = Math.min(255, Math.round(trim.b * 255 * lum));
      } else if (isWarmCloth) {
        const lum = THREE.MathUtils.clamp(lumVal / 155, 0.4, 1.25);
        d[i] = Math.min(255, Math.round(fab.r * 255 * lum));
        d[i + 1] = Math.min(255, Math.round(fab.g * 255 * lum));
        d[i + 2] = Math.min(255, Math.round(fab.b * 255 * lum));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = sourceMap.flipY;
  tex.needsUpdate = true;
  dynamicTextureCache.set(fullKey, tex);
  return tex;
}

/**
 * Strips torso/arm/leg geometry from the full-body base character mesh so ONLY the detailed
 * anatomical Head and Neck remain visible — guaranteeing zero body skin clipping through RPG outfits.
 */
function maskBodyMeshToHeadAndNeck(skinnedMesh: THREE.SkinnedMesh): THREE.BufferGeometry {
  const allowedBones = new Set(['Head', 'neck_01']);
  const allowedIndices = new Set<number>();
  skinnedMesh.skeleton.bones.forEach((b, idx) => {
    if (allowedBones.has(b.name)) allowedIndices.add(idx);
  });

  const geom = skinnedMesh.geometry.clone();
  const idxAttr = geom.getIndex();
  const skinIdx = geom.getAttribute('skinIndex');
  const skinW = geom.getAttribute('skinWeight');
  const pos = geom.getAttribute('position');
  if (!skinIdx || !skinW || !pos) return geom;

  const newIndices: number[] = [];
  const count = idxAttr ? idxAttr.count : pos.count;
  const getV = (i: number) => (idxAttr ? idxAttr.getX(i) : i);

  const isVertexKept = (vi: number): boolean => {
    let w = 0;
    if (allowedIndices.has(skinIdx.getX(vi))) w += skinW.getX(vi);
    if (allowedIndices.has(skinIdx.getY(vi))) w += skinW.getY(vi);
    if (allowedIndices.has(skinIdx.getZ(vi))) w += skinW.getZ(vi);
    if (allowedIndices.has(skinIdx.getW(vi))) w += skinW.getW(vi);
    return w > 0.35;
  };

  for (let i = 0; i < count; i += 3) {
    const a = getV(i);
    const b = getV(i + 1);
    const c = getV(i + 2);
    if (isVertexKept(a) && isVertexKept(b) && isVertexKept(c)) {
      newIndices.push(a, b, c);
    }
  }
  geom.setIndex(newIndices);
  return geom;
}

/**
 * Attaches an object authored in character-world coordinates onto a specific skeleton bone
 * while keeping exact world orientation and position during rest pose.
 */
function attachWorldObjectToBone(
  bone: THREE.Bone,
  worldAnchorPos: THREE.Vector3,
  child: THREE.Object3D
): void {
  bone.updateMatrixWorld(true);
  const localPos = bone.worldToLocal(worldAnchorPos.clone());
  const worldQuat = new THREE.Quaternion();
  bone.getWorldQuaternion(worldQuat);
  const invQuat = worldQuat.clone().invert();
  const holder = new THREE.Group();
  holder.position.copy(localPos);
  holder.quaternion.copy(invQuat);
  holder.add(child);
  bone.add(holder);
}

function buildCapeAttachment(
  variant: string,
  accentHex: string,
  secondaryHex?: string,
  finish?: CharacterCatalogItem['materialFinish']
): { group: THREE.Group; midPivot: THREE.Group; lowerPivot: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];
  const group = new THREE.Group();

  const colorMap: Record<string, { cloth: string; trim: string }> = {
    'short-mantle': { cloth: '#475569', trim: '#94A3B8' },
    traveler: { cloth: '#0F766E', trim: '#99F6E4' },
    'split-tail': { cloth: '#B91C1C', trim: '#FCA5A5' },
    starlight: { cloth: '#312E81', trim: '#C4B5FD' },
    'leaf-mantle': { cloth: '#065F46', trim: '#FDE047' },
    'fur-mantle': { cloth: '#1E3A8A', trim: '#F8FAFC' },
    royal: { cloth: '#7F1D1D', trim: '#FBBF24' },
    'ember-wings': { cloth: '#9A3412', trim: '#FACC15' },
    constellation: { cloth: '#4C1D95', trim: '#38BDF8' },
    'celestial-wings': { cloth: '#86198F', trim: '#FEF08A' },
    'raven-banner': { cloth: '#0F766E', trim: '#F59E0B' },
    'silk-ribbon-cape': { cloth: '#F472B6', trim: '#FDE68A' },
    'petal-mantle': { cloth: '#5EEAD4', trim: '#FDF2F8' },
    'starlight-veil': { cloth: '#C084FC', trim: '#E0F2FE' },
  };
  const baseCfg = colorMap[variant] || { cloth: accentHex || '#0F766E', trim: secondaryHex || '#FDE68A' };
  const cfg = {
    cloth: accentHex && !colorMap[variant] ? accentHex : baseCfg.cloth,
    trim: secondaryHex || baseCfg.trim,
  };
  const fin = resolveFinishMaterialProps(finish, cfg.trim);

  const clothMat = new THREE.MeshStandardMaterial({
    color: cfg.cloth,
    roughness: Math.max(0.32, fin.roughness),
    metalness: Math.min(0.45, fin.metalness),
    emissive: fin.emissive ? new THREE.Color(cfg.cloth) : new THREE.Color('#000000'),
    emissiveIntensity: fin.emissiveIntensity * 0.35,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: cfg.trim,
    roughness: 0.28,
    metalness: 0.72,
    emissive: fin.emissive ? new THREE.Color(cfg.trim) : new THREE.Color('#000000'),
    emissiveIntensity: fin.emissiveIntensity,
    side: THREE.DoubleSide,
  });
  disposables.push(clothMat, trimMat);

  const isShort = variant === 'short-mantle' || variant === 'petal-mantle';
  const isSplit = variant === 'split-tail';
  const isFur = variant === 'fur-mantle';
  const hasWings = variant === 'ember-wings' || variant === 'celestial-wings';
  const hasStars =
    variant === 'starlight' ||
    variant === 'constellation' ||
    variant === 'raven-banner' ||
    variant === 'starlight-veil';

  // Shoulder clasps
  const claspGeo = new THREE.CylinderGeometry(0.023, 0.025, 0.015, 14);
  claspGeo.rotateX(Math.PI / 2);
  disposables.push(claspGeo);
  for (const sx of [-0.125, 0.125]) {
    const clasp = new THREE.Mesh(claspGeo, trimMat);
    clasp.position.set(sx, 0.02, 0.026);
    group.add(clasp);
  }

  // Optional Fur Collar or High Wing Collar
  if (isFur || hasWings || variant === 'royal') {
    const collarGeo = new THREE.TorusGeometry(0.145, isFur ? 0.036 : 0.018, 10, 24, Math.PI * 1.15);
    collarGeo.rotateX(Math.PI * 0.56);
    collarGeo.rotateZ(-Math.PI * 0.075);
    const collarMat = isFur
      ? new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.92, metalness: 0.02 })
      : trimMat;
    if (isFur) disposables.push(collarMat);
    disposables.push(collarGeo);
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.position.set(0, 0.035, 0.012);
    group.add(collar);
  }

  // Upper drape panel
  const upperGeo = new THREE.BoxGeometry(isShort ? 0.34 : 0.32, isShort ? 0.28 : 0.38, 0.022);
  disposables.push(upperGeo);
  const upperMesh = new THREE.Mesh(upperGeo, clothMat);
  upperMesh.position.set(0, isShort ? -0.13 : -0.18, -0.028);
  upperMesh.rotation.x = 0.08;
  group.add(upperMesh);

  // Back Crest Emblem for special capes
  if (hasStars || variant === 'royal' || variant === 'leaf-mantle') {
    const crestGeo = new THREE.OctahedronGeometry(0.038, 0);
    disposables.push(crestGeo);
    const crest = new THREE.Mesh(crestGeo, trimMat);
    crest.scale.set(0.85, 1.35, 0.32);
    crest.position.set(0, -0.15, -0.045);
    group.add(crest);
  }

  // Mid cape segment
  const midPivot = new THREE.Group();
  midPivot.position.set(0, isShort ? -0.26 : -0.36, -0.044);
  const lowerPivot = new THREE.Group();

  if (isShort) {
    const hemGeo = new THREE.BoxGeometry(0.35, 0.035, 0.024);
    disposables.push(hemGeo);
    const hem = new THREE.Mesh(hemGeo, trimMat);
    hem.position.set(0, -0.015, 0);
    midPivot.add(hem);
    midPivot.add(lowerPivot);
    group.add(midPivot);
    return { group, midPivot, lowerPivot, disposables };
  }

  if (isSplit) {
    const tailGeo = new THREE.BoxGeometry(0.13, 0.44, 0.018);
    const tipGeo = new THREE.ConeGeometry(0.068, 0.24, 4);
    tipGeo.rotateZ(Math.PI);
    disposables.push(tailGeo, tipGeo);
    for (const sx of [-0.085, 0.085]) {
      const tail = new THREE.Mesh(tailGeo, clothMat);
      tail.position.set(sx, -0.2, 0);
      tail.rotation.z = sx < 0 ? -0.08 : 0.08;
      midPivot.add(tail);
      const tip = new THREE.Mesh(tipGeo, trimMat);
      tip.scale.set(1, 1, 0.25);
      tip.position.set(sx * 1.15, -0.12, 0);
      lowerPivot.add(tip);
    }
    lowerPivot.position.set(0, -0.4, 0);
    midPivot.add(lowerPivot);
    group.add(midPivot);
    return { group, midPivot, lowerPivot, disposables };
  }

  const widthBoost = hasWings || variant === 'royal' || variant === 'constellation' ? 1.18 : 1.08;
  const midGeo = new THREE.CylinderGeometry(0.165, 0.23, 0.44, 12, 1, true, Math.PI * 0.68, Math.PI * 0.64);
  disposables.push(midGeo);
  const midMesh = new THREE.Mesh(midGeo, clothMat);
  midMesh.position.set(0, -0.22, 0.04);
  midMesh.scale.set(widthBoost, 1, 0.45);
  midPivot.add(midMesh);

  if (hasWings) {
    const wingFinGeo = new THREE.BoxGeometry(0.18, 0.42, 0.016);
    disposables.push(wingFinGeo);
    for (const sx of [-0.21, 0.21]) {
      const finMesh = new THREE.Mesh(wingFinGeo, trimMat);
      finMesh.position.set(sx, -0.02, -0.01);
      finMesh.rotation.z = sx < 0 ? -0.28 : 0.28;
      finMesh.rotation.y = sx < 0 ? 0.22 : -0.22;
      midPivot.add(finMesh);
    }
  }

  if (hasStars) {
    const starGeo = new THREE.OctahedronGeometry(0.013, 0);
    disposables.push(starGeo);
    const starOffsets: Array<[number, number, number]> = [
      [-0.09, -0.14, -0.055],
      [0.09, -0.18, -0.058],
      [0, -0.29, -0.068],
      [-0.12, -0.34, -0.07],
      [0.12, -0.32, -0.07],
    ];
    for (const [x, y, z] of starOffsets) {
      const st = new THREE.Mesh(starGeo, trimMat);
      st.position.set(x, y, z);
      midPivot.add(st);
    }
  }

  group.add(midPivot);

  // Lower cape hem + metallic/runic trim
  lowerPivot.position.set(0, -0.42, -0.01);
  const lowGeo = new THREE.CylinderGeometry(0.225, 0.295, 0.38, 14, 1, true, Math.PI * 0.66, Math.PI * 0.68);
  const hemGeo = new THREE.CylinderGeometry(0.285, 0.3, 0.045, 14, 1, true, Math.PI * 0.66, Math.PI * 0.68);
  disposables.push(lowGeo, hemGeo);

  const lowMesh = new THREE.Mesh(lowGeo, clothMat);
  lowMesh.position.set(0, -0.19, 0.05);
  lowMesh.scale.set(widthBoost, 1, 0.46);
  lowerPivot.add(lowMesh);

  const hemMesh = new THREE.Mesh(hemGeo, trimMat);
  hemMesh.position.set(0, -0.37, 0.05);
  hemMesh.scale.set(widthBoost, 1, 0.46);
  lowerPivot.add(hemMesh);

  midPivot.add(lowerPivot);
  return { group, midPivot, lowerPivot, disposables };
}

function buildAccessoryAttachment(
  variant: string,
  eyeSpanX: number,
  accentHex: string,
  secondaryHex: string | undefined,
  disposables: Array<{ dispose: () => void }>
): { targetBone: 'Head' | 'spine_03' | 'pelvis' | 'orbit'; group: THREE.Group; bracers?: boolean } | null {
  if (!variant || variant === 'none') return null;
  const group = new THREE.Group();
  const primaryMat = new THREE.MeshStandardMaterial({
    color: accentHex || '#FBBF24',
    roughness: 0.24,
    metalness: 0.82,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: secondaryHex || accentHex || '#38BDF8',
    emissive: secondaryHex || accentHex || '#0284C7',
    emissiveIntensity: 0.48,
    roughness: 0.16,
    metalness: 0.28,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#E0F2FE',
    transparent: true,
    opacity: 0.3,
    roughness: 0.08,
    metalness: 0.1,
  });
  disposables.push(primaryMat, gemMat, glassMat);

  if (variant === 'glasses' || variant === 'half-glasses') {
    const isHalf = variant === 'half-glasses';
    const r = Math.max(0.017, eyeSpanX * 0.25);
    const halfDist = Math.max(0.029, eyeSpanX * 0.44);
    const ringGeo = isHalf
      ? new THREE.BoxGeometry(r * 2.1, r * 1.25, 0.004)
      : new THREE.TorusGeometry(r, 0.0024, 10, 22);
    const lensGeo = isHalf
      ? new THREE.PlaneGeometry(r * 1.9, r * 1.08)
      : new THREE.CircleGeometry(r * 0.92, 18);
    const bridgeGeo = new THREE.CylinderGeometry(0.002, 0.002, halfDist * 0.72, 8);
    bridgeGeo.rotateZ(Math.PI / 2);
    const templeGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 0.095, 8);
    templeGeo.rotateX(Math.PI / 2);
    disposables.push(ringGeo, lensGeo, bridgeGeo, templeGeo);

    for (const sx of [-halfDist, halfDist]) {
      if (isHalf) {
        const bar = new THREE.Mesh(ringGeo, primaryMat);
        bar.scale.set(1, 0.25, 1);
        bar.position.set(sx, r * 0.35, 0.002);
        group.add(bar);
        const lens = new THREE.Mesh(lensGeo, glassMat);
        lens.position.set(sx, -0.002, 0.001);
        group.add(lens);
      } else {
        const ring = new THREE.Mesh(ringGeo, primaryMat);
        ring.position.set(sx, 0, 0);
        group.add(ring);
        const lens = new THREE.Mesh(lensGeo, glassMat);
        lens.position.set(sx, 0, 0.001);
        group.add(lens);
      }
      const temple = new THREE.Mesh(templeGeo, primaryMat);
      temple.position.set(sx + (sx > 0 ? r * 0.9 : -r * 0.9), 0.002, -0.048);
      group.add(temple);
    }
    const bridge = new THREE.Mesh(bridgeGeo, primaryMat);
    bridge.position.set(0, 0.003, 0);
    group.add(bridge);
    return { targetBone: 'Head', group };
  }

  if (variant === 'monocle') {
    const r = Math.max(0.018, eyeSpanX * 0.26);
    const halfDist = Math.max(0.03, eyeSpanX * 0.44);
    const ringGeo = new THREE.TorusGeometry(r, 0.0028, 10, 22);
    const lensGeo = new THREE.CircleGeometry(r * 0.92, 18);
    const chainGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 0.075, 6);
    disposables.push(ringGeo, lensGeo, chainGeo);
    const ring = new THREE.Mesh(ringGeo, primaryMat);
    ring.position.set(halfDist, 0, 0.003);
    const lens = new THREE.Mesh(lensGeo, glassMat);
    lens.position.set(halfDist, 0, 0.0035);
    const chain = new THREE.Mesh(chainGeo, primaryMat);
    chain.position.set(halfDist + r * 0.95, -0.035, -0.008);
    chain.rotation.z = 0.25;
    group.add(ring, lens, chain);
    return { targetBone: 'Head', group };
  }

  if (variant === 'wing-earcuff' || variant === 'star-earcuffs') {
    const wingGeo =
      variant === 'star-earcuffs'
        ? new THREE.OctahedronGeometry(0.015, 0)
        : new THREE.BoxGeometry(0.01, 0.042, 0.024);
    const gemGeo = new THREE.OctahedronGeometry(0.0085, 0);
    disposables.push(wingGeo, gemGeo);
    for (const sx of [-0.088, 0.088]) {
      const wing = new THREE.Mesh(wingGeo, primaryMat);
      wing.position.set(sx, -0.012, -0.018);
      if (variant !== 'star-earcuffs') {
        wing.rotation.z = sx < 0 ? 0.35 : -0.35;
        wing.rotation.x = -0.3;
      }
      const g = new THREE.Mesh(gemGeo, gemMat);
      g.position.set(sx, -0.028, -0.01);
      group.add(wing, g);
    }
    return { targetBone: 'Head', group };
  }

  if (variant === 'blossom-hairpin') {
    const petalGeo = new THREE.SphereGeometry(0.013, 10, 8);
    const coreGeo = new THREE.SphereGeometry(0.008, 10, 8);
    disposables.push(petalGeo, coreGeo);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, primaryMat);
      p.scale.set(0.85, 0.85, 0.45);
      p.position.set(0.072 + Math.cos(ang) * 0.013, 0.012 + Math.sin(ang) * 0.013, -0.01);
      group.add(p);
    }
    const core = new THREE.Mesh(coreGeo, gemMat);
    core.position.set(0.072, 0.012, -0.006);
    group.add(core);
    return { targetBone: 'Head', group };
  }

  if (variant === 'tiara' || variant === 'crescent-diadem' || variant === 'pearl-tiara') {
    const bandGeo = new THREE.TorusGeometry(0.095, 0.006, 10, 28, Math.PI * 1.18);
    bandGeo.rotateX(Math.PI / 2);
    bandGeo.rotateZ(-Math.PI * 0.09);
    const gemGeo =
      variant === 'pearl-tiara'
        ? new THREE.SphereGeometry(0.016, 12, 10)
        : new THREE.OctahedronGeometry(0.018, 0);
    const sideGemGeo =
      variant === 'pearl-tiara'
        ? new THREE.SphereGeometry(0.01, 10, 8)
        : new THREE.OctahedronGeometry(0.01, 0);
    disposables.push(bandGeo, gemGeo, sideGemGeo);

    const band = new THREE.Mesh(bandGeo, primaryMat);
    band.position.set(0, 0, -0.055);
    group.add(band);

    if (variant === 'crescent-diadem') {
      const moonGeo = new THREE.TorusGeometry(0.02, 0.0045, 8, 18, Math.PI * 1.35);
      moonGeo.rotateZ(Math.PI * 0.8);
      disposables.push(moonGeo);
      const moon = new THREE.Mesh(moonGeo, gemMat);
      moon.position.set(0, 0.026, 0.036);
      group.add(moon);
    } else {
      const centerGem = new THREE.Mesh(gemGeo, gemMat);
      centerGem.position.set(0, 0.018, 0.036);
      if (variant !== 'pearl-tiara') {
        centerGem.scale.set(0.85, 1.25, 0.55);
      }
      group.add(centerGem);
    }

    for (const sx of [-0.04, 0.04]) {
      const sg = new THREE.Mesh(sideGemGeo, variant === 'pearl-tiara' ? primaryMat : gemMat);
      sg.position.set(sx, 0.01, 0.025);
      group.add(sg);
    }
    return { targetBone: 'Head', group };
  }

  if (variant === 'royal-crown' || variant === 'laurel-wreath') {
    const isCrown = variant === 'royal-crown';
    const bandGeo = new THREE.TorusGeometry(0.096, isCrown ? 0.008 : 0.0065, 10, 28);
    bandGeo.rotateX(Math.PI / 2);
    const spikeGeo = isCrown
      ? new THREE.ConeGeometry(0.012, 0.042, 4)
      : new THREE.BoxGeometry(0.022, 0.012, 0.006);
    disposables.push(bandGeo, spikeGeo);
    const band = new THREE.Mesh(bandGeo, primaryMat);
    band.position.set(0, 0.008, -0.026);
    group.add(band);
    const count = isCrown ? 6 : 8;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const piece = new THREE.Mesh(spikeGeo, i === 0 && isCrown ? gemMat : primaryMat);
      piece.position.set(Math.sin(ang) * 0.094, isCrown ? 0.028 : 0.014, Math.cos(ang) * 0.094 - 0.026);
      if (!isCrown) {
        piece.rotation.y = ang;
        piece.rotation.z = 0.45;
      }
      group.add(piece);
    }
    return { targetBone: 'Head', group };
  }

  if (variant === 'celestial-halo') {
    const outerGeo = new THREE.TorusGeometry(0.18, 0.007, 10, 36);
    const innerGeo = new THREE.TorusGeometry(0.135, 0.004, 8, 28);
    const starGeo = new THREE.OctahedronGeometry(0.016, 0);
    disposables.push(outerGeo, innerGeo, starGeo);
    const outer = new THREE.Mesh(outerGeo, primaryMat);
    const inner = new THREE.Mesh(innerGeo, gemMat);
    outer.position.set(0, 0.02, -0.14);
    inner.position.set(0, 0.02, -0.14);
    group.add(outer, inner);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const st = new THREE.Mesh(starGeo, i % 2 === 0 ? primaryMat : gemMat);
      st.position.set(Math.cos(a) * 0.18, 0.02 + Math.sin(a) * 0.18, -0.14);
      group.add(st);
    }
    return { targetBone: 'Head', group };
  }

  if (
    variant === 'medallion' ||
    variant === 'sapphire-pendant' ||
    variant === 'raven-amulet' ||
    variant === 'compass-pin'
  ) {
    const chainGeo = new THREE.TorusGeometry(0.084, 0.0035, 8, 24, Math.PI * 1.15);
    chainGeo.rotateX(Math.PI * 0.44);
    chainGeo.rotateZ(-Math.PI * 0.075);
    const discGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.007, 16);
    discGeo.rotateX(Math.PI / 2);
    const gemGeo = new THREE.OctahedronGeometry(0.013, 0);
    disposables.push(chainGeo, discGeo, gemGeo);

    if (variant !== 'compass-pin') {
      const chain = new THREE.Mesh(chainGeo, primaryMat);
      chain.position.set(0, 0.032, -0.045);
      group.add(chain);
    }
    const disc = new THREE.Mesh(discGeo, primaryMat);
    disc.position.set(variant === 'compass-pin' ? 0.065 : 0, -0.02, 0.024);
    group.add(disc);
    const gem = new THREE.Mesh(gemGeo, gemMat);
    gem.position.set(variant === 'compass-pin' ? 0.065 : 0, -0.02, 0.028);
    group.add(gem);

    if (variant === 'raven-amulet') {
      const wingGeo = new THREE.BoxGeometry(0.055, 0.014, 0.006);
      disposables.push(wingGeo);
      for (const sx of [-0.034, 0.034]) {
        const w = new THREE.Mesh(wingGeo, primaryMat);
        w.position.set(sx, -0.015, 0.024);
        w.rotation.z = sx < 0 ? -0.35 : 0.35;
        group.add(w);
      }
    }
    return { targetBone: 'spine_03', group };
  }

  if (variant === 'neck-scarf') {
    const collarMat = new THREE.MeshStandardMaterial({
      color: accentHex || '#10B981',
      roughness: 0.82,
      metalness: 0.04,
    });
    const ringGeo = new THREE.TorusGeometry(0.088, 0.024, 10, 24);
    ringGeo.rotateX(Math.PI / 2);
    const tailGeo = new THREE.BoxGeometry(0.052, 0.16, 0.014);
    disposables.push(collarMat, ringGeo, tailGeo);
    const ring = new THREE.Mesh(ringGeo, collarMat);
    ring.position.set(0, 0.062, -0.055);
    const tail = new THREE.Mesh(tailGeo, collarMat);
    tail.position.set(0.035, -0.02, 0.03);
    tail.rotation.z = -0.18;
    group.add(ring, tail);
    return { targetBone: 'spine_03', group };
  }

  if (variant === 'shoulder-sash') {
    const sashMat = new THREE.MeshStandardMaterial({
      color: accentHex || '#DC2626',
      roughness: 0.42,
      metalness: 0.15,
    });
    const sashGeo = new THREE.BoxGeometry(0.055, 0.44, 0.022);
    const buckleGeo = new THREE.OctahedronGeometry(0.02, 0);
    disposables.push(sashMat, sashGeo, buckleGeo);
    const sash = new THREE.Mesh(sashGeo, sashMat);
    sash.position.set(0, -0.12, 0.015);
    sash.rotation.z = 0.62;
    const buckle = new THREE.Mesh(buckleGeo, primaryMat);
    buckle.position.set(-0.075, -0.22, 0.028);
    group.add(sash, buckle);
    return { targetBone: 'spine_03', group };
  }

  if (variant === 'waist-lantern' || variant === 'waist-grimoire') {
    const isBook = variant === 'waist-grimoire';
    if (isBook) {
      const coverGeo = new THREE.BoxGeometry(0.072, 0.095, 0.028);
      const claspGeo = new THREE.BoxGeometry(0.02, 0.022, 0.034);
      disposables.push(coverGeo, claspGeo);
      const coverMat = new THREE.MeshStandardMaterial({ color: accentHex || '#7C3AED', roughness: 0.45 });
      disposables.push(coverMat);
      const book = new THREE.Mesh(coverGeo, coverMat);
      book.position.set(0.165, -0.04, 0.04);
      book.rotation.y = -0.45;
      const clasp = new THREE.Mesh(claspGeo, primaryMat);
      clasp.position.set(0.165, -0.04, 0.04);
      clasp.rotation.y = -0.45;
      group.add(book, clasp);
    } else {
      const cageGeo = new THREE.CylinderGeometry(0.028, 0.024, 0.068, 6);
      const coreGeo = new THREE.SphereGeometry(0.018, 10, 10);
      disposables.push(cageGeo, coreGeo);
      const cage = new THREE.Mesh(cageGeo, primaryMat);
      cage.position.set(-0.165, -0.05, 0.045);
      const core = new THREE.Mesh(coreGeo, gemMat);
      core.position.set(-0.165, -0.05, 0.045);
      group.add(cage, core);
    }
    return { targetBone: 'pelvis', group };
  }

  if (variant === 'runic-bracers') {
    const ringGeo = new THREE.TorusGeometry(0.052, 0.008, 10, 20);
    disposables.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, gemMat);
    group.add(ring);
    return { targetBone: 'spine_03', group, bracers: true };
  }

  if (variant === 'orbiting-runes') {
    const runeGeo = new THREE.OctahedronGeometry(0.028, 0);
    const ringGeo = new THREE.TorusGeometry(0.46, 0.005, 8, 40);
    ringGeo.rotateX(Math.PI / 2);
    disposables.push(runeGeo, ringGeo);
    const ring = new THREE.Mesh(ringGeo, primaryMat);
    ring.position.y = 1.1;
    group.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const rMesh = new THREE.Mesh(runeGeo, i % 2 === 0 ? gemMat : primaryMat);
      rMesh.position.set(Math.cos(a) * 0.46, 1.1 + (i % 2 === 0 ? 0.05 : -0.05), Math.sin(a) * 0.46);
      group.add(rMesh);
    }
    return { targetBone: 'orbit', group };
  }

  return null;
}

function buildCompanionNode(
  variant: string,
  accentHex: string,
  secondaryHex: string | undefined,
  disposables: Array<{ dispose: () => void }>
): { group: THREE.Group; wingL?: THREE.Object3D; wingR?: THREE.Object3D } | null {
  if (!variant || variant === 'none') return null;
  const group = new THREE.Group();
  group.position.set(-0.52, 1.42, 0.04);

  const c1 = accentHex || '#38BDF8';
  const c2 = secondaryHex || '#BAE6FD';

  if (variant === 'crystal') {
    const coreGeo = new THREE.OctahedronGeometry(0.095, 0);
    const ringGeo = new THREE.TorusGeometry(0.14, 0.008, 10, 28);
    const coreMat = new THREE.MeshStandardMaterial({
      color: c1,
      emissive: c1,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.3,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: c2,
      emissive: c1,
      emissiveIntensity: 0.25,
      roughness: 0.25,
      metalness: 0.8,
    });
    disposables.push(coreGeo, ringGeo, coreMat, ringMat);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.scale.set(0.85, 1.32, 0.85);
    group.add(core);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.38;
    group.add(ring);
    return { group };
  }

  if (variant === 'wisp') {
    const orbGeo = new THREE.SphereGeometry(0.072, 16, 14);
    const leafGeo = new THREE.ConeGeometry(0.028, 0.085, 4);
    const orbMat = new THREE.MeshStandardMaterial({
      color: c1,
      emissive: c1,
      emissiveIntensity: 0.55,
      roughness: 0.18,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: c2,
      emissive: c1,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    disposables.push(orbGeo, leafGeo, orbMat, leafMat);
    group.add(new THREE.Mesh(orbGeo, orbMat));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.set(Math.cos(a) * 0.115, 0.02, Math.sin(a) * 0.115);
      leaf.rotation.z = -Math.cos(a) * 0.7;
      leaf.rotation.x = Math.sin(a) * 0.7;
      group.add(leaf);
    }
    return { group };
  }

  if (variant === 'butterfly') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.3, metalness: 0.6 });
    const wingMat = new THREE.MeshStandardMaterial({
      color: c1,
      emissive: c2,
      emissiveIntensity: 0.35,
      roughness: 0.2,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    const bodyGeo = new THREE.CapsuleGeometry(0.016, 0.095, 6, 10);
    const upperWingGeo = new THREE.CircleGeometry(0.092, 6);
    const lowerWingGeo = new THREE.CircleGeometry(0.064, 6);
    disposables.push(bodyMat, wingMat, bodyGeo, upperWingGeo, lowerWingGeo);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.rotation.x = 0.2;
    group.add(body);

    const wingL = new THREE.Group();
    const uwL = new THREE.Mesh(upperWingGeo, wingMat);
    uwL.position.set(-0.085, 0.042, -0.01);
    uwL.scale.set(1.25, 0.9, 1);
    const lwL = new THREE.Mesh(lowerWingGeo, wingMat);
    lwL.position.set(-0.068, -0.04, -0.01);
    wingL.add(uwL, lwL);

    const wingR = new THREE.Group();
    const uwR = new THREE.Mesh(upperWingGeo, wingMat);
    uwR.position.set(0.085, 0.042, -0.01);
    uwR.scale.set(1.25, 0.9, 1);
    const lwR = new THREE.Mesh(lowerWingGeo, wingMat);
    lwR.position.set(0.068, -0.04, -0.01);
    wingR.add(uwR, lwR);

    group.add(wingL, wingR);
    return { group, wingL, wingR };
  }

  if (variant === 'fox') {
    const furMat = new THREE.MeshStandardMaterial({ color: c1, roughness: 0.42, metalness: 0.22 });
    const tipMat = new THREE.MeshStandardMaterial({
      color: c2,
      emissive: c2,
      emissiveIntensity: 0.3,
      roughness: 0.3,
    });
    const bodyGeo = new THREE.CapsuleGeometry(0.055, 0.085, 8, 12);
    bodyGeo.rotateX(Math.PI / 2);
    const headGeo = new THREE.SphereGeometry(0.062, 14, 12);
    const snoutGeo = new THREE.ConeGeometry(0.028, 0.052, 8);
    snoutGeo.rotateX(Math.PI / 2);
    const earGeo = new THREE.ConeGeometry(0.022, 0.055, 4);
    const tailGeo = new THREE.CapsuleGeometry(0.036, 0.095, 6, 10);
    disposables.push(furMat, tipMat, bodyGeo, headGeo, snoutGeo, earGeo, tailGeo);

    const body = new THREE.Mesh(bodyGeo, furMat);
    group.add(body);
    const head = new THREE.Mesh(headGeo, furMat);
    head.position.set(0, 0.072, 0.065);
    group.add(head);
    const snout = new THREE.Mesh(snoutGeo, tipMat);
    snout.position.set(0, 0.058, 0.125);
    group.add(snout);
    for (const sx of [-0.036, 0.036]) {
      const ear = new THREE.Mesh(earGeo, tipMat);
      ear.position.set(sx, 0.132, 0.055);
      ear.rotation.z = sx < 0 ? 0.25 : -0.25;
      group.add(ear);
    }
    const tail = new THREE.Mesh(tailGeo, tipMat);
    tail.position.set(0, 0.055, -0.095);
    tail.rotation.x = -0.7;
    group.add(tail);
    return { group };
  }

  if (variant === 'dragon') {
    const scaleMat = new THREE.MeshStandardMaterial({
      color: c1,
      roughness: 0.28,
      metalness: 0.55,
      emissive: c1,
      emissiveIntensity: 0.15,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: c2,
      emissive: c2,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const bodyGeo = new THREE.CapsuleGeometry(0.055, 0.095, 8, 12);
    const headGeo = new THREE.BoxGeometry(0.075, 0.068, 0.092);
    const hornGeo = new THREE.ConeGeometry(0.013, 0.058, 6);
    const wingGeo = new THREE.BoxGeometry(0.165, 0.012, 0.085);
    const tailGeo = new THREE.ConeGeometry(0.026, 0.14, 6);
    tailGeo.rotateX(-Math.PI * 0.62);
    disposables.push(scaleMat, glowMat, bodyGeo, headGeo, hornGeo, wingGeo, tailGeo);

    const body = new THREE.Mesh(bodyGeo, scaleMat);
    group.add(body);
    const head = new THREE.Mesh(headGeo, scaleMat);
    head.position.set(0, 0.115, 0.028);
    group.add(head);
    for (const sx of [-0.026, 0.026]) {
      const horn = new THREE.Mesh(hornGeo, glowMat);
      horn.position.set(sx, 0.165, 0.005);
      horn.rotation.x = -0.35;
      horn.rotation.z = sx < 0 ? 0.22 : -0.22;
      group.add(horn);
    }
    const tail = new THREE.Mesh(tailGeo, scaleMat);
    tail.position.set(0, -0.055, -0.09);
    group.add(tail);
    const wingL = new THREE.Mesh(wingGeo, glowMat);
    wingL.position.set(-0.115, 0.055, -0.025);
    const wingR = new THREE.Mesh(wingGeo, glowMat);
    wingR.position.set(0.115, 0.055, -0.025);
    group.add(wingL, wingR);
    return { group, wingL, wingR };
  }

  // Owl / Raven / Phoenix avian silhouettes
  const isPhoenix = variant === 'phoenix';
  const isRaven = variant === 'raven' || isPhoenix;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: c1,
    roughness: isRaven ? 0.28 : 0.45,
    metalness: isRaven ? 0.68 : 0.25,
    emissive: isPhoenix ? new THREE.Color(c1) : new THREE.Color('#000000'),
    emissiveIntensity: isPhoenix ? 0.35 : 0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: c2,
    emissive: c2,
    emissiveIntensity: isPhoenix ? 0.55 : 0.28,
    roughness: 0.26,
  });
  const bodyGeo = new THREE.SphereGeometry(0.088, 16, 14);
  const headGeo = new THREE.SphereGeometry(0.062, 16, 14);
  const wingGeo = new THREE.BoxGeometry(isPhoenix ? 0.18 : 0.145, 0.016, isPhoenix ? 0.085 : 0.068);
  const beakGeo = new THREE.ConeGeometry(0.016, 0.038, 8);
  beakGeo.rotateX(Math.PI / 2);
  disposables.push(bodyMat, accentMat, bodyGeo, headGeo, wingGeo, beakGeo);

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.scale.set(0.95, 1.24, 0.95);
  group.add(body);

  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 0.118, 0.015);
  group.add(head);

  const beak = new THREE.Mesh(beakGeo, accentMat);
  beak.position.set(0, 0.114, 0.075);
  group.add(beak);

  if (isPhoenix) {
    const crestGeo = new THREE.ConeGeometry(0.022, 0.065, 5);
    const tailGeo = new THREE.ConeGeometry(0.032, 0.16, 5);
    tailGeo.rotateX(-Math.PI * 0.72);
    disposables.push(crestGeo, tailGeo);
    const crest = new THREE.Mesh(crestGeo, accentMat);
    crest.position.set(0, 0.185, 0);
    crest.rotation.x = -0.3;
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0, -0.075, -0.095);
    group.add(crest, tail);
  }

  const wingL = new THREE.Mesh(wingGeo, accentMat);
  wingL.position.set(isPhoenix ? -0.13 : -0.11, 0.03, -0.01);
  const wingR = new THREE.Mesh(wingGeo, accentMat);
  wingR.position.set(isPhoenix ? 0.13 : 0.11, 0.03, -0.01);
  group.add(wingL, wingR);

  return { group, wingL, wingR };
}

function resolveCatalogItem(
  catalog: CharacterCatalogItem[],
  id: string | undefined,
  slot: CharacterCatalogItem['slot']
): CharacterCatalogItem | undefined {
  return (
    catalog.find((c) => c.id === id) ||
    DEFAULT_CHARACTER_CATALOG.find((c) => c.id === id) ||
    catalog.find((c) => c.slot === slot)
  );
}

/**
 * Builds a real rigged, skinned, animated humanoid RPG hero from verified Quaternius CC0 GLB assets.
 */
export async function loadRiggedHero(
  appearance: CharacterAppearanceConfig,
  catalog: CharacterCatalogItem[] = DEFAULT_CHARACTER_CATALOG,
  initialAnim: CharacterAnimationState = 'idle',
  options?: { studyRoomMode?: boolean }
): Promise<LoadedHeroRig> {
  const isFemale = appearance.genderAppearance === 'kiz';
  const [baseG, outfitsG, hairsG, animsG] = await Promise.all([
    loadCachedGlb(isFemale ? ASSET_PATHS.femaleBase : ASSET_PATHS.maleBase),
    loadCachedGlb(isFemale ? ASSET_PATHS.femaleOutfits : ASSET_PATHS.maleOutfits),
    loadCachedGlb(ASSET_PATHS.hairstyles),
    loadCachedGlb(ASSET_PATHS.animations),
  ]);

  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  const modelRoot = SkeletonUtils.clone(baseG.scene);
  modelRoot.updateMatrixWorld(true);
  root.add(modelRoot);

  // Measure anatomical rest-pose eye/brow/body bounds BEFORE masking & animation
  let eyeCenter = new THREE.Vector3(0, isFemale ? 1.59 : 1.63, 0.09);
  let eyeWidth = 0.085;
  let browMaxY = isFemale ? 1.65 : 1.69;

  let baseSkel: THREE.Skeleton | null = null;
  const bonesByName: Record<string, THREE.Bone> = {};
  let eyebrowMesh: THREE.SkinnedMesh | null = null;

  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      bonesByName[obj.name] = obj as THREE.Bone;
    }
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (!baseSkel) baseSkel = sm.skeleton;

      if (sm.name === 'Eyes') {
        const b = new THREE.Box3().setFromObject(sm);
        b.getCenter(eyeCenter);
        eyeWidth = Math.max(0.06, b.max.x - b.min.x);
        const origMat = sm.material as THREE.MeshStandardMaterial;
        const eyeMat = new THREE.MeshPhysicalMaterial({
          map: origMat.map ? getRecoloredEyeTexture(origMat.map, appearance.eyeColor, isFemale) : null,
          color: origMat.color,
          roughness: 0.04,
          metalness: 0.06,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
        });
        sm.material = eyeMat;
        disposables.push(eyeMat);
      } else if (sm.name === 'Eyebrows') {
        const b = new THREE.Box3().setFromObject(sm);
        browMaxY = b.max.y;
        eyebrowMesh = sm;
        const origMat = sm.material as THREE.MeshStandardMaterial;
        const browMat = origMat.clone();
        browMat.color.copy(liftDarkHairTint(appearance.hairColor));
        browMat.roughness = 0.42;
        sm.material = browMat;
        disposables.push(browMat);
      } else if (/Superhero/i.test(sm.name)) {
        const maskedGeom = maskBodyMeshToHeadAndNeck(sm);
        sm.geometry = maskedGeom;
        const origMat = sm.material as THREE.MeshStandardMaterial;
        const skinMat = new THREE.MeshPhysicalMaterial({
          map: origMat.map,
          normalMap: origMat.normalMap,
          color: computeCalibratedSkinMultiplier(appearance.skinTone),
          roughness: isFemale ? 0.48 : 0.54,
          metalness: 0.0,
          sheen: isFemale ? 0.36 : 0.22,
          sheenRoughness: 0.62,
          sheenColor: new THREE.Color('#FFD2C7'),
          clearcoat: 0.0,
        });
        sm.material = skinMat;
        disposables.push(maskedGeom, skinMat);
      }
    }
  });

  // Stylized Anime-Inspired Fantasy Academy face proportions on Head bone
  const headBone = bonesByName['Head'];
  const spine03Bone = bonesByName['spine_03'];
  const faceItem = resolveCatalogItem(catalog, appearance.faceId, 'face');
  const baseHeadScale = new THREE.Vector3(1, 1, 1);
  if (appearance.faceShape === 'zarif') baseHeadScale.set(0.96, 1.02, 0.96);
  else if (appearance.faceShape === 'keskin') baseHeadScale.set(1.04, 0.98, 1.02);
  else if (appearance.faceShape === 'bilge') baseHeadScale.set(1.01, 1.03, 1.01);
  if (headBone) {
    headBone.scale.copy(baseHeadScale);
  }
  if (eyebrowMesh && (faceItem?.visualVariant === 'strategist' || faceItem?.visualVariant === 'fierce')) {
    (eyebrowMesh as THREE.SkinnedMesh).position.y -= 0.0025;
  }

  // Stylized anime-inspired facial sculpting: crisp eyelash arcs, soft matte blush, natural balanced lips, and markings
  const faceVariant = faceItem?.visualVariant || 'serene';
  if (headBone) {
    const faceGroup = new THREE.Group();
    const halfSpan = Math.max(0.028, eyeWidth * 0.42);

    // 1. Clean stylized anime upper eyelash curve
    const lashMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.35,
      metalness: 0.08,
    });
    disposables.push(lashMat);

    for (const side of [-1, 1] as const) {
      const cx = side * halfSpan;
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx - side * 0.013, 0.004, 0.001),
        new THREE.Vector3(cx, 0.011, 0.006),
        new THREE.Vector3(cx + side * 0.014, 0.006, 0.002),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 10, isFemale ? 0.0019 : 0.0013, 6, false);
      disposables.push(archGeo);
      faceGroup.add(new THREE.Mesh(archGeo, lashMat));
    }

    // 2. Subtle warm cheek blush planes
    const blushTex = getSoftBlushTexture(isFemale ? '#FB7185' : '#F48470');
    if (blushTex) {
      const blushMat = new THREE.MeshBasicMaterial({
        map: blushTex,
        transparent: true,
        opacity: isFemale ? 0.26 : 0.14,
        depthWrite: false,
      });
      const blushGeo = new THREE.PlaneGeometry(0.03, 0.018);
      disposables.push(blushMat, blushGeo);
      for (const sx of [-halfSpan * 1.15, halfSpan * 1.15]) {
        const blush = new THREE.Mesh(blushGeo, blushMat);
        blush.position.set(sx, -0.022, 0.004);
        blush.rotation.y = sx > 0 ? 0.36 : -0.36;
        faceGroup.add(blush);
      }
    }

    // 3. Natural satin anime-inspired lips (no heavy plastic gloss)
    const isSmiling = faceVariant === 'smile' || faceVariant === 'celestial-glint';
    const lipBaseColor = isFemale ? '#D67C89' : '#B97A6E';
    const lipMat = new THREE.MeshPhysicalMaterial({
      color: lipBaseColor,
      roughness: isFemale ? 0.38 : 0.48,
      metalness: 0.0,
      clearcoat: isFemale ? 0.18 : 0.05,
      clearcoatRoughness: 0.32,
    });
    const lipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.013, isSmiling ? -0.049 : -0.052, 0.003),
      new THREE.Vector3(-0.005, -0.052, 0.007),
      new THREE.Vector3(0, -0.053, 0.008),
      new THREE.Vector3(0.005, -0.052, 0.007),
      new THREE.Vector3(0.013, isSmiling ? -0.049 : -0.052, 0.003),
    ]);
    const lipGeo = new THREE.TubeGeometry(lipCurve, 12, isFemale ? 0.0034 : 0.0026, 7, false);
    disposables.push(lipMat, lipGeo);
    const lowerLip = new THREE.Mesh(lipGeo, lipMat);
    faceGroup.add(lowerLip);

    if (isFemale) {
      // Subtle upper Cupid's-bow fullness
      const upperCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.012, -0.048, 0.004),
        new THREE.Vector3(-0.004, -0.045, 0.008),
        new THREE.Vector3(0, -0.047, 0.008),
        new THREE.Vector3(0.004, -0.045, 0.008),
        new THREE.Vector3(0.012, -0.048, 0.004),
      ]);
      const upperGeo = new THREE.TubeGeometry(upperCurve, 12, 0.0025, 6, false);
      disposables.push(upperGeo);
      faceGroup.add(new THREE.Mesh(upperGeo, lipMat));
    }

    // 4. Optional face cosmetic markings (freckles, arcane rune, frost glint, celestial stars)
    if (faceVariant !== 'serene' && faceVariant !== 'smile' && faceVariant !== 'strategist') {
      const markMat = new THREE.MeshStandardMaterial({
        color: faceItem?.accentColor || '#38BDF8',
        emissive: faceItem?.accentColor || '#38BDF8',
        emissiveIntensity: faceVariant === 'freckles' ? 0 : 0.62,
        roughness: 0.3,
      });
      const dotGeo = new THREE.OctahedronGeometry(0.006, 0);
      disposables.push(markMat, dotGeo);

      if (faceVariant === 'freckles') {
        for (const sx of [-0.032, -0.024, 0.024, 0.032]) {
          const dot = new THREE.Mesh(dotGeo, markMat);
          dot.scale.set(0.45, 0.45, 0.35);
          dot.position.set(sx, -0.018, 0.006);
          faceGroup.add(dot);
        }
      } else if (faceVariant === 'arcane-rune' || faceVariant === 'fierce') {
        const barGeo = new THREE.BoxGeometry(0.022, 0.006, 0.004);
        disposables.push(barGeo);
        const stripe = new THREE.Mesh(barGeo, markMat);
        stripe.position.set(-0.034, -0.018, 0.007);
        stripe.rotation.z = faceVariant === 'arcane-rune' ? 0.55 : -0.25;
        faceGroup.add(stripe);
      } else if (faceVariant === 'frost-glint' || faceVariant === 'celestial-glint') {
        const browGem = new THREE.Mesh(dotGeo, markMat);
        browGem.scale.set(0.9, 1.3, 0.45);
        browGem.position.set(0, 0.038, 0.012);
        faceGroup.add(browGem);
        if (faceVariant === 'celestial-glint') {
          for (const sx of [-0.038, 0.038]) {
            const glint = new THREE.Mesh(dotGeo, markMat);
            glint.scale.set(0.7, 0.7, 0.4);
            glint.position.set(sx, -0.008, 0.008);
            faceGroup.add(glint);
          }
        }
      }
    }

    attachWorldObjectToBone(
      headBone,
      new THREE.Vector3(eyeCenter.x, eyeCenter.y, eyeCenter.z + 0.012),
      faceGroup
    );
  }

  // Helper to clone and bind a skinned mesh from external modular pack onto modelRoot's Skeleton
  const bindExternalSkinnedMesh = (
    srcMesh: THREE.SkinnedMesh,
    overrideMat?: THREE.Material
  ): THREE.SkinnedMesh => {
    const clone = srcMesh.clone();
    clone.frustumCulled = false;
    const mappedBones = srcMesh.skeleton.bones.map((b, idx) => {
      const cleanName = b.name.replace(/_\d+$/, '');
      return bonesByName[b.name] || bonesByName[cleanName] || baseSkel!.bones[idx];
    });
    const newSkel = new THREE.Skeleton(mappedBones, srcMesh.skeleton.boneInverses);
    clone.bind(newSkel, new THREE.Matrix4());
    if (overrideMat) {
      clone.material = overrideMat;
    }
    modelRoot.add(clone);
    return clone;
  };

  // 1. RIGGED HAIRSTYLE + STYLIZED ANIME-INSPIRED PROCEDURAL HAIR SCULPTING
  const hairItem = resolveCatalogItem(catalog, appearance.hairId, 'hair');
  const hairVariant = hairItem?.visualVariant || (isFemale ? 'girl-waves' : 'boy-academy');
  const hairNodeMap: Record<string, string> = {
    'girl-waves': 'Hair_Long',
    'girl-bun': 'Hair_Buns',
    'girl-ribbon': 'Hair_Long',
    'girl-braid': 'Hair_Long',
    'girl-jade-pins': 'Hair_Buns',
    'girl-celestial': 'Hair_Long',
    'girl-laurel': 'Hair_SimpleParted',
    'girl-phoenix': 'Hair_Long',
    'girl-frost': 'Hair_Long',
    'girl-raven-hood': 'Hair_Buns',
    'girl-princess-curls': 'Hair_Long',
    'girl-pastel-buns': 'Hair_Buns',
    'girl-fairy-waves': 'Hair_Long',
    'boy-academy': 'Hair_SimpleParted',
    'boy-spiky': 'Hair_SimpleParted',
    'boy-fade': 'Hair_Buzzed',
    'boy-noble': 'Hair_Long',
    'boy-band': 'Hair_SimpleParted',
    'boy-crown': 'Hair_SimpleParted',
    'boy-hood': 'Hair_Buzzed',
    'boy-mane': 'Hair_Long',
    'boy-starlight': 'Hair_SimpleParted',
    'season-hood': 'Hair_Buzzed',
    // Comprehensive Hair Archetypes
    'short-curly': 'Hair_Buzzed',
    'long-curly': 'Hair_Long',
    'voluminous-curls': 'Hair_Long',
    'afro-curls': 'Hair_Buzzed',
    'straight-sleek': 'Hair_Long',
    'shoulder-bob': 'Hair_SimpleParted',
    'long-flowing': 'Hair_Long',
    ponytail: 'Hair_SimpleParted',
    'messy-academy': 'Hair_SimpleParted',
    'modern-layered': 'Hair_SimpleParted',
  };
  const targetHairNodeName = hairNodeMap[hairVariant] || (isFemale ? 'Hair_Long' : 'Hair_SimpleParted');
  const hairTint = liftDarkHairTint(appearance.hairColor);
  const hairSheenTint = hairTint.clone().lerp(new THREE.Color('#FFFFFF'), 0.42);
  const useHoodHair =
    hairVariant === 'girl-raven-hood' || hairVariant === 'boy-hood' || hairVariant === 'season-hood';

  const silkyHairMat = new THREE.MeshPhysicalMaterial({
    color: hairTint,
    roughness: hairVariant === 'afro-curls' || hairVariant === 'short-curly' ? 0.58 : 0.36,
    metalness: 0.06,
    sheen: 0.65,
    sheenRoughness: 0.38,
    sheenColor: hairSheenTint,
    clearcoat: hairVariant === 'straight-sleek' ? 0.22 : 0.1,
    clearcoatRoughness: 0.34,
  });
  disposables.push(silkyHairMat);

  hairsG.scene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh && obj.name === targetHairNodeName) {
      const sm = obj as THREE.SkinnedMesh;
      const orig = sm.material as THREE.MeshStandardMaterial;
      const mat = new THREE.MeshPhysicalMaterial({
        map: orig.map,
        color: hairTint,
        roughness: hairVariant === 'afro-curls' || hairVariant === 'short-curly' ? 0.56 : 0.36,
        metalness: 0.08,
        sheen: 0.68,
        sheenRoughness: 0.38,
        sheenColor: hairSheenTint,
        clearcoat: hairVariant === 'straight-sleek' ? 0.2 : 0.1,
        clearcoatRoughness: 0.34,
      });
      if (
        hairVariant === 'girl-phoenix' ||
        hairVariant === 'boy-starlight' ||
        hairVariant === 'girl-frost' ||
        hairVariant === 'girl-fairy-waves'
      ) {
        mat.emissive = new THREE.Color(hairItem?.accentColor || '#38BDF8');
        mat.emissiveIntensity = 0.14;
      }
      disposables.push(mat);
      const attachedHair = bindExternalSkinnedMesh(sm, mat);
      if (hairVariant === 'boy-spiky' || hairVariant === 'boy-mane' || hairVariant === 'messy-academy') {
        attachedHair.scale.set(1.03, 1.06, 1.03);
      } else if (hairVariant === 'voluminous-curls') {
        attachedHair.scale.set(1.06, 1.03, 1.06);
      }
    }
  });

  // Distinct multi-strand & curl procedural geometry attached cleanly to Head bone for EVERY hair archetype
  if (headBone && !useHoodHair && hairVariant !== 'boy-fade') {
    const strandsGroup = new THREE.Group();
    const isGirlLong =
      hairVariant === 'girl-waves' ||
      hairVariant === 'girl-ribbon' ||
      hairVariant === 'girl-celestial' ||
      hairVariant === 'girl-laurel' ||
      hairVariant === 'girl-phoenix' ||
      hairVariant === 'girl-frost' ||
      hairVariant === 'girl-princess-curls' ||
      hairVariant === 'girl-fairy-waves' ||
      hairVariant === 'long-curly' ||
      hairVariant === 'voluminous-curls' ||
      hairVariant === 'long-flowing';
    const isGirlBuns =
      hairVariant === 'girl-bun' ||
      hairVariant === 'girl-jade-pins' ||
      hairVariant === 'girl-pastel-buns';

    if (hairVariant === 'short-curly' || hairVariant === 'afro-curls') {
      const isAfro = hairVariant === 'afro-curls';
      const curlSphereGeo = new THREE.SphereGeometry(isAfro ? 0.036 : 0.025, 10, 8);
      disposables.push(curlSphereGeo);
      const rings = isAfro
        ? [
            { y: 0.055, r: 0.088, count: 10 },
            { y: 0.02, r: 0.118, count: 13 },
            { y: -0.025, r: 0.122, count: 14 },
            { y: -0.068, r: 0.105, count: 11 },
          ]
        : [
            { y: 0.052, r: 0.072, count: 8 },
            { y: 0.024, r: 0.095, count: 10 },
            { y: -0.015, r: 0.094, count: 9 },
          ];
      for (const ring of rings) {
        for (let i = 0; i < ring.count; i++) {
          const ang = (i / ring.count) * Math.PI * 2 + ring.y * 5;
          const z = Math.cos(ang) * ring.r;
          // Leave face open cleanly on the front below forehead
          if (z > 0.065 && ring.y < 0.035) continue;
          const coil = new THREE.Mesh(curlSphereGeo, silkyHairMat);
          coil.position.set(
            Math.sin(ang) * ring.r,
            ring.y + (i % 2 === 0 ? 0.006 : -0.005),
            z - 0.022
          );
          coil.scale.set(1.06, 0.96, 1.06);
          strandsGroup.add(coil);
        }
      }
      // Subtle top crown puff
      const crownCoil = new THREE.Mesh(curlSphereGeo, silkyHairMat);
      crownCoil.position.set(0, isAfro ? 0.082 : 0.068, -0.02);
      crownCoil.scale.set(isAfro ? 2.1 : 1.5, isAfro ? 1.35 : 1.0, isAfro ? 2.0 : 1.4);
      strandsGroup.add(crownCoil);
    } else if (hairVariant === 'ponytail') {
      // Sleek front curtain lock + lifted tie + sweeping back ponytail
      for (const side of [-1, 1] as const) {
        const frontLock = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.01, 0.04, 0.036),
          new THREE.Vector3(side * 0.058, 0.018, 0.024),
          new THREE.Vector3(side * 0.082, -0.045, 0.005),
        ]);
        const fGeo = new THREE.TubeGeometry(frontLock, 12, 0.015, 7, false);
        disposables.push(fGeo);
        strandsGroup.add(new THREE.Mesh(fGeo, silkyHairMat));
      }
      const tieMat = new THREE.MeshStandardMaterial({
        color: hairItem?.accentColor || '#EF4444',
        roughness: 0.3,
        metalness: 0.4,
      });
      const tieGeo = new THREE.TorusGeometry(0.026, 0.007, 8, 18);
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.035, -0.105),
        new THREE.Vector3(0, 0.015, -0.18),
        new THREE.Vector3(0, -0.11, -0.22),
        new THREE.Vector3(0, -0.27, -0.185),
      ]);
      const tailGeo = new THREE.TubeGeometry(tailCurve, 18, 0.03, 10, false);
      disposables.push(tieMat, tieGeo, tailGeo);
      const tie = new THREE.Mesh(tieGeo, tieMat);
      tie.position.set(0, 0.035, -0.11);
      tie.rotation.x = Math.PI * 0.35;
      strandsGroup.add(tie, new THREE.Mesh(tailGeo, silkyHairMat));
    } else if (hairVariant === 'straight-sleek' || hairVariant === 'shoulder-bob') {
      const isBob = hairVariant === 'shoulder-bob';
      // Sleek straight anime hime bangs across brow + crisp cheek-framing locks
      const bangGeo = new THREE.BoxGeometry(0.132, 0.034, 0.024);
      disposables.push(bangGeo);
      const bangs = new THREE.Mesh(bangGeo, silkyHairMat);
      bangs.position.set(0, 0.025, 0.038);
      strandsGroup.add(bangs);

      for (const side of [-1, 1] as const) {
        const yEnd = isBob ? -0.135 : -0.285;
        const tipX = isBob ? side * 0.068 : side * 0.092;
        const lockCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.066, 0.025, 0.02),
          new THREE.Vector3(side * 0.094, -0.055, 0.014),
          new THREE.Vector3(tipX, yEnd, isBob ? 0.018 : -0.01),
        ]);
        const lockGeo = new THREE.TubeGeometry(lockCurve, 14, 0.017, 8, false);
        disposables.push(lockGeo);
        strandsGroup.add(new THREE.Mesh(lockGeo, silkyHairMat));
      }
      if (!isBob) {
        const backVeilGeo = new THREE.BoxGeometry(0.19, 0.28, 0.042);
        disposables.push(backVeilGeo);
        const backVeil = new THREE.Mesh(backVeilGeo, silkyHairMat);
        backVeil.position.set(0, -0.15, -0.108);
        strandsGroup.add(backVeil);
      }
    } else if (hairVariant === 'messy-academy' || hairVariant === 'modern-layered') {
      const isLayered = hairVariant === 'modern-layered';
      // Layered dynamic bangs & feathered tufts
      const tuftGeo = new THREE.ConeGeometry(0.016, 0.068, 6);
      disposables.push(tuftGeo);
      for (const [tx, ty, tz, rz] of [
        [-0.045, 0.034, 0.042, 0.28],
        [-0.012, 0.026, 0.048, 0.08],
        [0.022, 0.03, 0.046, -0.15],
        [0.052, 0.032, 0.04, -0.34],
      ] as Array<[number, number, number, number]>) {
        const tuft = new THREE.Mesh(tuftGeo, silkyHairMat);
        tuft.position.set(tx, ty, tz);
        tuft.rotation.z = rz + Math.PI;
        tuft.rotation.x = 0.25;
        strandsGroup.add(tuft);
      }
      for (const side of [-1, 1] as const) {
        const layerCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.086, 0.01, -0.01),
          new THREE.Vector3(side * 0.106, -0.065, 0.012),
          new THREE.Vector3(side * (isLayered ? 0.084 : 0.098), isLayered ? -0.17 : -0.105, -0.008),
        ]);
        const lGeo = new THREE.TubeGeometry(layerCurve, 14, 0.016, 7, false);
        disposables.push(lGeo);
        strandsGroup.add(new THREE.Mesh(lGeo, silkyHairMat));
      }
      if (isLayered) {
        for (const bx of [-0.055, 0, 0.055]) {
          const napeCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(bx, -0.03, -0.102),
            new THREE.Vector3(bx * 1.15, -0.14, -0.118),
            new THREE.Vector3(bx * 1.3, -0.22, -0.096),
          ]);
          const nGeo = new THREE.TubeGeometry(napeCurve, 12, 0.02, 7, false);
          disposables.push(nGeo);
          strandsGroup.add(new THREE.Mesh(nGeo, silkyHairMat));
        }
      }
    } else if (isFemale) {
      // Soft side-swept curtain bangs framing both temples
      for (const side of [-1, 1] as const) {
        const bangCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.008, 0.038, 0.036),
          new THREE.Vector3(side * 0.056, 0.018, 0.028),
          new THREE.Vector3(side * 0.088, -0.036, 0.012),
          new THREE.Vector3(side * 0.084, -0.108, -0.012),
        ]);
        const bangGeo = new THREE.TubeGeometry(bangCurve, 14, 0.016, 8, false);
        disposables.push(bangGeo);
        strandsGroup.add(new THREE.Mesh(bangGeo, silkyHairMat));
      }

      if (isGirlLong) {
        const isCurlDense =
          hairVariant === 'girl-princess-curls' ||
          hairVariant === 'girl-fairy-waves' ||
          hairVariant === 'long-curly' ||
          hairVariant === 'voluminous-curls';
        const isFlowing = hairVariant === 'long-flowing' || hairVariant === 'long-curly';
        const curlCount = isCurlDense ? 2 : 1;
        for (const side of [-1, 1] as const) {
          for (let cIdx = 0; cIdx < curlCount; cIdx++) {
            const xOff = cIdx * 0.02;
            const zOff = cIdx * -0.025;
            const curlCurve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(side * (0.095 + xOff), -0.01, -0.02 + zOff),
              new THREE.Vector3(side * (0.118 + xOff), -0.11, -0.005 + zOff),
              new THREE.Vector3(side * (0.098 + xOff), -0.22, 0.024 + zOff),
              new THREE.Vector3(side * (0.114 + xOff), isFlowing ? -0.36 : -0.30, 0.005 + zOff),
            ]);
            const curlGeo = new THREE.TubeGeometry(
              curlCurve,
              18,
              hairVariant === 'voluminous-curls' ? 0.024 - cIdx * 0.004 : 0.019 - cIdx * 0.004,
              8,
              false
            );
            disposables.push(curlGeo);
            strandsGroup.add(new THREE.Mesh(curlGeo, silkyHairMat));
          }
        }
        if (hairVariant === 'voluminous-curls' || hairVariant === 'long-curly') {
          const ringletsGeo = new THREE.SphereGeometry(0.026, 10, 8);
          disposables.push(ringletsGeo);
          for (const side of [-1, 1] as const) {
            for (let k = 0; k < 4; k++) {
              const r = new THREE.Mesh(ringletsGeo, silkyHairMat);
              r.position.set(side * (0.112 + (k % 2) * 0.016), -0.06 - k * 0.065, -0.032);
              strandsGroup.add(r);
            }
          }
        }
      } else if (hairVariant === 'girl-braid') {
        const beadGeo = new THREE.SphereGeometry(0.022, 10, 10);
        const tieMat = new THREE.MeshStandardMaterial({
          color: hairItem?.accentColor || '#F59E0B',
          roughness: 0.25,
          metalness: 0.72,
        });
        const tieGeo = new THREE.TorusGeometry(0.015, 0.004, 8, 14);
        disposables.push(beadGeo, tieMat, tieGeo);
        for (let i = 0; i < 6; i++) {
          const bead = new THREE.Mesh(beadGeo, silkyHairMat);
          const s = 1 - i * 0.1;
          bead.scale.set(s, s * 1.15, s * 0.9);
          bead.position.set(0.098 + i * 0.004, -0.08 - i * 0.036, 0.018 + i * 0.003);
          strandsGroup.add(bead);
        }
        const clasp = new THREE.Mesh(tieGeo, tieMat);
        clasp.rotation.x = Math.PI / 2;
        clasp.position.set(0.118, -0.28, 0.032);
        strandsGroup.add(clasp);
      } else if (isGirlBuns) {
        const bunGeo = new THREE.SphereGeometry(0.056, 14, 12);
        disposables.push(bunGeo);
        for (const side of [-1, 1] as const) {
          const bun = new THREE.Mesh(bunGeo, silkyHairMat);
          bun.position.set(side * 0.085, 0.068, -0.058);
          strandsGroup.add(bun);
        }
      }
    } else {
      // Crisp sculpted male forehead quiff / swept hero lock
      const lockCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.025, 0.044, 0.01),
        new THREE.Vector3(0.015, 0.042, 0.045),
        new THREE.Vector3(0.065, 0.016, 0.036),
      ]);
      const lockGeo = new THREE.TubeGeometry(lockCurve, 10, 0.015, 7, false);
      disposables.push(lockGeo);
      strandsGroup.add(new THREE.Mesh(lockGeo, silkyHairMat));
    }

    attachWorldObjectToBone(
      headBone,
      new THREE.Vector3(eyeCenter.x, browMaxY + 0.012, eyeCenter.z - 0.01),
      strandsGroup
    );
  }

  if (useHoodHair) {
    const hoodNodeName = isFemale ? 'Female_Ranger_Head_Hood' : 'Male_Ranger_Head_Hood';
    for (const sc of outfitsG.scenes) {
      sc.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh && obj.name === hoodNodeName) {
          const sm = obj as THREE.SkinnedMesh;
          const origMat = sm.material as THREE.MeshStandardMaterial;
          const mat = origMat.clone();
          if (origMat.map) {
            mat.map = getRecoloredOutfitTexture(
              origMat.map,
              `hood_${hairItem?.accentColor || '#334155'}`,
              { fabricHex: hairItem?.accentColor || '#334155', mode: 'ranger' }
            );
          }
          disposables.push(mat);
          bindExternalSkinnedMesh(sm, mat);
        }
      });
    }
  }

  // Distinct Head-bone hair ornaments for decorated hair variants
  if (
    headBone &&
    !useHoodHair &&
    [
      'girl-ribbon',
      'girl-braid',
      'girl-jade-pins',
      'girl-celestial',
      'girl-laurel',
      'girl-phoenix',
      'girl-frost',
      'girl-princess-curls',
      'girl-pastel-buns',
      'girl-fairy-waves',
      'boy-band',
      'boy-crown',
      'boy-mane',
      'boy-starlight',
    ].includes(hairVariant)
  ) {
    const ornament = new THREE.Group();
    const ornColor = hairItem?.accentColor || '#F59E0B';
    const metalMat = new THREE.MeshStandardMaterial({
      color: ornColor,
      emissive: ornColor,
      emissiveIntensity: 0.28,
      roughness: 0.24,
      metalness: 0.72,
    });
    const gemGeo = new THREE.OctahedronGeometry(0.013, 0);
    disposables.push(metalMat, gemGeo);

    if (hairVariant === 'boy-band' || hairVariant === 'boy-crown') {
      const bandGeo = new THREE.TorusGeometry(0.098, 0.008, 8, 26);
      bandGeo.rotateX(Math.PI / 2);
      disposables.push(bandGeo);
      const band = new THREE.Mesh(bandGeo, metalMat);
      band.position.set(0, -0.025, -0.005);
      ornament.add(band);
      if (hairVariant === 'boy-crown') {
        const gem = new THREE.Mesh(gemGeo, metalMat);
        gem.position.set(0, -0.012, 0.09);
        ornament.add(gem);
      }
    } else if (hairVariant === 'girl-ribbon' || hairVariant === 'girl-princess-curls') {
      const bowGeo = new THREE.BoxGeometry(0.055, 0.022, 0.014);
      disposables.push(bowGeo);
      const bow = new THREE.Mesh(bowGeo, metalMat);
      bow.position.set(0, -0.015, -0.085);
      ornament.add(bow);
      if (hairVariant === 'girl-princess-curls') {
        const pearlGeo = new THREE.SphereGeometry(0.011, 10, 8);
        disposables.push(pearlGeo);
        const pearl = new THREE.Mesh(pearlGeo, metalMat);
        pearl.position.set(0, 0.018, 0.055);
        ornament.add(pearl);
      }
    } else if (hairVariant === 'girl-phoenix') {
      const featherGeo = new THREE.ConeGeometry(0.015, 0.075, 5);
      disposables.push(featherGeo);
      const feather = new THREE.Mesh(featherGeo, metalMat);
      feather.position.set(0.082, 0.01, -0.015);
      feather.rotation.z = -0.55;
      ornament.add(feather);
    } else {
      for (const sx of [-0.078, 0.078]) {
        const pin = new THREE.Mesh(gemGeo, metalMat);
        pin.position.set(sx, 0, 0);
        ornament.add(pin);
      }
      if (hairVariant === 'boy-starlight' || hairVariant === 'girl-frost' || hairVariant === 'girl-fairy-waves') {
        const centerPin = new THREE.Mesh(gemGeo, metalMat);
        centerPin.scale.set(1.25, 1.35, 0.7);
        centerPin.position.set(0, 0.022, 0.048);
        ornament.add(centerPin);
      }
    }
    attachWorldObjectToBone(
      headBone,
      new THREE.Vector3(eyeCenter.x, browMaxY + 0.024, eyeCenter.z - 0.045),
      ornament
    );
  }

  // 2. MODULAR OUTFIT & BOOTS
  const outfitItem = resolveCatalogItem(catalog, appearance.outfitId, 'outfit');
  const shoesItem = resolveCatalogItem(catalog, appearance.shoesId, 'shoes');
  const armorItem = resolveCatalogItem(catalog, appearance.armorId, 'armor');

  const outfitVariant = outfitItem?.visualVariant || 'apprentice-robe';
  const rangerVariants = new Set([
    'forest-scout',
    'cobalt-courier',
    'silver-sentinel',
    'obsidian-ranger',
    'emerald-warden',
    'crimson-champion',
    'sunfire-paladin',
    'frost-valkyrie',
    'raven-regalia',
    'frost-blossom-tunic',
  ]);
  const useRangerBase = rangerVariants.has(outfitVariant);
  const outfitSetPrefix = `${isFemale ? 'Female' : 'Male'}_${useRangerBase ? 'Ranger' : 'Peasant'}`;
  const shoesUseRanger =
    shoesItem?.visualVariant === 'swift' ||
    shoesItem?.visualVariant === 'sunfire' ||
    shoesItem?.visualVariant === 'ranger' ||
    shoesItem?.visualVariant === 'cobalt-sabatons' ||
    shoesItem?.visualVariant === 'frost-walkers' ||
    shoesItem?.visualVariant === 'crimson-spurs' ||
    shoesItem?.visualVariant === 'astral-treads' ||
    shoesItem?.visualVariant === 'raven-talons' ||
    shoesItem?.visualVariant === 'pearl-slippers';
  const shoeSetPrefix = `${isFemale ? 'Female' : 'Male'}_${shoesUseRanger ? 'Ranger' : 'Peasant'}_Feet`;

  const fabHex = outfitItem?.accentColor || '#0F766E';
  const trimHex = outfitItem?.secondaryColor || '#1E293B';
  const outfitFin = resolveFinishMaterialProps(outfitItem?.materialFinish, fabHex);

  const createConfiguredOutfitMat = (origMat: THREE.MeshStandardMaterial, isBoot = false) => {
    const mat = origMat.clone();
    if (!isBoot && origMat.map && outfitVariant !== 'forest-scout') {
      mat.map = getRecoloredOutfitTexture(
        origMat.map,
        `${isFemale ? 'F' : 'M'}_${outfitVariant}_${fabHex}_${trimHex}`,
        {
          fabricHex: fabHex,
          trimHex,
          mode: useRangerBase ? 'ranger' : 'peasant',
        }
      );
    }
    if (!isBoot) {
      mat.metalness = Math.max(mat.metalness, outfitFin.metalness * 0.55);
      mat.roughness = outfitFin.roughness;
      if (outfitFin.emissiveIntensity > 0) {
        mat.emissive = new THREE.Color(fabHex);
        mat.emissiveIntensity = outfitFin.emissiveIntensity * 0.22;
      }
    }
    if (isBoot && shoesItem && shoesItem.visualVariant !== 'academy') {
      const bootFin = resolveFinishMaterialProps(shoesItem.materialFinish, shoesItem.accentColor);
      mat.color.set(shoesItem.accentColor || '#CBD5E1');
      mat.metalness = Math.max(0.18, bootFin.metalness * 0.65);
      mat.roughness = bootFin.roughness;
      if (bootFin.emissiveIntensity > 0) {
        mat.emissive = new THREE.Color(shoesItem.accentColor);
        mat.emissiveIntensity = bootFin.emissiveIntensity * 0.35;
      }
    }
    disposables.push(mat);
    return mat;
  };

  for (const sc of outfitsG.scenes) {
    sc.traverse((obj) => {
      if (!(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = obj as THREE.SkinnedMesh;
      const name = sm.name;

      const isOutfitPart =
        name.startsWith(outfitSetPrefix) &&
        !name.includes('Feet') &&
        !name.includes('Pauldron') &&
        !name.includes('Hood');

      const isShoePart = name.startsWith(shoeSetPrefix);

      const isPauldron =
        armorItem &&
        armorItem.visualVariant !== 'none' &&
        name.includes('Pauldron');

      if (isOutfitPart) {
        const mat = createConfiguredOutfitMat(sm.material as THREE.MeshStandardMaterial, false);
        bindExternalSkinnedMesh(sm, mat);
      } else if (isShoePart) {
        const mat = createConfiguredOutfitMat(sm.material as THREE.MeshStandardMaterial, true);
        bindExternalSkinnedMesh(sm, mat);
      } else if (isPauldron) {
        const mat = (sm.material as THREE.MeshStandardMaterial).clone();
        const armColor = armorItem.accentColor || '#CBD5E1';
        const armFin = resolveFinishMaterialProps(armorItem.materialFinish, armColor);
        mat.color.set(armColor);
        mat.metalness = Math.max(0.45, armFin.metalness);
        mat.roughness = Math.min(0.45, armFin.roughness);
        if (armFin.emissiveIntensity > 0) {
          mat.emissive = new THREE.Color(armorItem.secondaryColor || armColor);
          mat.emissiveIntensity = armFin.emissiveIntensity * 0.45;
        }
        disposables.push(mat);
        bindExternalSkinnedMesh(sm, mat);
      }
    });
  }

  // Close the Female Peasant collar cleanly + tailored princess silhouette (flared layered skirt, sash bow, puff sleeves, pearl slippers)
  if (spine03Bone && !useRangerBase) {
    const collarPos = new THREE.Vector3();
    spine03Bone.getWorldPosition(collarPos);
    const innerCollarGeo = new THREE.CylinderGeometry(0.068, 0.115, 0.11, 14);
    const innerCollarMat = new THREE.MeshPhysicalMaterial({
      color: trimHex,
      roughness: 0.48,
      metalness: 0.08,
      sheen: 0.6,
      sheenColor: new THREE.Color('#FFFFFF'),
    });
    disposables.push(innerCollarGeo, innerCollarMat);
    const innerCollar = new THREE.Mesh(innerCollarGeo, innerCollarMat);
    innerCollar.scale.set(1.05, 1, 0.68);
    attachWorldObjectToBone(
      spine03Bone,
      new THREE.Vector3(0, collarPos.y + 0.04, collarPos.z + 0.015),
      innerCollar
    );
  }

  const isDressOrRobeOutfit =
    isFemale &&
    (!useRangerBase ||
      outfitVariant === 'sapphire-scholar' ||
      outfitVariant === 'amethyst-enchanter' ||
      outfitVariant === 'starlight-archmage' ||
      outfitVariant === 'void-chronomancer' ||
      outfitVariant === 'aurora-sovereign' ||
      outfitVariant === 'frost-blossom-tunic');

  const isPrincessBallgown =
    isFemale &&
    (outfitVariant === 'princess-pastel-gown' ||
      outfitVariant === 'starlight-academy-dress' ||
      outfitVariant === 'aurora-sovereign' ||
      outfitVariant === 'starlight-archmage');

  if (isDressOrRobeOutfit && bonesByName['pelvis']) {
    const pelvisBone = bonesByName['pelvis'];
    const pPos = new THREE.Vector3();
    pelvisBone.getWorldPosition(pPos);
    const skirtGroup = new THREE.Group();

    const satinMat = new THREE.MeshPhysicalMaterial({
      color: fabHex,
      roughness: 0.34,
      metalness: 0.08,
      sheen: 0.85,
      sheenRoughness: 0.32,
      sheenColor: new THREE.Color(trimHex).lerp(new THREE.Color('#FFFFFF'), 0.45),
      clearcoat: 0.12,
      clearcoatRoughness: 0.35,
      side: THREE.DoubleSide,
    });
    const tulleMat = new THREE.MeshPhysicalMaterial({
      color: trimHex,
      roughness: 0.28,
      metalness: 0.12,
      sheen: 0.9,
      sheenColor: new THREE.Color('#FFFFFF'),
      transparent: true,
      opacity: isPrincessBallgown ? 0.86 : 0.72,
      side: THREE.DoubleSide,
    });
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: trimHex,
      roughness: 0.25,
      metalness: 0.18,
      sheen: 0.75,
      sheenColor: new THREE.Color('#FEF3C7'),
    });
    disposables.push(satinMat, tulleMat, ribbonMat);

    const skirtHeight = isPrincessBallgown ? 0.42 : 0.34;
    const bottomRadius = isPrincessBallgown ? 0.31 : 0.25;
    const skirtGeo = new THREE.CylinderGeometry(0.145, bottomRadius, skirtHeight, 26, 1, true);
    const hemTorusGeo = new THREE.TorusGeometry(bottomRadius - 0.008, 0.012, 8, 28);
    hemTorusGeo.rotateX(Math.PI / 2);
    const waistSashGeo = new THREE.TorusGeometry(0.142, 0.016, 10, 24);
    waistSashGeo.rotateX(Math.PI / 2);
    disposables.push(skirtGeo, hemTorusGeo, waistSashGeo);

    const skirtMesh = new THREE.Mesh(skirtGeo, satinMat);
    skirtMesh.position.y = -skirtHeight * 0.46;
    skirtMesh.scale.set(1, 1, options?.studyRoomMode ? 0.82 : 0.94);
    skirtGroup.add(skirtMesh);

    const hemTrim = new THREE.Mesh(hemTorusGeo, tulleMat);
    hemTrim.position.y = -skirtHeight * 0.95;
    hemTrim.scale.set(1, 1, options?.studyRoomMode ? 0.82 : 0.94);
    skirtGroup.add(hemTrim);

    if (isPrincessBallgown) {
      const overSkirtGeo = new THREE.CylinderGeometry(0.148, bottomRadius * 0.88, skirtHeight * 0.68, 22, 1, true);
      disposables.push(overSkirtGeo);
      const overSkirt = new THREE.Mesh(overSkirtGeo, tulleMat);
      overSkirt.position.y = -skirtHeight * 0.34;
      overSkirt.scale.set(1.03, 1, options?.studyRoomMode ? 0.84 : 0.95);
      skirtGroup.add(overSkirt);
    }

    const waistSash = new THREE.Mesh(waistSashGeo, ribbonMat);
    waistSash.position.y = 0.01;
    waistSash.scale.set(1.02, 1, 0.82);
    skirtGroup.add(waistSash);

    // Front/back dainty ribbon bow knot
    const bowLoopGeo = new THREE.BoxGeometry(0.044, 0.022, 0.012);
    const bowGemGeo = new THREE.OctahedronGeometry(0.012, 0);
    disposables.push(bowLoopGeo, bowGemGeo);
    const bowLeft = new THREE.Mesh(bowLoopGeo, ribbonMat);
    bowLeft.position.set(-0.022, 0.008, 0.125);
    bowLeft.rotation.z = 0.25;
    const bowRight = new THREE.Mesh(bowLoopGeo, ribbonMat);
    bowRight.position.set(0.022, 0.008, 0.125);
    bowRight.rotation.z = -0.25;
    const bowGem = new THREE.Mesh(bowGemGeo, ribbonMat);
    bowGem.position.set(0, 0.008, 0.132);
    skirtGroup.add(bowLeft, bowRight, bowGem);

    attachWorldObjectToBone(pelvisBone, new THREE.Vector3(pPos.x, pPos.y + 0.01, pPos.z), skirtGroup);
  }

  // Puffed princess shoulder sleeves when no armor pauldrons are equipped
  if (
    isFemale &&
    (!armorItem || armorItem.visualVariant === 'none') &&
    (isPrincessBallgown || outfitVariant === 'frost-blossom-tunic')
  ) {
    const puffGeo = new THREE.SphereGeometry(0.068, 14, 12);
    const puffMat = new THREE.MeshPhysicalMaterial({
      color: trimHex,
      roughness: 0.36,
      metalness: 0.05,
      sheen: 0.72,
      sheenColor: new THREE.Color('#FFFFFF'),
    });
    disposables.push(puffGeo, puffMat);
    for (const armKey of ['upperarm_l', 'upperarm_r'] as const) {
      const armBone = bonesByName[armKey];
      if (armBone) {
        const aPos = new THREE.Vector3();
        armBone.getWorldPosition(aPos);
        const puff = new THREE.Mesh(puffGeo, puffMat);
        puff.scale.set(1.05, 0.88, 1.05);
        attachWorldObjectToBone(armBone, new THREE.Vector3(aPos.x, aPos.y + 0.01, aPos.z), puff);
      }
    }
  }

  // Delicate satin ribbon bows for female pearl slippers / swift boots
  if (isFemale && (shoesItem?.visualVariant === 'pearl-slippers' || shoesItem?.visualVariant === 'swift')) {
    const shoeBowMat = new THREE.MeshStandardMaterial({
      color: shoesItem?.secondaryColor || '#FDF2F8',
      roughness: 0.28,
      metalness: 0.22,
    });
    const pearlGeo = new THREE.SphereGeometry(0.012, 10, 8);
    disposables.push(shoeBowMat, pearlGeo);
    for (const fKey of ['foot_l', 'foot_r'] as const) {
      const fBone = bonesByName[fKey];
      if (fBone) {
        const fPos = new THREE.Vector3();
        fBone.getWorldPosition(fPos);
        const pearl = new THREE.Mesh(pearlGeo, shoeBowMat);
        attachWorldObjectToBone(fBone, new THREE.Vector3(fPos.x, fPos.y + 0.02, fPos.z + 0.052), pearl);
      }
    }
  }

  if (
    spine03Bone &&
    (outfitItem?.materialFinish === 'runic' ||
      outfitItem?.materialFinish === 'celestial' ||
      outfitItem?.materialFinish === 'crystal')
  ) {
    const crestPos = new THREE.Vector3();
    spine03Bone.getWorldPosition(crestPos);
    const crestGeo = new THREE.OctahedronGeometry(0.026, 0);
    const crestMat = new THREE.MeshStandardMaterial({
      color: trimHex,
      emissive: fabHex,
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.55,
    });
    disposables.push(crestGeo, crestMat);
    const crestMesh = new THREE.Mesh(crestGeo, crestMat);
    crestMesh.scale.set(0.95, 1.3, 0.35);
    attachWorldObjectToBone(
      spine03Bone,
      new THREE.Vector3(0, crestPos.y + 0.018, crestPos.z + 0.118),
      crestMesh
    );
  }

  // Symmetrical right shoulder armor plate + winged/spiked/crystal embellishments & forearm bracers
  const rightArmBone = bonesByName['upperarm_r'];
  const leftArmBone = bonesByName['upperarm_l'];
  const armVariant = armorItem?.visualVariant || 'none';
  if (armorItem && armVariant !== 'none') {
    const armColor = armorItem.accentColor || '#CBD5E1';
    const armSec = armorItem.secondaryColor || '#FDE68A';
    const armFin = resolveFinishMaterialProps(armorItem.materialFinish, armSec);
    const pMat = new THREE.MeshStandardMaterial({
      color: armColor,
      metalness: Math.max(0.42, armFin.metalness),
      roughness: Math.min(0.55, armFin.roughness),
      emissive: armFin.emissive ? new THREE.Color(armSec) : new THREE.Color('#000000'),
      emissiveIntensity: armFin.emissiveIntensity * 0.4,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: armSec,
      emissive: armSec,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.45,
    });
    const pGeo = new THREE.SphereGeometry(0.095, 16, 12, 0, Math.PI * 1.4, 0, Math.PI * 0.58);
    const crestGeo = new THREE.ConeGeometry(0.022, 0.075, 4);
    disposables.push(pMat, gemMat, pGeo, crestGeo);

    if (rightArmBone) {
      const rPos = new THREE.Vector3();
      rightArmBone.getWorldPosition(rPos);
      const rGroup = new THREE.Group();
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.rotation.z = -0.35;
      pMesh.scale.set(1.08, 0.88, 1.12);
      rGroup.add(pMesh);
      if (
        armVariant === 'crimson-bastion' ||
        armVariant === 'dragonscale' ||
        armVariant === 'frost-plate' ||
        armVariant === 'celestial-plate' ||
        armVariant === 'astral-titan' ||
        armVariant === 'raven-vanguard'
      ) {
        const sp = new THREE.Mesh(crestGeo, gemMat);
        sp.position.set(-0.04, 0.068, 0);
        sp.rotation.z = 0.48;
        rGroup.add(sp);
      }
      attachWorldObjectToBone(
        rightArmBone,
        new THREE.Vector3(rPos.x - 0.025, rPos.y + 0.032, rPos.z),
        rGroup
      );
    }

    if (leftArmBone && (armVariant === 'celestial-plate' || armVariant === 'frost-plate' || armVariant === 'astral-titan' || armVariant === 'gold' || armVariant === 'emerald' || armVariant === 'runic-amethyst')) {
      const lPos = new THREE.Vector3();
      leftArmBone.getWorldPosition(lPos);
      const lGem = new THREE.Mesh(crestGeo, gemMat);
      lGem.rotation.z = -0.45;
      attachWorldObjectToBone(
        leftArmBone,
        new THREE.Vector3(lPos.x + 0.045, lPos.y + 0.088, lPos.z),
        lGem
      );
    }
  }

  // 3. CAPE (attached to spine_03 shoulder/back)
  const capeItem = resolveCatalogItem(catalog, appearance.capeId, 'cape');
  let capeHandles: ReturnType<typeof buildCapeAttachment> | null = null;
  if (spine03Bone && capeItem && capeItem.visualVariant !== 'none') {
    capeHandles = buildCapeAttachment(
      capeItem.visualVariant || 'traveler',
      capeItem.accentColor,
      capeItem.secondaryColor,
      capeItem.materialFinish
    );
    disposables.push(...capeHandles.disposables);
    const s3Pos = new THREE.Vector3();
    spine03Bone.getWorldPosition(s3Pos);
    attachWorldObjectToBone(
      spine03Bone,
      new THREE.Vector3(0, s3Pos.y + 0.06, s3Pos.z - 0.085),
      capeHandles.group
    );
  }

  // 4. ACCESSORY (19 distinct wearable props across Head / spine_03 / pelvis / lowerarms / orbit)
  const accItem = resolveCatalogItem(catalog, appearance.accessoryId, 'accessory');
  const builtAcc = buildAccessoryAttachment(
    accItem?.visualVariant || 'none',
    eyeWidth,
    accItem?.accentColor || '#FBBF24',
    accItem?.secondaryColor,
    disposables
  );
  let orbitAccessory: THREE.Group | null = null;
  if (builtAcc) {
    if (builtAcc.bracers) {
      for (const armBoneName of ['lowerarm_l', 'lowerarm_r'] as const) {
        const forearm = bonesByName[armBoneName];
        if (forearm) {
          const fPos = new THREE.Vector3();
          forearm.getWorldPosition(fPos);
          const clone = builtAcc.group.clone();
          attachWorldObjectToBone(forearm, fPos, clone);
        }
      }
    } else if (builtAcc.targetBone === 'orbit') {
      orbitAccessory = builtAcc.group;
      root.add(builtAcc.group);
    } else if (builtAcc.targetBone === 'Head' && headBone) {
      const v = accItem?.visualVariant || '';
      const isCrownSlot =
        v === 'tiara' ||
        v === 'pearl-tiara' ||
        v === 'crescent-diadem' ||
        v === 'royal-crown' ||
        v === 'laurel-wreath' ||
        v === 'celestial-halo' ||
        v === 'blossom-hairpin';
      const anchorPos = isCrownSlot
        ? new THREE.Vector3(eyeCenter.x, browMaxY + 0.024, eyeCenter.z + 0.008)
        : new THREE.Vector3(eyeCenter.x, eyeCenter.y + 0.002, eyeCenter.z + 0.015);
      attachWorldObjectToBone(headBone, anchorPos, builtAcc.group);
    } else if (builtAcc.targetBone === 'spine_03' && spine03Bone) {
      const s3Pos = new THREE.Vector3();
      spine03Bone.getWorldPosition(s3Pos);
      attachWorldObjectToBone(
        spine03Bone,
        new THREE.Vector3(0, s3Pos.y + 0.035, s3Pos.z + 0.115),
        builtAcc.group
      );
    } else if (builtAcc.targetBone === 'pelvis' && bonesByName['pelvis']) {
      const pPos = new THREE.Vector3();
      bonesByName['pelvis'].getWorldPosition(pPos);
      attachWorldObjectToBone(bonesByName['pelvis'], pPos, builtAcc.group);
    }
  }

  // 5. COMPANION (8 distinct creatures)
  const compItem = resolveCatalogItem(catalog, appearance.companionId, 'companion');
  const compHandles = buildCompanionNode(
    compItem?.visualVariant || 'none',
    compItem?.accentColor || '#38BDF8',
    compItem?.secondaryColor,
    disposables
  );
  if (compHandles) {
    root.add(compHandles.group);
  }

  // 6. GROUNDING PEDESTAL HALO OR STUDY ROOM DESK SCENE
  const frameColors = FRAME_COLOR_MAP[appearance.frameId] || FRAME_COLOR_MAP['frame-obsidian'];
  const studyRoomMode = Boolean(options?.studyRoomMode);
  let studyScene: StudyRoomSceneHandles | null = null;
  let haloMesh: THREE.Mesh | null = null;

  if (studyRoomMode) {
    studyScene = buildStudyRoomScene(frameColors.main);
    disposables.push(studyScene);
    root.add(studyScene.roomGroup);

    const handRightBone = bonesByName['hand_r'];
    if (handRightBone) {
      // Mount fountain pen cleanly inside right palm for seated writing
      const penMount = new THREE.Group();
      penMount.position.set(0.014, 0.048, -0.015);
      penMount.rotation.set(0.42, 0.15, -0.36);
      penMount.add(studyScene.heldPen);
      handRightBone.add(penMount);

      // Mount ceramic break mug cleanly in right hand during break drink clip
      const mugMount = new THREE.Group();
      mugMount.position.set(0.0, 0.055, -0.045);
      mugMount.rotation.set(Math.PI * 0.42, 0, Math.PI);
      mugMount.add(studyScene.heldMug);
      handRightBone.add(mugMount);
    }

    if (compHandles) {
      compHandles.group.position.set(-0.62, 1.32, 0.24);
    }
  } else {
    const haloGeo = new THREE.RingGeometry(0.42, 0.46, 48);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: frameColors.glow,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });
    const baseDiscGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.04, 40);
    const baseDiscMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.55,
      metalness: 0.45,
    });
    disposables.push(haloGeo, haloMat, baseDiscGeo, baseDiscMat);
    const baseDisc = new THREE.Mesh(baseDiscGeo, baseDiscMat);
    baseDisc.position.y = -0.022;
    haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.y = 0.003;
    root.add(baseDisc, haloMesh);
  }

  // Subtle anatomical eyelid blink strips anchored to Head bone (since GLB has 0 facial morph targets)
  const eyelidLeftMesh = (() => {
    if (!headBone) return null;
    const lidMat = new THREE.MeshStandardMaterial({
      color: computeCalibratedSkinMultiplier(appearance.skinTone).multiply(new THREE.Color('#E8B594')),
      roughness: 0.65,
      metalness: 0.02,
    });
    const lidGeo = new THREE.BoxGeometry(Math.max(0.024, eyeWidth * 0.34), 0.015, 0.006);
    disposables.push(lidMat, lidGeo);
    const group = new THREE.Group();
    const halfSpan = Math.max(0.026, eyeWidth * 0.42);
    const leftLid = new THREE.Mesh(lidGeo, lidMat);
    leftLid.position.set(halfSpan, 0, 0);
    const rightLid = new THREE.Mesh(lidGeo, lidMat);
    rightLid.position.set(-halfSpan, 0, 0);
    group.add(leftLid, rightLid);
    group.scale.y = 0.01;
    group.visible = false;
    attachWorldObjectToBone(
      headBone,
      new THREE.Vector3(eyeCenter.x, eyeCenter.y + 0.002, eyeCenter.z + 0.008),
      group
    );
    return group;
  })();

  // 7. ANIMATION MIXER SETUP (GLB clips + skeletal study/break clips)
  const studyClips = buildStudyAnimationClips(baseG.scene);
  const allClips = [...animsG.animations, ...studyClips];
  const mixer = new THREE.AnimationMixer(modelRoot);
  const actions: Partial<Record<CharacterAnimationState, THREE.AnimationAction>> = {};
  const availableClipNames = allClips.map((a) => a.name);

  (Object.keys(ANIM_CLIP_MAP) as CharacterAnimationState[]).forEach((stateKey) => {
    const spec = ANIM_CLIP_MAP[stateKey];
    const clip =
      THREE.AnimationClip.findByName(allClips, spec.primary) ||
      THREE.AnimationClip.findByName(allClips, spec.fallback);
    if (clip) {
      const action = mixer.clipAction(clip);
      action.setLoop(spec.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      action.clampWhenFinished = !spec.loop;
      if (spec.timeScale) action.timeScale = spec.timeScale;
      actions[stateKey] = action;
    }
  });

  let activeState: CharacterAnimationState = initialAnim;
  const syncStudyProps = (state: CharacterAnimationState, paused: boolean) => {
    if (!studyScene) return;
    if (paused && state.startsWith('study_') && !state.startsWith('study_break')) {
      studyScene.setPropMode('focus_paused');
    } else if (state === 'study_write') {
      studyScene.setPropMode('focus_writing');
    } else if (state === 'study_prepare' || state === 'study_read' || state === 'study_think') {
      studyScene.setPropMode('focus_reading');
    } else if (state === 'study_break_drink') {
      studyScene.setPropMode('break');
    } else {
      studyScene.setPropMode('stand');
    }
  };
  syncStudyProps(activeState, false);

  const initAction = actions[activeState] || actions.idle;
  if (initAction) {
    initAction.reset().play();
    mixer.update(0.05);
  }

  const setAnimationState = (next: CharacterAnimationState, immediate = false) => {
    if (next === activeState && actions[next]?.isRunning()) return;
    const prevAction = actions[activeState] || actions.idle;
    const nextAction = actions[next] || actions.idle;
    activeState = next;
    syncStudyProps(next, false);
    if (!nextAction) return;

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    const fadeSec = next.startsWith('study_') || prevAction?.getClip().name.startsWith('Study_') ? 0.38 : 0.26;
    if (prevAction && prevAction !== nextAction && !immediate) {
      prevAction.crossFadeTo(nextAction, fadeSec, true);
    } else if (prevAction && prevAction !== nextAction) {
      prevAction.stop();
    }
  };

  let blinkTimer = 2.8;
  let blinkPhase = 0;

  const update = (dt: number, elapsedSec: number, reducedMotion: boolean, isPaused = false) => {
    const freezePose = reducedMotion && (activeState === 'idle' || activeState === 'study_prepare');
    syncStudyProps(activeState, isPaused);

    const activeAction = actions[activeState] || actions.idle;
    if (activeAction) {
      const targetScale =
        isPaused && activeState.startsWith('study_') ? 0.08 : (ANIM_CLIP_MAP[activeState]?.timeScale ?? 1);
      activeAction.timeScale = targetScale;
    }

    if (!freezePose) {
      mixer.update(dt);
    }

    // Subtle natural blink cycle (~every 3.5s)
    if (eyelidLeftMesh && !reducedMotion) {
      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkPhase += dt * 11;
        if (blinkPhase >= Math.PI) {
          blinkPhase = 0;
          blinkTimer = 3.2 + (Math.sin(elapsedSec * 0.7) + 1) * 1.2;
          eyelidLeftMesh.visible = false;
          eyelidLeftMesh.scale.y = 0.01;
        } else {
          eyelidLeftMesh.visible = true;
          eyelidLeftMesh.scale.y = Math.max(0.04, Math.sin(blinkPhase));
        }
      }
    }

    if (capeHandles) {
      const isSeated =
        activeState === 'study_prepare' ||
        activeState === 'study_write' ||
        activeState === 'study_read' ||
        activeState === 'study_think';
      const waveAmp = activeState === 'run' ? 0.14 : activeState === 'walk' ? 0.08 : isSeated ? 0.012 : 0.032;
      const waveFreq = activeState === 'run' ? 6.5 : activeState === 'walk' ? 4.2 : 2.1;
      const baseTilt = activeState === 'run' ? 0.28 : activeState === 'walk' ? 0.14 : isSeated ? -0.06 : 0.05;
      capeHandles.midPivot.rotation.x = baseTilt + Math.sin(elapsedSec * waveFreq) * waveAmp;
      capeHandles.lowerPivot.rotation.x =
        baseTilt * 0.45 + Math.cos(elapsedSec * waveFreq - 0.6) * waveAmp * 0.85;
    }

    if (orbitAccessory) {
      orbitAccessory.rotation.y = elapsedSec * 0.85;
    }

    if (compHandles) {
      const spd = activeState === 'victory' || activeState === 'celebration' ? 2.1 : 1.0;
      const baseY = studyRoomMode ? 1.32 : 1.42;
      compHandles.group.position.y = baseY + Math.sin(elapsedSec * 2.2 * spd) * 0.045;
      compHandles.group.rotation.y = Math.sin(elapsedSec * 0.9 * spd) * 0.3 + 0.25;
      if (compHandles.wingL && compHandles.wingR) {
        const flap = Math.sin(elapsedSec * 7.2 * spd) * 0.38;
        compHandles.wingL.rotation.z = flap;
        compHandles.wingR.rotation.z = -flap;
      }
    }

    if (haloMesh) {
      haloMesh.rotation.y = elapsedSec * 0.35;
    }
  };

  let skinnedMeshCount = 0;
  modelRoot.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount++;
  });

  root.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(root);
  const topHeight = Number.isFinite(fullBox.max.y) ? fullBox.max.y : 1.85;

  const dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(modelRoot);
    disposables.forEach((d) => d.dispose());
  };

  return {
    root,
    modelRoot,
    mixer,
    actions,
    activeState,
    setAnimationState,
    update,
    dispose,
    diagnostics: {
      skinnedMeshCount,
      boneCount: Object.keys(bonesByName).length,
      clipNames: availableClipNames,
      topHeight,
    },
  };
}
