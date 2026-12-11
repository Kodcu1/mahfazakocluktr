import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Focus,
  Image as ImageIcon,
  MessageCircleHeart,
  RotateCcw,
  Sparkles,
  User,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AnimationIntensity,
  CharacterAnimationState,
  CharacterAppearanceConfig,
  CharacterCameraPreset,
  CharacterCatalogItem,
  CharacterEvolutionTier,
} from '../../types';
import { DEFAULT_CHARACTER_CATALOG } from '../../config/fantasyAcademyCatalog';
import { AcademyCharacterCanvas } from './AcademyCharacterCanvas';
import {
  FRAME_COLOR_MAP,
  type LoadedHeroRig,
  loadRiggedHero,
  preloadHeroGenderAssets,
} from './gltfHeroLoader';

export type CharacterStageFocusMode = 'full' | 'portrait';
export type CharacterStageThemeId = 'akademi' | 'kale' | 'sezon';

interface AcademyCharacter3DStageProps {
  appearance: CharacterAppearanceConfig;
  catalog?: CharacterCatalogItem[];
  evolutionRank?: CharacterEvolutionTier;
  academicLevel?: number;
  equippedTitle?: string;
  heroDisplayName?: string;
  animationState?: CharacterAnimationState;
  cameraPreset?: CharacterCameraPreset;
  focusMode?: CharacterStageFocusMode;
  stageTheme?: CharacterStageThemeId;
  animationIntensity?: AnimationIntensity;
  lowPerformanceMode?: boolean;
  interactive?: boolean;
  showControlsOverlay?: boolean;
  showAnimationBar?: boolean;
  studyRoomMode?: boolean;
  isAnimationPaused?: boolean;
  onAnimationStateChange?: (next: CharacterAnimationState) => void;
  onCameraPresetChange?: (next: CharacterCameraPreset) => void;
  onFocusModeChange?: (next: CharacterStageFocusMode) => void;
  onStageThemeChange?: (next: CharacterStageThemeId) => void;
  onTalkToHero?: () => void;
  heightClass?: string;
  className?: string;
}

const FULL_CAMERA_PRESET_COORDS: Record<CharacterCameraPreset, [number, number, number]> = {
  front: [0, 1.02, 3.42],
  'three-quarter': [1.22, 1.08, 3.18],
  side: [3.35, 1.04, 0.16],
  back: [0, 1.08, -3.45],
};

const PORTRAIT_CAMERA_PRESET_COORDS: Record<CharacterCameraPreset, [number, number, number]> = {
  front: [0, 1.56, 0.96],
  'three-quarter': [0.34, 1.57, 0.9],
  side: [0.95, 1.56, 0.06],
  back: [0, 1.58, -0.96],
};

const FULL_TARGET_COORDS: [number, number, number] = [0, 0.92, 0];
const PORTRAIT_TARGET_COORDS: [number, number, number] = [0, 1.5, 0.02];

const STUDY_CAMERA_PRESET_COORDS: Record<CharacterCameraPreset, [number, number, number]> = {
  front: [0.24, 1.46, 2.02],
  'three-quarter': [1.02, 1.44, 1.88],
  side: [1.98, 1.32, 0.36],
  back: [0, 1.44, -2.05],
};
const STUDY_TARGET_COORDS: [number, number, number] = [0.02, 0.86, 0.22];

const PRIMARY_ANIMS: Array<{ id: CharacterAnimationState; label: string }> = [
  { id: 'idle', label: 'Duruş' },
  { id: 'walk', label: 'Yürü' },
  { id: 'run', label: 'Koş' },
  { id: 'victory', label: 'Zafer' },
  { id: 'greeting', label: 'Selam' },
];

const EXTRA_ANIMS: Array<{ id: CharacterAnimationState; label: string }> = [
  { id: 'celebration', label: 'Kutlama' },
  { id: 'equip', label: 'Kuşanma' },
  { id: 'level_up', label: 'Seviye' },
  { id: 'chest_reward', label: 'Sandık' },
];

const CAMERA_LABELS: Array<{ id: CharacterCameraPreset; label: string }> = [
  { id: 'front', label: 'Ön' },
  { id: 'three-quarter', label: '3/4' },
  { id: 'side', label: 'Yan' },
  { id: 'back', label: 'Arka' },
];

const STAGE_THEMES: Record<
  CharacterStageThemeId,
  {
    label: string;
    bgCss: (frameMain: string) => string;
    glowCss: string;
    hemiSky: string;
    hemiGround: string;
    rimColor: string;
    keyColor: string;
  }
