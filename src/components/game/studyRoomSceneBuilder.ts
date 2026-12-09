import * as THREE from 'three';

export interface StudyRoomSceneHandles {
  roomGroup: THREE.Group;
  heldPen: THREE.Group;
  heldMug: THREE.Group;
  deskMug: THREE.Group;
  deskCupPen: THREE.Mesh;
  lampPointLight: THREE.PointLight;
  setPropMode: (mode: 'focus_writing' | 'focus_reading' | 'focus_paused' | 'break' | 'stand') => void;
  dispose: () => void;
}

function createNotebookPageTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FCF9EE';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal notebook lines
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
  ctx.lineWidth = 1;
  for (let y = 24; y < canvas.height - 14; y += 14) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(canvas.width - 14, y);
    ctx.stroke();
  }

  // Margin line
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
  ctx.beginPath();
  ctx.moveTo(32, 10);
  ctx.lineTo(32, canvas.height - 10);
  ctx.stroke();

  // Neat stylized handwritten ink strokes
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  const lines = [48, 62, 76, 90, 104, 118, 132];
  lines.forEach((y, idx) => {
    const endX = 110 + ((idx * 37) % 105);
    ctx.beginPath();
    ctx.moveTo(42, y - 4);
    for (let x = 48; x < endX; x += 12) {
      ctx.lineTo(x, y - 4 + (Math.sin(x * 0.25 + idx) > 0 ? 2 : -1.5));
    }
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 3D Fantasy Academy Study Room props (wooden desk, cushioned chair, stacked hardcover books,
 * open ruled notebook, warm brass desk lamp, ceramic potted plant, handheld pen & ceramic break mug, rug).
 */
export function buildStudyRoomScene(accentHex = '#0F766E'): StudyRoomSceneHandles {
  const disposables: Array<{ dispose: () => void }> = [];
  const roomGroup = new THREE.Group();
  roomGroup.name = 'AcademyStudyRoom';

  // Materials
  const oakWoodMat = new THREE.MeshStandardMaterial({
    color: '#7C4A27',
    roughness: 0.62,
    metalness: 0.05,
  });
  const darkWalnutMat = new THREE.MeshStandardMaterial({
    color: '#4B2B15',
    roughness: 0.68,
    metalness: 0.06,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.78,
    metalness: 0.04,
  });
  const rugMat = new THREE.MeshStandardMaterial({
    color: '#17253B',
    roughness: 0.92,
    metalness: 0.02,
  });
  const rugTrimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.84,
    metalness: 0.05,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#D97706',
    roughness: 0.26,
    metalness: 0.82,
  });
  const lampShadeMat = new THREE.MeshStandardMaterial({
    color: '#0F766E',
    roughness: 0.36,
    metalness: 0.24,
  });
  const warmBulbMat = new THREE.MeshStandardMaterial({
    color: '#FEF3C7',
    emissive: '#FBBF24',
    emissiveIntensity: 1.55,
    roughness: 0.2,
  });
  const paperTex = createNotebookPageTexture();
  if (paperTex) disposables.push(paperTex);
  const pageMat = new THREE.MeshStandardMaterial({
    color: '#FEFCE8',
    map: paperTex ?? null,
    roughness: 0.86,
    metalness: 0.01,
  });
  const potMat = new THREE.MeshStandardMaterial({
    color: '#D97757',
    roughness: 0.72,
    metalness: 0.04,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: '#3F2A1D',
    roughness: 0.95,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#10B981',
    roughness: 0.55,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const mugCeramicMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    roughness: 0.24,
    metalness: 0.08,
  });
  const teaLiquidMat = new THREE.MeshStandardMaterial({
    color: '#92400E',
    roughness: 0.16,
    metalness: 0.1,
  });

  disposables.push(
    oakWoodMat,
    darkWalnutMat,
    cushionMat,
    rugMat,
    rugTrimMat,
    brassMat,
    lampShadeMat,
    warmBulbMat,
    pageMat,
    potMat,
    soilMat,
    leafMat,
    mugCeramicMat,
    teaLiquidMat
  );

  // 1. Cozy Woven Floor Rug (y = 0.004)
  const rugGeo = new THREE.BoxGeometry(1.52, 0.008, 1.38);
  const rugBorderGeo = new THREE.BoxGeometry(1.58, 0.005, 1.44);
  disposables.push(rugGeo, rugBorderGeo);
  const rugBorder = new THREE.Mesh(rugBorderGeo, rugTrimMat);
  rugBorder.position.set(0, 0.0025, 0.24);
  const rugMain = new THREE.Mesh(rugGeo, rugMat);
  rugMain.position.set(0, 0.006, 0.24);
  roomGroup.add(rugBorder, rugMain);

  // 2. Ergonomic Wooden & Cushioned Study Chair (seat top y = 0.445m, centered at z = -0.04)
  const chairGroup = new THREE.Group();
  const seatGeo = new THREE.BoxGeometry(0.44, 0.05, 0.42);
  const cushionGeo = new THREE.BoxGeometry(0.4, 0.036, 0.38);
  const backPostGeo = new THREE.BoxGeometry(0.036, 0.52, 0.036);
  const backPanelGeo = new THREE.BoxGeometry(0.42, 0.28, 0.035);
  const chairLegGeo = new THREE.CylinderGeometry(0.02, 0.015, 0.42, 10);
  disposables.push(seatGeo, cushionGeo, backPostGeo, backPanelGeo, chairLegGeo);

  const seatBase = new THREE.Mesh(seatGeo, darkWalnutMat);
  seatBase.position.set(0, 0.405, -0.03);
  const seatCushion = new THREE.Mesh(cushionGeo, cushionMat);
  seatCushion.position.set(0, 0.435, -0.025);
  chairGroup.add(seatBase, seatCushion);

  for (const [lx, lz] of [
    [-0.18, -0.2],
    [0.18, -0.2],
    [-0.18, 0.14],
    [0.18, 0.14],
  ]) {
    const leg = new THREE.Mesh(chairLegGeo, darkWalnutMat);
    leg.position.set(lx, 0.21, lz);
    chairGroup.add(leg);
  }
  for (const sx of [-0.18, 0.18]) {
    const post = new THREE.Mesh(backPostGeo, darkWalnutMat);
    post.position.set(sx, 0.66, -0.225);
    post.rotation.x = -0.08;
    chairGroup.add(post);
  }
  const backPanel = new THREE.Mesh(backPanelGeo, cushionMat);
  backPanel.position.set(0, 0.77, -0.23);
  backPanel.rotation.x = -0.08;
  chairGroup.add(backPanel);
  roomGroup.add(chairGroup);

  // 3. Wooden Study Desk (tabletop top y = 0.74m, front edge at z = 0.21, depth 0.54 -> center z = 0.48)
  const deskGroup = new THREE.Group();
  const topGeo = new THREE.BoxGeometry(1.18, 0.036, 0.54);
  const apronGeo = new THREE.BoxGeometry(1.06, 0.065, 0.44);
  const deskLegGeo = new THREE.BoxGeometry(0.048, 0.71, 0.048);
  const drawerFaceGeo = new THREE.BoxGeometry(0.28, 0.052, 0.015);
  const pullGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.055, 8);
  pullGeo.rotateZ(Math.PI / 2);
  disposables.push(topGeo, apronGeo, deskLegGeo, drawerFaceGeo, pullGeo);

  const deskTop = new THREE.Mesh(topGeo, oakWoodMat);
  deskTop.position.set(0, 0.722, 0.48);
  const deskApron = new THREE.Mesh(apronGeo, darkWalnutMat);
  deskApron.position.set(0, 0.675, 0.48);
  deskGroup.add(deskTop, deskApron);

  for (const [lx, lz] of [
    [-0.53, 0.24],
    [0.53, 0.24],
    [-0.53, 0.71],
    [0.53, 0.71],
  ]) {
    const leg = new THREE.Mesh(deskLegGeo, darkWalnutMat);
    leg.position.set(lx, 0.355, lz);
    deskGroup.add(leg);
  }

  for (const dx of [-0.3, 0.3]) {
    const drawer = new THREE.Mesh(drawerFaceGeo, oakWoodMat);
    drawer.position.set(dx, 0.675, 0.256);
    const pull = new THREE.Mesh(pullGeo, brassMat);
    pull.position.set(dx, 0.675, 0.244);
    deskGroup.add(drawer, pull);
  }
  roomGroup.add(deskGroup);

  // 4. Open Notebook centered on desk in front of student's hands (y = 0.745, z = 0.36)
  const notebookGroup = new THREE.Group();
  notebookGroup.position.set(0.02, 0.744, 0.36);
  const coverMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.58 });
  const coverGeo = new THREE.BoxGeometry(0.32, 0.008, 0.23);
  const pageHalfGeo = new THREE.BoxGeometry(0.145, 0.011, 0.21);
  const spineGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.22, 8);
  spineGeo.rotateX(Math.PI / 2);
  disposables.push(coverMat, coverGeo, pageHalfGeo, spineGeo);

  const nbCover = new THREE.Mesh(coverGeo, coverMat);
  const nbPageL = new THREE.Mesh(pageHalfGeo, pageMat);
  nbPageL.position.set(-0.075, 0.007, 0);
  nbPageL.rotation.z = -0.025;
  const nbPageR = new THREE.Mesh(pageHalfGeo, pageMat);
  nbPageR.position.set(0.075, 0.007, 0);
  nbPageR.rotation.z = 0.025;
  const nbSpine = new THREE.Mesh(spineGeo, darkWalnutMat);
  nbSpine.position.set(0, 0.008, 0);
  notebookGroup.add(nbCover, nbPageL, nbPageR, nbSpine);
  roomGroup.add(notebookGroup);

  // 5. Stacked Academy Textbooks (left-outer desk corner: x = +0.40, z = 0.46)
  const booksGroup = new THREE.Group();
  booksGroup.position.set(0.4, 0.74, 0.48);
  const bookSpecs = [
    { w: 0.21, h: 0.032, d: 0.16, color: '#1E3A8A', rotY: 0.14, y: 0.016 },
    { w: 0.19, h: 0.028, d: 0.145, color: '#0F766E', rotY: -0.08, y: 0.046 },
    { w: 0.17, h: 0.024, d: 0.135, color: '#991B1B', rotY: 0.24, y: 0.072 },
  ];
  for (const bs of bookSpecs) {
    const bWrap = new THREE.Group();
    bWrap.position.y = bs.y;
    bWrap.rotation.y = bs.rotY;
    const bCoverMat = new THREE.MeshStandardMaterial({ color: bs.color, roughness: 0.5 });
    const bCoverGeo = new THREE.BoxGeometry(bs.w, bs.h, bs.d);
    const bPagesGeo = new THREE.BoxGeometry(bs.w * 0.92, bs.h * 0.78, bs.d * 0.92);
    disposables.push(bCoverMat, bCoverGeo, bPagesGeo);
    const cov = new THREE.Mesh(bCoverGeo, bCoverMat);
    const pgs = new THREE.Mesh(bPagesGeo, pageMat);
    pgs.position.x = -0.008;
    bWrap.add(cov, pgs);
    booksGroup.add(bWrap);
  }
  roomGroup.add(booksGroup);

  // 6. Small Ceramic Potted Plant (outer right-front corner x = +0.44, z = 0.30)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(0.45, 0.74, 0.31);
  const potGeo = new THREE.CylinderGeometry(0.052, 0.038, 0.082, 14);
  const soilGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.012, 12);
  const leafGeo = new THREE.ConeGeometry(0.018, 0.095, 5);
  disposables.push(potGeo, soilGeo, leafGeo);

  const potMesh = new THREE.Mesh(potGeo, potMat);
  potMesh.position.y = 0.041;
  const soilMesh = new THREE.Mesh(soilGeo, soilMat);
  soilMesh.position.y = 0.078;
  plantGroup.add(potMesh, soilMesh);

  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(Math.cos(ang) * 0.022, 0.112 + (i % 2) * 0.014, Math.sin(ang) * 0.022);
    leaf.rotation.z = -Math.cos(ang) * 0.55;
    leaf.rotation.x = Math.sin(ang) * 0.55;
    plantGroup.add(leaf);
  }
  roomGroup.add(plantGroup);

  // 7. Warm Brass Desk Lamp (outer negative-X corner x = -0.45, z = 0.42 so face/chest stay unobstructed)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-0.45, 0.74, 0.43);
  const lampBaseGeo = new THREE.CylinderGeometry(0.07, 0.078, 0.022, 16);
  const lampStemLowerGeo = new THREE.CylinderGeometry(0.01, 0.012, 0.24, 10);
  const lampStemUpperGeo = new THREE.CylinderGeometry(0.009, 0.01, 0.18, 10);
  const lampShadeGeo = new THREE.ConeGeometry(0.092, 0.11, 18, 1, true);
  const lampBulbGeo = new THREE.SphereGeometry(0.028, 12, 10);
  disposables.push(lampBaseGeo, lampStemLowerGeo, lampStemUpperGeo, lampShadeGeo, lampBulbGeo);

  const lBase = new THREE.Mesh(lampBaseGeo, brassMat);
  lBase.position.y = 0.011;
  const lLower = new THREE.Mesh(lampStemLowerGeo, brassMat);
  lLower.position.set(-0.01, 0.13, 0);
  lLower.rotation.z = 0.12;
  const lUpper = new THREE.Mesh(lampStemUpperGeo, brassMat);
  lUpper.position.set(0.035, 0.30, -0.025);
  lUpper.rotation.z = -0.52;
  lUpper.rotation.x = -0.25;

  const shadeHolder = new THREE.Group();
  shadeHolder.position.set(0.11, 0.34, -0.06);
  shadeHolder.rotation.z = 0.48;
  shadeHolder.rotation.x = -0.28;
  const lShade = new THREE.Mesh(lampShadeGeo, lampShadeMat);
  const lBulb = new THREE.Mesh(lampBulbGeo, warmBulbMat);
  lBulb.position.y = -0.025;
  shadeHolder.add(lShade, lBulb);

  const lampPointLight = new THREE.PointLight('#FCD34D', 1.35, 2.4, 1.5);
  lampPointLight.position.set(0.11, 0.3, -0.06);
  lampGroup.add(lBase, lLower, lUpper, shadeHolder, lampPointLight);
  roomGroup.add(lampGroup);

  // 8. Pen Holder Cup + Resting Pen + Ceramic Study Mug on Desk
  const cupGroup = new THREE.Group();
  cupGroup.position.set(-0.27, 0.74, 0.47);
  const cupGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.078, 14);
  const pencilGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.13, 8);
  disposables.push(cupGeo, pencilGeo);
  const cupMesh = new THREE.Mesh(cupGeo, darkWalnutMat);
  cupMesh.position.y = 0.039;
  const extraPencil = new THREE.Mesh(pencilGeo, brassMat);
  extraPencil.position.set(0.008, 0.07, 0.005);
  extraPencil.rotation.z = -0.18;
  cupGroup.add(cupMesh, extraPencil);

  const deskCupPen = new THREE.Mesh(pencilGeo, rugTrimMat);
  deskCupPen.position.set(-0.008, 0.072, -0.005);
  deskCupPen.rotation.z = 0.16;
  cupGroup.add(deskCupPen);
  roomGroup.add(cupGroup);

  // Desk Mug (shown when sitting/focus, swaps into hand_r during drink break)
  const buildMugGroup = (): THREE.Group => {
    const mg = new THREE.Group();
    const bodyGeo = new THREE.CylinderGeometry(0.036, 0.031, 0.082, 16);
    const liqGeo = new THREE.CylinderGeometry(0.031, 0.031, 0.008, 14);
    const handleGeo = new THREE.TorusGeometry(0.022, 0.0055, 8, 14, Math.PI);
    handleGeo.rotateZ(-Math.PI / 2);
    disposables.push(bodyGeo, liqGeo, handleGeo);
    const body = new THREE.Mesh(bodyGeo, mugCeramicMat);
    body.position.y = 0.041;
    const liq = new THREE.Mesh(liqGeo, teaLiquidMat);
    liq.position.y = 0.072;
    const handle = new THREE.Mesh(handleGeo, mugCeramicMat);
    handle.position.set(0.034, 0.042, 0);
    mg.add(body, liq, handle);
    return mg;
  };
  const deskMug = buildMugGroup();
  deskMug.position.set(-0.28, 0.74, 0.31);
  roomGroup.add(deskMug);

  // 9. Handheld Pen (attached to hand_r bone during study_write / study_prepare / study_think)
  const heldPen = new THREE.Group();
  const penBodyGeo = new THREE.CylinderGeometry(0.0045, 0.004, 0.135, 10);
  const penTipGeo = new THREE.ConeGeometry(0.004, 0.022, 8);
  penTipGeo.rotateX(Math.PI);
  disposables.push(penBodyGeo, penTipGeo);
  const penBody = new THREE.Mesh(penBodyGeo, rugTrimMat);
  const penTip = new THREE.Mesh(penTipGeo, brassMat);
  penTip.position.y = -0.078;
  heldPen.add(penBody, penTip);
  heldPen.rotation.set(Math.PI * 0.34, 0, -0.32);
  heldPen.position.set(0.01, -0.015, 0.03);
  heldPen.visible = false;

  // 10. Handheld Ceramic Break Mug (attached to hand_r during study_break_drink)
  const heldMug = buildMugGroup();
  heldMug.position.set(0, -0.04, 0.04);
  heldMug.rotation.set(0.1, -Math.PI * 0.45, 0);
  heldMug.visible = false;

  const setPropMode = (
    mode: 'focus_writing' | 'focus_reading' | 'focus_paused' | 'break' | 'stand'
  ) => {
    if (mode === 'focus_writing') {
      heldPen.visible = true;
      deskCupPen.visible = false;
      heldMug.visible = false;
      deskMug.visible = true;
      lampPointLight.intensity = 1.45;
    } else if (mode === 'focus_reading' || mode === 'focus_paused') {
      heldPen.visible = true;
      deskCupPen.visible = false;
      heldMug.visible = false;
      deskMug.visible = true;
      lampPointLight.intensity = mode === 'focus_paused' ? 0.85 : 1.35;
    } else if (mode === 'break') {
      heldPen.visible = false;
      deskCupPen.visible = true;
      heldMug.visible = true;
      deskMug.visible = false;
      lampPointLight.intensity = 0.9;
    } else {
      heldPen.visible = false;
      deskCupPen.visible = true;
      heldMug.visible = false;
      deskMug.visible = true;
      lampPointLight.intensity = 1.05;
    }
  };

  return {
    roomGroup,
    heldPen,
    heldMug,
    deskMug,
    deskCupPen,
    lampPointLight,
    setPropMode,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
