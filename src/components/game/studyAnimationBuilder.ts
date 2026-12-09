import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type StudyClipName =
  | 'Study_Prepare'
  | 'Study_Write'
  | 'Study_Read'
  | 'Study_Think'
  | 'Study_Break_Stretch'
  | 'Study_Break_Drink';

const TRACKED_BONES = [
  'root',
  'pelvis',
  'spine_01',
  'spine_02',
  'spine_03',
  'neck_01',
  'Head',
  'clavicle_l',
  'upperarm_l',
  'lowerarm_l',
  'hand_l',
  'clavicle_r',
  'upperarm_r',
  'lowerarm_r',
  'hand_r',
  'thigh_l',
  'calf_l',
  'foot_l',
  'ball_l',
  'thigh_r',
  'calf_r',
  'foot_r',
  'ball_r',
] as const;

const FINGER_BONE_PREFIXES = [
  'index_01_',
  'index_02_',
  'middle_01_',
  'middle_02_',
  'ring_01_',
  'ring_02_',
  'pinky_01_',
  'pinky_02_',
  'thumb_01_',
  'thumb_02_',
] as const;

function aimBoneLocalYToWorldDir(
  bone: THREE.Bone,
  targetWorldDir: THREE.Vector3,
  poleHintWorld?: THREE.Vector3
): void {
  bone.updateMatrixWorld(true);
  const parentQuat = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentQuat);
  }
  const curWorldQuat = new THREE.Quaternion();
  bone.getWorldQuaternion(curWorldQuat);

  const curDir = new THREE.Vector3(0, 1, 0).applyQuaternion(curWorldQuat).normalize();
  const desDir = targetWorldDir.clone().normalize();
  const swing = new THREE.Quaternion().setFromUnitVectors(curDir, desDir);
  const nextWorldQuat = swing.multiply(curWorldQuat);

  if (poleHintWorld) {
    const curZ = new THREE.Vector3(0, 0, 1).applyQuaternion(nextWorldQuat);
    const curZProj = curZ.clone().addScaledVector(desDir, -curZ.dot(desDir));
    const hintProj = poleHintWorld.clone().addScaledVector(desDir, -poleHintWorld.dot(desDir));
    if (curZProj.lengthSq() > 1e-6 && hintProj.lengthSq() > 1e-6) {
      curZProj.normalize();
      hintProj.normalize();
      const twist = new THREE.Quaternion().setFromUnitVectors(curZProj, hintProj);
      nextWorldQuat.premultiply(twist);
    }
  }

  bone.quaternion.copy(parentQuat.clone().invert().multiply(nextWorldQuat));
  bone.updateMatrixWorld(true);
}

function solveTwoBoneWorld(
  upper: THREE.Bone | undefined,
  lower: THREE.Bone | undefined,
  targetWorld: THREE.Vector3,
  poleWorldDir: THREE.Vector3,
  twistHintWorld: THREE.Vector3
): void {
  if (!upper || !lower) return;
  upper.updateMatrixWorld(true);
  const rootPos = new THREE.Vector3();
  const midPos = new THREE.Vector3();
  upper.getWorldPosition(rootPos);
  lower.getWorldPosition(midPos);

  const childEnd = lower.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
  const endPos = new THREE.Vector3();
  if (childEnd) {
    childEnd.getWorldPosition(endPos);
  } else {
    endPos.copy(midPos).add(new THREE.Vector3(0, -0.24, 0));
  }

  const l1 = Math.max(0.08, rootPos.distanceTo(midPos));
  const l2 = Math.max(0.08, midPos.distanceTo(endPos));
  const toTarget = targetWorld.clone().sub(rootPos);
  const minReach = Math.abs(l1 - l2) + 0.02;
  const maxReach = l1 + l2 - 0.01;
  const dist = THREE.MathUtils.clamp(toTarget.length(), minReach, maxReach);
  const dir = toTarget.lengthSq() > 1e-6 ? toTarget.normalize() : new THREE.Vector3(0, -1, 0);

  const cosAngle = THREE.MathUtils.clamp(
    (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist),
    -1,
    1
  );
  const angle = Math.acos(cosAngle);

  const poleOrtho = poleWorldDir.clone().addScaledVector(dir, -poleWorldDir.dot(dir));
  if (poleOrtho.lengthSq() < 1e-6) {
    poleOrtho.set(0, 0, 1);
  }
  poleOrtho.normalize();

  const upperDir = dir
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(poleOrtho, Math.sin(angle))
    .normalize();

  aimBoneLocalYToWorldDir(upper, upperDir, twistHintWorld);
  upper.updateMatrixWorld(true);
  lower.getWorldPosition(midPos);
  const lowerDir = targetWorld.clone().sub(midPos);
  if (lowerDir.lengthSq() > 1e-6) {
    aimBoneLocalYToWorldDir(lower, lowerDir.normalize(), twistHintWorld);
  }
}