> = {
  akademi: {
    label: 'Akademi',
    bgCss: (frameMain) =>
      `radial-gradient(circle at 50% 34%, ${frameMain}26 0%, #15253E 42%, #0B1528 74%, #060C18 100%)`,
    glowCss: 'rgba(253, 224, 165, 0.14)',
    hemiSky: '#FFF8EE',
    hemiGround: '#3E4C63',
    rimColor: '#FFD6A5',
    keyColor: '#FFF4E4',
  },
  kale: {
    label: 'Kale Avlusu',
    bgCss: () =>
      'radial-gradient(circle at 50% 34%, rgba(245, 158, 11, 0.22) 0%, #232A3C 46%, #121726 78%, #0A0E17 100%)',
    glowCss: 'rgba(253, 212, 130, 0.18)',
    hemiSky: '#FFF6E0',
    hemiGround: '#4A3F35',
    rimColor: '#FCD34D',
    keyColor: '#FFF5E6',
  },
  sezon: {
    label: 'Sezon',
    bgCss: () =>
      'radial-gradient(circle at 50% 34%, rgba(20, 184, 166, 0.22) 0%, #132A3B 46%, #0B1B29 78%, #061019 100%)',
    glowCss: 'rgba(110, 231, 183, 0.16)',
    hemiSky: '#F0FDF9',
    hemiGround: '#2A434A',
    rimColor: '#99F6E4',
    keyColor: '#FFF8F0',
  },
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export const AcademyCharacter3DStage: React.FC<AcademyCharacter3DStageProps> = ({
  appearance,
  catalog = DEFAULT_CHARACTER_CATALOG,
  evolutionRank,
  academicLevel,
  equippedTitle,
  heroDisplayName,
  animationState: controlledAnim,
  cameraPreset: controlledCam,
  focusMode: controlledFocus,
  stageTheme: controlledTheme,
  animationIntensity = 'standard',
  lowPerformanceMode = false,
  interactive = true,
  showControlsOverlay = true,
  showAnimationBar = false,
  studyRoomMode = false,
  isAnimationPaused = false,
  onAnimationStateChange,
  onCameraPresetChange,
  onFocusModeChange,
  onStageThemeChange,
  onTalkToHero,
  heightClass = 'h-[410px] sm:h-[460px]',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [internalAnim, setInternalAnim] = useState<CharacterAnimationState>('idle');
  const [internalCam, setInternalCam] = useState<CharacterCameraPreset>('three-quarter');
  const [internalFocus, setInternalFocus] = useState<CharacterStageFocusMode>('full');
  const [internalTheme, setInternalTheme] = useState<CharacterStageThemeId>('akademi');
  const [showMoreAnims, setShowMoreAnims] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [force2D, setForce2D] = useState(false);
  const [isLoadingRig, setIsLoadingRig] = useState(true);
  const [crownScaleBoost, setCrownScaleBoost] = useState(1);

  const activeAnim = controlledAnim ?? internalAnim;
  const activeCam = controlledCam ?? internalCam;
  const activeFocus = controlledFocus ?? internalFocus;
  const activeTheme = controlledTheme ?? internalTheme;

  const animRef = useRef<CharacterAnimationState>(activeAnim);
  animRef.current = activeAnim;
  const isPausedRef = useRef<boolean>(isAnimationPaused);
  isPausedRef.current = isAnimationPaused;

  const getCamCoords = (
    cam: CharacterCameraPreset,
    focus: CharacterStageFocusMode,
    boost = crownScaleBoost
  ): [number, number, number] => {
    if (studyRoomMode && focus !== 'portrait') {
      return STUDY_CAMERA_PRESET_COORDS[cam];
    }
    const base =
      focus === 'portrait' ? PORTRAIT_CAMERA_PRESET_COORDS[cam] : FULL_CAMERA_PRESET_COORDS[cam];
    if (boost <= 1) return base;
    return [base[0] * boost, base[1], base[2] * boost];
  };

  const getTargetCoords = (focus: CharacterStageFocusMode): [number, number, number] =>
    focus === 'portrait'
      ? PORTRAIT_TARGET_COORDS
      : studyRoomMode
      ? STUDY_TARGET_COORDS
      : FULL_TARGET_COORDS;

  const targetCamVecRef = useRef<THREE.Vector3>(
    new THREE.Vector3(...getCamCoords(activeCam, activeFocus))
  );
  const targetLookVecRef = useRef<THREE.Vector3>(
    new THREE.Vector3(...getTargetCoords(activeFocus))
  );
  const camTransitionActiveRef = useRef<boolean>(false);

  const reducedMotion = useMemo(() => {
    if (animationIntensity === 'off' || animationIntensity === 'reduced') return true;
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  }, [animationIntensity]);

  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  const frameColors = FRAME_COLOR_MAP[appearance.frameId] || FRAME_COLOR_MAP['frame-obsidian'];
  const themeConfig = STAGE_THEMES[activeTheme] || STAGE_THEMES.akademi;

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rigRef = useRef<LoadedHeroRig | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
  } | null>(null);
  const buildReqIdRef = useRef<number>(0);
  const zoomScratchRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const handleSetAnim = (next: CharacterAnimationState) => {
    setInternalAnim(next);
    onAnimationStateChange?.(next);
    rigRef.current?.setAnimationState(next);
  };

  const handleSetCam = (next: CharacterCameraPreset) => {
    setInternalCam(next);
    onCameraPresetChange?.(next);
    targetCamVecRef.current.set(...getCamCoords(next, activeFocus));
    targetLookVecRef.current.set(...getTargetCoords(activeFocus));
    camTransitionActiveRef.current = true;
  };

  const handleSetFocus = (next: CharacterStageFocusMode) => {
    setInternalFocus(next);
    onFocusModeChange?.(next);
    targetCamVecRef.current.set(...getCamCoords(activeCam, next));
    targetLookVecRef.current.set(...getTargetCoords(next));
    camTransitionActiveRef.current = true;
  };

  const handleSetTheme = (next: CharacterStageThemeId) => {
    setInternalTheme(next);
    onStageThemeChange?.(next);
  };

  const handleResetView = () => {
    setInternalCam('three-quarter');
    setInternalFocus('full');
    onCameraPresetChange?.('three-quarter');
    onFocusModeChange?.('full');
    targetCamVecRef.current.set(...getCamCoords('three-quarter', 'full'));
    targetLookVecRef.current.set(...FULL_TARGET_COORDS);
    camTransitionActiveRef.current = true;
  };

  const handleZoomStep = (direction: 'in' | 'out') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    camTransitionActiveRef.current = false;
    const offset = zoomScratchRef.current.copy(cam.position).sub(ctrl.target);
    const currentDist = offset.length();
    const factor = direction === 'in' ? 0.84 : 1.18;
    const nextDist = THREE.MathUtils.clamp(currentDist * factor, ctrl.minDistance, ctrl.maxDistance);
    offset.normalize().multiplyScalar(nextDist);
    cam.position.copy(ctrl.target).add(offset);
    ctrl.update();
  };

  useEffect(() => {
    targetCamVecRef.current.set(...getCamCoords(activeCam, activeFocus, crownScaleBoost));
    targetLookVecRef.current.set(...getTargetCoords(activeFocus));
    camTransitionActiveRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCam, activeFocus, crownScaleBoost]);

  useEffect(() => {
    if (!lowPerformanceMode && !force2D) {
      preloadHeroGenderAssets(appearance.genderAppearance);
    }
  }, [appearance.genderAppearance, lowPerformanceMode, force2D]);

  useEffect(() => {
    const lights = lightsRef.current;
    if (!lights) return;
    lights.hemi.color.set(themeConfig.hemiSky);
    lights.hemi.groundColor.set(themeConfig.hemiGround);
    lights.key.color.set(themeConfig.keyColor);
    lights.rim.color.set(themeConfig.rimColor);
  }, [themeConfig]);

  useEffect(() => {
    if (rigRef.current) {
      rigRef.current.setAnimationState(activeAnim);
    }
  }, [activeAnim]);

  useEffect(() => {
    if (lowPerformanceMode || force2D) return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const glCtx = renderer.getContext();
    const isSoftware = detectSoftwareGl(glCtx);

    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = false;

    const width = Math.max(container.clientWidth, 200);
    const height = Math.max(container.clientHeight, 180);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Warm 3-Point Studio Rig (luminous Pixar / Genshin fantasy academy finish, zero harsh brow shadows)
    const hemi = new THREE.HemisphereLight(themeConfig.hemiSky, themeConfig.hemiGround, 1.3);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(themeConfig.keyColor, 1.85);
    keyLight.position.set(2.0, 3.05, 3.85);
    scene.add(keyLight);

    const beautyFill = new THREE.DirectionalLight('#FFEAEF', 0.95);
    beautyFill.position.set(-0.2, 1.56, 3.6);
    scene.add(beautyFill);

    const rimLight = new THREE.DirectionalLight(themeConfig.rimColor, 1.65);
    rimLight.position.set(-2.35, 2.55, -2.95);
    scene.add(rimLight);

    const sideFill = new THREE.DirectionalLight('#F3E8FF', 0.56);
    sideFill.position.set(-2.45, 1.75, 2.15);
    scene.add(sideFill);

    lightsRef.current = { hemi, key: keyLight, rim: rimLight };

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.set(...getCamCoords(activeCam, activeFocus));
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...getTargetCoords(activeFocus));
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = interactive;
    controls.enableRotate = interactive;
    controls.minDistance = 0.72;
    controls.maxDistance = 4.9;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();
    controlsRef.current = controls;

    const stopCamTween = () => {
      camTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', stopCamTween);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !rendererRef.current || !cameraRef.current) return;
      const w = Math.max(Math.round(entry.contentRect.width), 180);
      const h = Math.max(Math.round(entry.contentRect.height), 160);
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    });
    ro.observe(container);

    let prevMs = performance.now();
    let lastDrawMs = 0;
    let elapsedSec = 0;
    let rafId = 0;
    const minFrameIntervalMs = isSoftware ? 32 : 0;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      if (minFrameIntervalMs > 0 && nowMs - lastDrawMs < minFrameIntervalMs) {
        return;
      }
      lastDrawMs = nowMs;

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) / 1000));
      prevMs = nowMs;

      const rig = rigRef.current;
      if (!rendererRef.current || !cameraRef.current || !sceneRef.current) return;

      if (rig) {
        const freeze =
          reducedMotionRef.current &&
          (animRef.current === 'idle' || animRef.current === 'study_prepare');
        if (!freeze && !isPausedRef.current) elapsedSec += dt;
        rig.update(dt, elapsedSec, reducedMotionRef.current, isPausedRef.current);
      }

      if (camTransitionActiveRef.current && controlsRef.current) {
        cameraRef.current.position.x = THREE.MathUtils.damp(
          cameraRef.current.position.x,
          targetCamVecRef.current.x,
          7.5,
          dt
        );
        cameraRef.current.position.y = THREE.MathUtils.damp(
          cameraRef.current.position.y,
          targetCamVecRef.current.y,
          7.5,
          dt
        );
        cameraRef.current.position.z = THREE.MathUtils.damp(
          cameraRef.current.position.z,
          targetCamVecRef.current.z,
          7.5,
          dt
        );
        controlsRef.current.target.x = THREE.MathUtils.damp(
          controlsRef.current.target.x,
          targetLookVecRef.current.x,
          8,
          dt
        );
        controlsRef.current.target.y = THREE.MathUtils.damp(
          controlsRef.current.target.y,
          targetLookVecRef.current.y,
          8,
          dt
        );
        controlsRef.current.target.z = THREE.MathUtils.damp(
          controlsRef.current.target.z,
          targetLookVecRef.current.z,
          8,
          dt
        );

        const posDone = cameraRef.current.position.distanceTo(targetCamVecRef.current) < 0.012;
        const lookDone = controlsRef.current.target.distanceTo(targetLookVecRef.current) < 0.01;
        if (posDone && lookDone) {
          camTransitionActiveRef.current = false;
        }
      }

      controls.update();
      rendererRef.current.render(sceneRef.current, cameraRef.current);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      buildReqIdRef.current++;
      ro.disconnect();
      controls.removeEventListener('start', stopCamTween);
      controls.dispose();
      renderer?.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer?.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        rigRef.current.dispose();
        rigRef.current = null;
      }
      lightsRef.current = null;
      envRT.dispose();
      pmrem.dispose();
      renderer?.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowPerformanceMode, force2D, interactive]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || lowPerformanceMode || force2D || webglFailed) return;

    const reqId = ++buildReqIdRef.current;
    if (!rigRef.current) setIsLoadingRig(true);

    loadRiggedHero(appearance, catalog, animRef.current, { studyRoomMode })
      .then((nextRig) => {
        if (reqId !== buildReqIdRef.current || !sceneRef.current) {
          nextRig.dispose();
          return;
        }
        if (rigRef.current) {
          sceneRef.current.remove(rigRef.current.root);
          rigRef.current.dispose();
        }
        sceneRef.current.add(nextRig.root);
        rigRef.current = nextRig;
        nextRig.setAnimationState(animRef.current, true);
        const topY = nextRig.diagnostics.topHeight ?? 1.85;
        setCrownScaleBoost(topY > 1.92 ? 1.09 : 1);
        setIsLoadingRig(false);
      })
      .catch(() => {
        if (reqId === buildReqIdRef.current) {
          setIsLoadingRig(false);
          setWebglFailed(true);
        }
      });
  }, [appearance, catalog, lowPerformanceMode, force2D, webglFailed, studyRoomMode]);

  const useFallback2D = lowPerformanceMode || force2D || webglFailed;
  const extraAnimActive = EXTRA_ANIMS.some((a) => a.id === activeAnim);
  const hasTopBar =
    Boolean(heroDisplayName || evolutionRank || typeof academicLevel === 'number') ||
    showControlsOverlay;
  const hasBottomBar =
    showControlsOverlay || showAnimationBar || Boolean(equippedTitle) || Boolean(onTalkToHero);

  return (
    <div
      className={`relative w-full rounded-3xl overflow-hidden border select-none flex flex-col ${heightClass} ${className}`}
      style={{
        borderColor: frameColors.main,
        background: studyRoomMode
          ? `radial-gradient(circle at 38% 36%, rgba(251, 191, 36, 0.20) 0%, #142238 48%, #09111E 100%)`
          : themeConfig.bgCss(frameColors.main),
        boxShadow: `0 18px 42px -12px rgba(2, 6, 23, 0.8), inset 0 0 28px ${frameColors.main}22`,
      }}
    >
      {/* Subtle non-pulsing radial spotlight behind hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: studyRoomMode
            ? 'radial-gradient(ellipse 68% 60% at 38% 45%, rgba(251, 191, 36, 0.16) 0%, transparent 74%)'
            : `radial-gradient(ellipse 65% 58% at 50% 45%, ${themeConfig.glowCss} 0%, transparent 72%)`,
        }}
      />

      {/* TOP BAR: Hero Identity (Left) + Unified Grouped Camera Controls (Right) */}
      {hasTopBar && (
        <div className="relative z-10 shrink-0 px-2.5 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-1.5 bg-gradient-to-b from-slate-950/75 to-transparent">
          {(heroDisplayName || evolutionRank || typeof academicLevel === 'number') ? (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {heroDisplayName && (
                <span className="px-2.5 py-1 rounded-xl bg-slate-950/90 border border-slate-700/90 text-[11px] sm:text-xs font-extrabold text-white truncate max-w-[145px] sm:max-w-[200px] shadow-sm">
                  {heroDisplayName}
                </span>
              )}
              {typeof academicLevel === 'number' && (
                <span className="px-2 py-1 rounded-xl bg-slate-950/90 border border-sky-400/40 text-[10px] sm:text-[11px] font-extrabold text-sky-300 tabular-nums">
                  Sv. {academicLevel}
                </span>
              )}
              {evolutionRank && (
                <span
                  className="hidden md:inline-block px-2.5 py-1 rounded-xl bg-slate-950/90 border border-slate-700 text-[11px] font-extrabold truncate"
                  style={{ color: evolutionRank.badgeColor }}
                >
                  {evolutionRank.title}
                </span>
              )}
            </div>
          ) : (
            <span />
          )}

          {showControlsOverlay && !useFallback2D && (
            <div
              role="toolbar"
              aria-label="Kamera kontrolleri"
              className="inline-flex flex-wrap items-center rounded-xl bg-slate-950/95 border border-slate-700/90 p-0.5 gap-0.5 shadow-sm ml-auto"
            >
              {CAMERA_LABELS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleSetCam(cam.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold transition ${
                    activeCam === cam.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
              {interactive && (
                <>
                  <span className="w-px h-4 bg-slate-700 mx-0.5" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => handleZoomStep('in')}
                    aria-label="Yakınlaştır"
                    title="Yakınlaştır"
                    className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-slate-800/80 transition"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleZoomStep('out')}
                    aria-label="Uzaklaştır"
                    title="Uzaklaştır"
                    className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-slate-800/80 transition"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Kamerayı Sıfırla"
                    title="Kamerayı Sıfırla"
                    className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-slate-800/80 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* CENTER: Unobstructed Centered Character Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center">
        {useFallback2D ? (
          <div
            onClick={() => onTalkToHero?.()}
            className={`w-full h-full flex flex-col items-center justify-center p-2 ${
              onTalkToHero ? 'cursor-pointer' : ''
            }`}
          >
            <AcademyCharacterCanvas
              appearance={appearance}
              catalog={catalog}
              evolutionRank={evolutionRank}
              academicLevel={academicLevel}
              size="hero"
              showFrame={false}
              portraitMode={activeFocus === 'portrait'}
              animationIntensity={animationIntensity}
              className="!w-full !h-full max-w-[340px] max-h-[450px] !rounded-2xl"
            />
          </div>
        ) : (
          <div
            ref={containerRef}
            onPointerDown={(e) => {
              pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              if (!onTalkToHero || !pointerDownPosRef.current) return;
              const dx = e.clientX - pointerDownPosRef.current.x;
              const dy = e.clientY - pointerDownPosRef.current.y;
              pointerDownPosRef.current = null;
              if (Math.hypot(dx, dy) < 6) {
                onTalkToHero();
              }
            }}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            aria-label="3D Akademi Karakter Sahnesi"
          />
        )}

        {!useFallback2D && isLoadingRig && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-2 shadow-lg">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
              3D Kahraman Yükleniyor...
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM DOCK: Scene Selection + View/2D Mode + Animations + Talk CTA */}
      {hasBottomBar && (
        <div className="relative z-10 shrink-0 px-2.5 pb-2.5 pt-1.5 flex flex-col gap-1.5 bg-slate-950/88 border-t border-slate-800/80">
          {/* Row 1: Stage Theme Selector (Left) aligned with Tam Boy / Portre + 2D Mod (Right) */}
          {showControlsOverlay && (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-700/90 p-0.5 gap-0.5">
                <ImageIcon className="w-3 h-3 text-slate-400 ml-1.5 mr-0.5" aria-hidden="true" />
                {(Object.keys(STAGE_THEMES) as CharacterStageThemeId[]).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => handleSetTheme(tid)}
                    className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold transition ${
                      activeTheme === tid
                        ? 'bg-emerald-400 text-slate-950'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    {STAGE_THEMES[tid].label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 ml-auto">
                <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-700/90 p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleSetFocus('full')}
                    className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1 transition ${
                      activeFocus === 'full'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <User className="w-3 h-3" />
                    Tam Boy
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetFocus('portrait')}
                    className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1 transition ${
                      activeFocus === 'portrait'
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <Focus className="w-3 h-3" />
                    Portre
                  </button>
                </div>

                {!lowPerformanceMode && !webglFailed && (
                  <button
                    type="button"
                    onClick={() => setForce2D((v) => !v)}
                    title={force2D ? '3D Sahneye Dön' : '2D Hafif Görünüme Geç'}
                    className="px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700/90 text-[10px] sm:text-[11px] font-bold text-slate-200 hover:text-white inline-flex items-center gap-1"
                  >
                    <Eye className="w-3 h-3 text-sky-400" />
                    {force2D ? '3D Aç' : '2D Mod'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Extra Animations Popover Row */}
          {showAnimationBar && !useFallback2D && showMoreAnims && (
            <div className="self-end inline-flex flex-wrap items-center rounded-xl bg-slate-900 border border-slate-700/90 p-0.5 gap-0.5">
              {EXTRA_ANIMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSetAnim(item.id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition ${
                    activeAnim === item.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-200 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Row 2: Equipped Title + Talk CTA (Left) & Animations (Right) */}
          {(equippedTitle || onTalkToHero || (showAnimationBar && !useFallback2D)) && (
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {equippedTitle && (
                  <div className="px-2.5 py-1 rounded-xl bg-slate-900 border border-amber-400/35 text-[10px] sm:text-[11px] font-bold text-amber-300 inline-flex items-center gap-1 max-w-[185px] truncate">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">{equippedTitle}</span>
                  </div>
                )}
                {onTalkToHero && (
                  <button
                    type="button"
                    onClick={onTalkToHero}
                    className="px-2.5 py-1 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-[10px] sm:text-[11px] font-extrabold text-sky-200 inline-flex items-center gap-1 transition"
                  >
                    <MessageCircleHeart className="w-3.5 h-3.5 text-sky-300" />
                    Kahramanımla Konuş
                  </button>
                )}
              </div>

              {showAnimationBar && !useFallback2D && (
                <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-700/90 p-0.5 gap-0.5 ml-auto">
                  {PRIMARY_ANIMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSetAnim(item.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold transition ${
                        activeAnim === item.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Diğer animasyonlar"
                    title="Diğer animasyonlar (Kutlama, Kuşanma, Seviye, Sandık)"
                    onClick={() => setShowMoreAnims((v) => !v)}
                    className={`px-1.5 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center transition ${
                      showMoreAnims || extraAnimActive
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    {showMoreAnims ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