interface PoseSnapshot {
  positions: Record<string, THREE.Vector3>;
  quaternions: Record<string, THREE.Quaternion>;
}

function captureSnapshot(
  bones: Record<string, THREE.Bone>,
  boneNames: string[]
): PoseSnapshot {
  const positions: Record<string, THREE.Vector3> = {};
  const quaternions: Record<string, THREE.Quaternion> = {};
  for (const name of boneNames) {
    const b = bones[name];
    if (!b) continue;
    positions[name] = b.position.clone();
    quaternions[name] = b.quaternion.clone();
  }
  return { positions, quaternions };
}

function restoreSnapshot(bones: Record<string, THREE.Bone>, snap: PoseSnapshot): void {
  for (const name of Object.keys(snap.quaternions)) {
    const b = bones[name];
    if (!b) continue;
    if (snap.positions[name]) b.position.copy(snap.positions[name]);
    b.quaternion.copy(snap.quaternions[name]);
  }
}

function curlHandFingers(
  bones: Record<string, THREE.Bone>,
  side: 'l' | 'r',
  curlRad: number
): void {
  for (const prefix of FINGER_BONE_PREFIXES) {
    const b = bones[`${prefix}${side}`];
    if (!b) continue;
    const isThumb = prefix.startsWith('thumb_');
    const qDelta = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(isThumb ? curlRad * 0.45 : curlRad, 0, isThumb ? (side === 'r' ? 0.35 : -0.35) : 0)
    );
    b.quaternion.multiply(qDelta);
  }
}

function buildClipFromSnapshots(
  clipName: StudyClipName,
  boneNames: string[],
  frames: Array<{ time: number; snap: PoseSnapshot }>
): THREE.AnimationClip {
  const times = frames.map((f) => f.time);
  const duration = times[times.length - 1] || 2;
  const tracks: THREE.KeyframeTrack[] = [];

  for (const boneName of boneNames) {
    if (!frames[0].snap.quaternions[boneName]) continue;

    if (boneName === 'pelvis' || boneName === 'root') {
      const posValues: number[] = [];
      for (const f of frames) {
        const p = f.snap.positions[boneName] || new THREE.Vector3();
        posValues.push(p.x, p.y, p.z);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${boneName}.position`, times, posValues));
    }

    const quatValues: number[] = [];
    for (const f of frames) {
      const q = f.snap.quaternions[boneName];
      quatValues.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, quatValues));
  }

  return new THREE.AnimationClip(clipName, duration, tracks);
}

/**
 * Generates real skeletal AnimationClips on the cloned hero's actual 65-bone rig
 * so standing GLB clips (Idle_Loop, Dance_Loop, Yes) and seated desk-study / break poses
 * blend cleanly through THREE.AnimationMixer.
 */
export function buildStudyAnimationClips(sourceModelRoot: THREE.Object3D): THREE.AnimationClip[] {
  const probeRoot = SkeletonUtils.clone(sourceModelRoot);
  probeRoot.updateMatrixWorld(true);

  const bones: Record<string, THREE.Bone> = {};
  probeRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      bones[obj.name] = obj as THREE.Bone;
    }
  });

  const fingerBones: string[] = [];
  for (const side of ['l', 'r'] as const) {
    for (const prefix of FINGER_BONE_PREFIXES) {
      const n = `${prefix}${side}`;
      if (bones[n]) fingerBones.push(n);
    }
  }
  const allBoneNames = [...TRACKED_BONES, ...fingerBones].filter((n) => Boolean(bones[n]));
  const restSnap = captureSnapshot(bones, allBoneNames);

  const poseSeatedStudy = (opts: {
    pelvisY?: number;
    pelvisZ?: number;
    spineLean?: number;
    spineYaw?: number;
    breathPitch?: number;
    headPitch?: number;
    headYaw?: number;
    headTilt?: number;
    handRTarget: [number, number, number];
    handLTarget: [number, number, number];
    handRCurl?: number;
    handLCurl?: number;
  }): PoseSnapshot => {
    restoreSnapshot(bones, restSnap);
    probeRoot.updateMatrixWorld(true);

    const rootBone = bones.root;
    const pelvis = bones.pelvis;
    if (rootBone && pelvis) {
      // root local Z = world +Y, local Y = world -Z
      pelvis.position.set(0, -(opts.pelvisZ ?? -0.045), opts.pelvisY ?? 0.495);
      const rootWQ = new THREE.Quaternion();
      rootBone.getWorldQuaternion(rootWQ);
      const pelvisWorldRot = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.06, opts.spineYaw ? opts.spineYaw * 0.25 : 0, 0)
      );
      pelvis.quaternion.copy(rootWQ.clone().invert().multiply(pelvisWorldRot));
    }
    probeRoot.updateMatrixWorld(true);

    const lean = opts.spineLean ?? 0.2;
    const yaw = opts.spineYaw ?? 0;
    const breath = opts.breathPitch ?? 0;

    if (bones.spine_01) {
      aimBoneLocalYToWorldDir(
        bones.spine_01,
        new THREE.Vector3(yaw * 0.2, 0.98, lean * 0.72),
        new THREE.Vector3(0, 0, 1)
      );
    }
    if (bones.spine_02) {
      aimBoneLocalYToWorldDir(
        bones.spine_02,
        new THREE.Vector3(yaw * 0.35, 0.97 + breath * 0.04, lean - breath * 0.03),
        new THREE.Vector3(0, 0, 1)
      );
    }
    if (bones.spine_03) {
      aimBoneLocalYToWorldDir(
        bones.spine_03,
        new THREE.Vector3(yaw * 0.5, 0.96 + breath * 0.05, lean * 1.12 - breath * 0.04),
        new THREE.Vector3(0, 0, 1)
      );
    }
    if (bones.neck_01) {
      aimBoneLocalYToWorldDir(
        bones.neck_01,
        new THREE.Vector3(
          (opts.headYaw ?? 0) * 0.4,
          0.95,
          0.26 + (opts.headPitch ?? 0) * 0.5
        ),
        new THREE.Vector3(0, 0, 1)
      );
    }
    if (bones.Head) {
      aimBoneLocalYToWorldDir(
        bones.Head,
        new THREE.Vector3(
          opts.headYaw ?? 0,
          0.92 - (opts.headPitch ?? 0) * 0.12,
          0.34 + (opts.headPitch ?? 0)
        ),
        new THREE.Vector3(opts.headTilt ?? 0, 0, 1)
      );
    }

    // Seated legs with feet resting flat on floor y=0.08
    solveTwoBoneWorld(
      bones.thigh_l,
      bones.calf_l,
      new THREE.Vector3(0.115, 0.082, 0.345),
      new THREE.Vector3(0.06, 0.72, 0.69),
      new THREE.Vector3(0, 0, -1)
    );
    solveTwoBoneWorld(
      bones.thigh_r,
      bones.calf_r,
      new THREE.Vector3(-0.115, 0.082, 0.345),
      new THREE.Vector3(-0.06, 0.72, 0.69),
      new THREE.Vector3(0, 0, -1)
    );
    if (bones.foot_l) {
      aimBoneLocalYToWorldDir(
        bones.foot_l,
        new THREE.Vector3(0.03, -0.34, 0.94),
        new THREE.Vector3(0, -0.94, -0.34)
      );
    }
    if (bones.foot_r) {
      aimBoneLocalYToWorldDir(
        bones.foot_r,
        new THREE.Vector3(-0.03, -0.34, 0.94),
        new THREE.Vector3(0, -0.94, -0.34)
      );
    }

    // Arms over study desk
    solveTwoBoneWorld(
      bones.upperarm_r,
      bones.lowerarm_r,
      new THREE.Vector3(...opts.handRTarget),
      new THREE.Vector3(-0.48, -0.82, -0.32),
      new THREE.Vector3(0, 0.65, 0.76)
    );
    solveTwoBoneWorld(
      bones.upperarm_l,
      bones.lowerarm_l,
      new THREE.Vector3(...opts.handLTarget),
      new THREE.Vector3(0.48, -0.82, -0.32),
      new THREE.Vector3(0, 0.65, 0.76)
    );

    if (bones.hand_r) {
      aimBoneLocalYToWorldDir(
        bones.hand_r,
        new THREE.Vector3(0.28, -0.26, 0.92),
        new THREE.Vector3(-0.1, 0.95, 0.25)
      );
    }
    if (bones.hand_l) {
      aimBoneLocalYToWorldDir(
        bones.hand_l,
        new THREE.Vector3(-0.22, -0.22, 0.95),
        new THREE.Vector3(0.1, 0.95, 0.22)
      );
    }

    curlHandFingers(bones, 'r', opts.handRCurl ?? 0.68);
    curlHandFingers(bones, 'l', opts.handLCurl ?? 0.35);

    probeRoot.updateMatrixWorld(true);
    return captureSnapshot(bones, allBoneNames);
  };

  const poseStandingBreak = (opts: {
    pelvisYaw?: number;
    spineLean?: number;
    headPitch?: number;
    headYaw?: number;
    handRTarget: [number, number, number];
    handLTarget: [number, number, number];
    elbowRPole?: [number, number, number];
    elbowLPole?: [number, number, number];
    handRCurl?: number;
    handLCurl?: number;
  }): PoseSnapshot => {
    restoreSnapshot(bones, restSnap);
    probeRoot.updateMatrixWorld(true);

    const rootBone = bones.root;
    const pelvis = bones.pelvis;
    if (rootBone && pelvis) {
      pelvis.position.set(0, 0.14, restSnap.positions.pelvis?.z ?? 0.94);
      const rootWQ = new THREE.Quaternion();
      rootBone.getWorldQuaternion(rootWQ);
      const pelvisWorldRot = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, opts.pelvisYaw ?? 0, 0)
      );
      pelvis.quaternion.copy(rootWQ.clone().invert().multiply(pelvisWorldRot));
    }
    probeRoot.updateMatrixWorld(true);

    const lean = opts.spineLean ?? 0;
    if (bones.spine_01) {
      aimBoneLocalYToWorldDir(bones.spine_01, new THREE.Vector3(0, 1, lean * 0.5), new THREE.Vector3(0, 0, 1));
    }
    if (bones.spine_02) {
      aimBoneLocalYToWorldDir(bones.spine_02, new THREE.Vector3(0, 1, lean * 0.7), new THREE.Vector3(0, 0, 1));
    }
    if (bones.spine_03) {
      aimBoneLocalYToWorldDir(bones.spine_03, new THREE.Vector3(0, 1, lean), new THREE.Vector3(0, 0, 1));
    }
    if (bones.neck_01) {
      aimBoneLocalYToWorldDir(
        bones.neck_01,
        new THREE.Vector3((opts.headYaw ?? 0) * 0.4, 0.98, 0.08 + (opts.headPitch ?? 0) * 0.4),
        new THREE.Vector3(0, 0, 1)
      );
    }
    if (bones.Head) {
      aimBoneLocalYToWorldDir(
        bones.Head,
        new THREE.Vector3(opts.headYaw ?? 0, 0.98, 0.06 + (opts.headPitch ?? 0)),
        new THREE.Vector3(0, 0, 1)
      );
    }

    solveTwoBoneWorld(
      bones.upperarm_r,
      bones.lowerarm_r,
      new THREE.Vector3(...opts.handRTarget),
      new THREE.Vector3(...(opts.elbowRPole ?? [-0.6, -0.7, -0.3])),
      new THREE.Vector3(0, 0.7, 0.7)
    );
    solveTwoBoneWorld(
      bones.upperarm_l,
      bones.lowerarm_l,
      new THREE.Vector3(...opts.handLTarget),
      new THREE.Vector3(...(opts.elbowLPole ?? [0.6, -0.7, -0.3])),
      new THREE.Vector3(0, 0.7, 0.7)
    );

    curlHandFingers(bones, 'r', opts.handRCurl ?? 0.55);
    curlHandFingers(bones, 'l', opts.handLCurl ?? 0.25);

    probeRoot.updateMatrixWorld(true);
    return captureSnapshot(bones, allBoneNames);
  };

  // 1. Study_Prepare: gentle seated settling & breathing while preparing notebook
  const prepA = poseSeatedStudy({
    spineLean: 0.14,
    headPitch: 0.08,
    headYaw: 0.04,
    handRTarget: [-0.14, 0.78, 0.3],
    handLTarget: [0.16, 0.78, 0.3],
    breathPitch: 0,
    handRCurl: 0.35,
  });
  const prepB = poseSeatedStudy({
    spineLean: 0.17,
    headPitch: 0.14,
    headYaw: -0.04,
    handRTarget: [-0.07, 0.77, 0.33],
    handLTarget: [0.14, 0.77, 0.31],
    breathPitch: 0.85,
    handRCurl: 0.52,
  });
  const prepClip = buildClipFromSnapshots('Study_Prepare', allBoneNames, [
    { time: 0, snap: prepA },
    { time: 1.6, snap: prepB },
    { time: 3.2, snap: prepA },
  ]);

  // 2. Study_Write: continuous realistic pen-writing strokes across open notebook
  const write1 = poseSeatedStudy({
    spineLean: 0.21,
    headPitch: 0.22,
    headYaw: -0.04,
    handRTarget: [-0.06, 0.768, 0.33],
    handLTarget: [0.15, 0.772, 0.31],
    breathPitch: 0.1,
    handRCurl: 0.78,
  });
  const write2 = poseSeatedStudy({
    spineLean: 0.22,
    headPitch: 0.24,
    headYaw: -0.01,
    handRTarget: [-0.015, 0.766, 0.345],
    handLTarget: [0.152, 0.77, 0.312],
    breathPitch: 0.55,
    handRCurl: 0.78,
  });
  const write3 = poseSeatedStudy({
    spineLean: 0.2,
    headPitch: 0.21,
    headYaw: 0.02,
    handRTarget: [-0.045, 0.77, 0.355],
    handLTarget: [0.148, 0.773, 0.315],
    breathPitch: 0.9,
    handRCurl: 0.78,
  });
  const write4 = poseSeatedStudy({
    spineLean: 0.22,
    headPitch: 0.23,
    headYaw: -0.03,
    handRTarget: [-0.005, 0.766, 0.335],
    handLTarget: [0.15, 0.771, 0.31],
    breathPitch: 0.4,
    handRCurl: 0.78,
  });
  const writeClip = buildClipFromSnapshots('Study_Write', allBoneNames, [
    { time: 0, snap: write1 },
    { time: 0.85, snap: write2 },
    { time: 1.7, snap: write3 },
    { time: 2.55, snap: write4 },
    { time: 3.4, snap: write1 },
  ]);

  // 3. Study_Read: reading left->right + periodic calm page turn with left hand
  const readL = poseSeatedStudy({
    spineLean: 0.17,
    headPitch: 0.18,
    headYaw: 0.1,
    handRTarget: [-0.12, 0.772, 0.31],
    handLTarget: [0.15, 0.772, 0.31],
    breathPitch: 0.2,
    handRCurl: 0.45,
  });
  const readR = poseSeatedStudy({
    spineLean: 0.17,
    headPitch: 0.18,
    headYaw: -0.08,
    handRTarget: [-0.11, 0.772, 0.315],
    handLTarget: [0.13, 0.782, 0.33],
    breathPitch: 0.7,
    handRCurl: 0.45,
  });
  const pageTurnLift = poseSeatedStudy({
    spineLean: 0.18,
    headPitch: 0.16,
    headYaw: 0.02,
    handRTarget: [-0.11, 0.772, 0.31],
    handLTarget: [0.02, 0.845, 0.35],
    breathPitch: 0.45,
    handLCurl: 0.5,
  });
  const pageTurnSet = poseSeatedStudy({
    spineLean: 0.17,
    headPitch: 0.19,
    headYaw: 0.08,
    handRTarget: [-0.11, 0.772, 0.31],
    handLTarget: [-0.04, 0.79, 0.33],
    breathPitch: 0.2,
    handLCurl: 0.4,
  });
  const readClip = buildClipFromSnapshots('Study_Read', allBoneNames, [
    { time: 0, snap: readL },
    { time: 1.3, snap: readR },
    { time: 2.1, snap: pageTurnLift },
    { time: 2.7, snap: pageTurnSet },
    { time: 3.4, snap: readL },
  ]);

  // 4. Study_Think: leans slightly back/sideways, chin ponder pose & thoughtful gaze
  const thinkIn = poseSeatedStudy({
    spineLean: 0.12,
    headPitch: -0.02,
    headYaw: 0.14,
    headTilt: 0.1,
    handRTarget: [-0.05, 1.03, 0.19],
    handLTarget: [0.15, 0.775, 0.3],
    breathPitch: 0.25,
    handRCurl: 0.7,
  });
  const thinkHold = poseSeatedStudy({
    spineLean: 0.11,
    headPitch: -0.05,
    headYaw: 0.18,
    headTilt: 0.14,
    handRTarget: [-0.045, 1.045, 0.185],
    handLTarget: [0.155, 0.775, 0.305],
    breathPitch: 0.85,
    handRCurl: 0.72,
  });
  const thinkClip = buildClipFromSnapshots('Study_Think', allBoneNames, [
    { time: 0, snap: thinkIn },
    { time: 1.6, snap: thinkHold },
    { time: 3.2, snap: thinkIn },
  ]);

  // 5. Study_Break_Stretch: standing gentle stretch & shoulder release
  const stretchBase = poseStandingBreak({
    spineLean: 0.02,
    headPitch: 0.02,
    handRTarget: [-0.24, 1.05, 0.04],
    handLTarget: [0.24, 1.05, 0.04],
  });
  const stretchUp = poseStandingBreak({
    spineLean: -0.06,
    headPitch: -0.14,
    handRTarget: [-0.22, 1.82, 0.08],
    handLTarget: [0.22, 1.82, 0.08],
    elbowRPole: [-0.7, 0.4, 0.4],
    elbowLPole: [0.7, 0.4, 0.4],
    handRCurl: 0.18,
    handLCurl: 0.18,
  });
  const stretchClip = buildClipFromSnapshots('Study_Break_Stretch', allBoneNames, [
    { time: 0, snap: stretchBase },
    { time: 1.5, snap: stretchUp },
    { time: 2.3, snap: stretchUp },
    { time: 3.6, snap: stretchBase },
  ]);

  // 6. Study_Break_Drink: standing relaxed water/tea sip with ceramic mug in right hand
  const drinkRest = poseStandingBreak({
    pelvisYaw: 0.12,
    headPitch: 0.04,
    handRTarget: [-0.2, 1.08, 0.24],
    handLTarget: [0.24, 0.96, 0.02],
    elbowRPole: [-0.5, -0.75, -0.25],
    handRCurl: 0.85,
  });
  const drinkSip = poseStandingBreak({
    pelvisYaw: 0.1,
    headPitch: -0.08,
    headYaw: -0.06,
    handRTarget: [-0.04, 1.47, 0.21],
    handLTarget: [0.23, 0.97, 0.03],
    elbowRPole: [-0.62, -0.45, 0.12],
    handRCurl: 0.85,
  });
  const drinkClip = buildClipFromSnapshots('Study_Break_Drink', allBoneNames, [
    { time: 0, snap: drinkRest },
    { time: 1.1, snap: drinkSip },
    { time: 2.1, snap: drinkSip },
    { time: 3.2, snap: drinkRest },
  ]);

  return [prepClip, writeClip, readClip, thinkClip, stretchClip, drinkClip];
}
