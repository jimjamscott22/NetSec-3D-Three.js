import * as THREE from 'three';
import type { LabWalkState, WalkStepOutput } from './labWalkController';

export interface TechnicianRig {
  /** Articulated full-body avatar displayed in Third Person view. */
  thirdPersonGroup: THREE.Group;
  /** Subtle peripheral forearms & hands attached to the camera in First Person view. */
  firstPersonGroup: THREE.Group;
  /** Updates limb articulation, head-only twist, side-to-side sway, and arm outstretching. */
  update: (state: LabWalkState, step: WalkStepOutput, style: 'orbit' | 'firstPerson' | 'thirdPerson', delta: number) => void;
  /** Disposes all procedural geometries and materials owned by the rigs. */
  dispose: () => void;
}

/**
 * Builds both the composite Third-Person technician avatar (with independent head/neck twist,
 * striding legs, and outstretching arms) and the First-Person peripheral arm viewmodel
 * (with animated arm outstretching and an in-hand RJ45 patch plug when cabling).
 */
export function createTechnicianRig(): TechnicianRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Calibrated PBR material palette matching the dark SOC/data-center technician aesthetic
  const jacketMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x182234, roughness: 0.78, metalness: 0.12 }));
  const vestMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.84, metalness: 0.16 }));
  const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, metalness: 0.06 }));
  const bootMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b111b, roughness: 0.65, metalness: 0.2 }));
  const gloveMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x243144, roughness: 0.82, metalness: 0.14 }));
  const palmMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92, metalness: 0.05 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd8a882, roughness: 0.84, metalness: 0.02 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92, metalness: 0.04 }));
  const metalTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.82 }));
  const cyanAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.7,
      roughness: 0.32,
      metalness: 0.4,
    }),
  );
  const badgeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.05 }));
  const plugBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.82,
      roughness: 0.2,
      metalness: 0.15,
    }),
  );
  const cableBootMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42, metalness: 0.12 }));

  // =========================================================================
  // 1. THIRD-PERSON ARTICULATED TECHNICIAN AVATAR (grounded at y = 0)
  // =========================================================================
  const thirdPersonGroup = new THREE.Group();
  thirdPersonGroup.name = 'Third-person technician avatar';
  thirdPersonGroup.visible = false;

  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.position.set(0, 0.86, 0);
  thirdPersonGroup.add(upperBodyPivot);

  // Pelvis & utility belt
  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.14, 0.22)), pantsMat);
  pelvis.position.set(0, 0.02, 0);
  pelvis.castShadow = true;
  upperBodyPivot.add(pelvis);

  const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.055, 0.24)), bootMat);
  belt.position.set(0, 0.08, 0);
  upperBodyPivot.add(belt);

  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.048, 0.03)), metalTrimMat);
  buckle.position.set(0, 0.08, -0.122);
  upperBodyPivot.add(buckle);

  // Torso jacket & tech vest
  const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.5, 0.24)), jacketMat);
  torso.position.set(0, 0.35, 0);
  torso.castShadow = true;
  upperBodyPivot.add(torso);

  const vest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.44, 0.255)), vestMat);
  vest.position.set(0, 0.34, 0);
  vest.castShadow = true;
  upperBodyPivot.add(vest);

  const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.11, 0.07, 14)), jacketMat);
  collar.position.set(0, 0.62, 0);
  upperBodyPivot.add(collar);

  // Tech backpack & subtle cyan shift badge strip
  const backpack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.42, 0.14)), vestMat);
  backpack.position.set(0, 0.36, 0.18);
  backpack.castShadow = true;
  upperBodyPivot.add(backpack);

  const packStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.028, 0.014)), cyanAccentMat);
  packStrip.position.set(0, 0.46, 0.255);
  upperBodyPivot.add(packStrip);

  const idCard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.085, 0.012)), badgeMat);
  idCard.position.set(-0.11, 0.38, -0.132);
  upperBodyPivot.add(idCard);

  // Independent Neck + Head Pivot (rotates freely for head-only twists!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0);
  upperBodyPivot.add(headPivot);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.056, 0.064, 0.085, 12)), skinMat);
  neck.position.set(0, 0.04, 0);
  headPivot.add(neck);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 18, 14)), skinMat);
  head.scale.set(0.92, 1.06, 0.98);
  head.position.set(0, 0.18, 0);
  head.castShadow = true;
  headPivot.add(head);

  const hairCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)), hairMat);
  hairCap.scale.set(0.94, 1.05, 1.02);
  hairCap.position.set(0, 0.192, 0.012);
  headPivot.add(hairCap);

  // NOC Comms Headset on head (clearly indicates head orientation when twisting!)
  const headsetArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.128, 0.014, 8, 18, Math.PI)), bootMat);
  headsetArch.position.set(0, 0.19, 0);
  headPivot.add(headsetArch);

  const earCupGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.026, 12));
  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(earCupGeo, vestMat);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.124, 0.175, 0);
    headPivot.add(cup);
    const cupTrim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 10)), cyanAccentMat);
    cupTrim.rotation.z = Math.PI / 2;
    cupTrim.position.set(side * 0.126, 0.175, 0);
    headPivot.add(cupTrim);
  }

  // Forward-facing visor/glasses & mic boom so head twist direction is crisp
  const glasses = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.032, 0.025)), bootMat);
  glasses.position.set(0, 0.195, -0.112);
  headPivot.add(glasses);

  // Articulated Third-Person Arms (Left & Right)
  const buildThirdPersonArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27, 0.54, 0);
    upperBodyPivot.add(shoulder);

    const upperArm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.056, 0.2, 5, 10)), jacketMat);
    upperArm.position.set(0, -0.13, 0);
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.046, 0.19, 5, 10)), jacketMat);
    forearm.position.set(0, -0.12, 0);
    forearm.castShadow = true;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.046, 0.026, 10)), cyanAccentMat);
    cuff.position.set(0, -0.23, 0);
    elbow.add(cuff);

    const hand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.09, 0.046)), gloveMat);
    hand.position.set(0, -0.285, -0.01);
    elbow.add(hand);

    return { shoulder, elbow, hand };
  };

  const tpLeftArm = buildThirdPersonArm(-1);
  const tpRightArm = buildThirdPersonArm(1);

  // Optional in-hand RJ45 plug on Third-Person right hand when holding a cable
  const tpCablePlug = new THREE.Group();
  tpCablePlug.position.set(0, -0.32, -0.04);
  tpCablePlug.visible = false;
  const tpPlugBoot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.055)), cableBootMat);
  const tpPlugTip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.02, 0.032)), plugBodyMat);
  tpPlugTip.position.set(0, 0, -0.042);
  tpCablePlug.add(tpPlugBoot, tpPlugTip);
  tpRightArm.elbow.add(tpCablePlug);

  // Articulated Third-Person Legs (Left & Right)
  const buildThirdPersonLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.84, 0);
    thirdPersonGroup.add(hip);

    const thigh = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.068, 0.28, 5, 10)), pantsMat);
    thigh.position.set(0, -0.19, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.056, 0.28, 5, 10)), pantsMat);
    shin.position.set(0, -0.19, 0);
    shin.castShadow = true;
    knee.add(shin);

    const boot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.09, 0.22)), bootMat);
    boot.position.set(0, -0.395, -0.04);
    boot.castShadow = true;
    knee.add(boot);

    return { hip, knee };
  };

  const tpLeftLeg = buildThirdPersonLeg(-1);
  const tpRightLeg = buildThirdPersonLeg(1);

  // =========================================================================
  // 2. FIRST-PERSON PERIPHERAL OUTSTRETCHING ARMS (attached to camera)
  // =========================================================================
  const firstPersonGroup = new THREE.Group();
  firstPersonGroup.name = 'First-person technician arms';
  firstPersonGroup.visible = false;

  const buildFirstPersonArm = (side: -1 | 1) => {
    const armRoot = new THREE.Group();
    armRoot.position.set(side * 0.34, -0.52, -0.24);
    firstPersonGroup.add(armRoot);

    // Technical sleeve forearm
    const sleeve = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.054, 0.42, 14)), jacketMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, 0, 0.08);
    armRoot.add(sleeve);

    // Wrist cuff with subtle cyan strip
    const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.028, 14)), vestMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, -0.135);
    armRoot.add(cuff);

    const cuffTrim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.009, 14)), cyanAccentMat);
    cuffTrim.rotation.x = Math.PI / 2;
    cuffTrim.position.set(0, 0, -0.146);
    armRoot.add(cuffTrim);

    // Subtle wristwatch on left wrist
    if (side === -1) {
      const watchBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.024, 14)), bootMat);
      watchBand.rotation.x = Math.PI / 2;
      watchBand.position.set(0, 0, -0.16);
      armRoot.add(watchBand);
      const watchFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.012, 0.038)), metalTrimMat);
      watchFace.position.set(0, 0.044, -0.16);
      armRoot.add(watchFace);
    }

    // Gloved hand & articulated fingers
    const handGroup = new THREE.Group();
    handGroup.position.set(0, 0, -0.175);
    armRoot.add(handGroup);

    const palm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.078, 0.034, 0.088)), gloveMat);
    palm.position.set(0, 0, -0.04);
    handGroup.add(palm);

    const gripPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.012, 0.074)), palmMat);
    gripPad.position.set(0, -0.016, -0.04);
    handGroup.add(gripPad);

    const fingerGeo = trackGeo(new THREE.CapsuleGeometry(0.0085, 0.048, 4, 8));
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(fingerGeo, gloveMat);
      finger.rotation.x = Math.PI / 2 + 0.14;
      finger.position.set(-0.027 + i * 0.018, -0.004, -0.108 + Math.abs(i - 1.5) * 0.005);
      handGroup.add(finger);
    }

    const thumb = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0095, 0.038, 4, 8)), gloveMat);
    thumb.position.set(-side * 0.046, -0.006, -0.056);
    thumb.rotation.set(Math.PI / 2 + 0.1, 0, side * 0.55);
    handGroup.add(thumb);

    return { armRoot, handGroup };
  };

  const fpLeft = buildFirstPersonArm(-1);
  const fpRight = buildFirstPersonArm(1);

  // Detailed RJ45 Cat6 connector + short cable whip in FP right hand when patching cables
  const fpCablePlug = new THREE.Group();
  fpCablePlug.position.set(-0.015, 0.008, -0.125);
  fpCablePlug.visible = false;
  const fpPlugStrain = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.009, 0.045, 10)), cableBootMat);
  fpPlugStrain.rotation.x = Math.PI / 2;
  fpPlugStrain.position.set(0, 0, 0.018);
  const fpPlugHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.018, 0.034)), plugBodyMat);
  fpPlugHousing.position.set(0, 0, -0.018);
  const fpPlugPins = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.005, 0.014)), metalTrimMat);
  fpPlugPins.position.set(0, 0.007, -0.028);
  const fpCableTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0.035),
    new THREE.Vector3(0.025, -0.045, 0.11),
    new THREE.Vector3(0.06, -0.14, 0.19),
  ]);
  const fpCableTail = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(fpCableTailCurve, 12, 0.0065, 8, false)), cableBootMat);
  fpCablePlug.add(fpPlugStrain, fpPlugHousing, fpPlugPins, fpCableTail);
  fpRight.handGroup.add(fpCablePlug);

  // Pre-allocated scratch helpers (zero per-frame allocations)
  const _targetLocal = new THREE.Vector3();

  const update = (
    state: LabWalkState,
    step: WalkStepOutput,
    style: 'orbit' | 'firstPerson' | 'thirdPerson',
    delta: number,
  ) => {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    cableBootMat.color.setHex(state.reach.cableColorHex);

    const leftReach = state.reach.leftIntensity;
    const rightReach = state.reach.rightIntensity;
    const isMoving = step.speedRatio > 0.04;
    const stride = step.stridePhase;
    const strideAmp = Math.min(1, step.speedRatio);

    // --- THIRD-PERSON AVATAR UPDATE ---
    thirdPersonGroup.visible = style === 'thirdPerson';
    if (thirdPersonGroup.visible) {
      thirdPersonGroup.position.set(state.x, 0, state.z);
      thirdPersonGroup.rotation.y = -step.bodyYaw;

      // Subtle side-to-side upper-body weight shift & Q/E peek lean (no vertical bob)
      upperBodyPivot.position.x = step.lateralOffset * 0.45;
      upperBodyPivot.rotation.z = -step.roll * 1.1;

      // Independent head-only twist!
      headPivot.rotation.y = -step.headYawOffset;
      headPivot.rotation.x = THREE.MathUtils.clamp(step.headPitch * 0.85, -0.65, 0.58);

      // Leg stride animation
      const legSwing = isMoving ? Math.sin(stride) * 0.52 * strideAmp : 0;
      const leftKneeBend = isMoving ? Math.max(0, -Math.cos(stride)) * 0.42 * strideAmp : 0;
      const rightKneeBend = isMoving ? Math.max(0, Math.cos(stride)) * 0.42 * strideAmp : 0;
      tpLeftLeg.hip.rotation.x = THREE.MathUtils.damp(tpLeftLeg.hip.rotation.x, legSwing, 14, dt);
      tpRightLeg.hip.rotation.x = THREE.MathUtils.damp(tpRightLeg.hip.rotation.x, -legSwing, 14, dt);
      tpLeftLeg.knee.rotation.x = THREE.MathUtils.damp(tpLeftLeg.knee.rotation.x, -leftKneeBend, 14, dt);
      tpRightLeg.knee.rotation.x = THREE.MathUtils.damp(tpRightLeg.knee.rotation.x, -rightKneeBend, 14, dt);

      // Arm swing blended with smooth arm outstretching!
      const walkSwingL = isMoving ? -Math.sin(stride) * 0.34 * strideAmp : 0;
      const walkSwingR = isMoving ? Math.sin(stride) * 0.34 * strideAmp : 0;

      const reachPitch = THREE.MathUtils.clamp(1.22 + step.headPitch * 0.75, 0.55, 1.85);
      const reachYaw = THREE.MathUtils.clamp(-step.headYawOffset * 0.75, -0.65, 0.65);

      tpLeftArm.shoulder.rotation.x = THREE.MathUtils.lerp(walkSwingL, reachPitch, leftReach);
      tpLeftArm.shoulder.rotation.z = THREE.MathUtils.lerp(0.06, -0.14, leftReach);
      tpLeftArm.shoulder.rotation.y = THREE.MathUtils.lerp(0, reachYaw, leftReach);
      tpLeftArm.elbow.rotation.x = THREE.MathUtils.lerp(0.14 + Math.max(0, walkSwingL) * 0.25, 0.16, leftReach);

      tpRightArm.shoulder.rotation.x = THREE.MathUtils.lerp(walkSwingR, reachPitch, rightReach);
      tpRightArm.shoulder.rotation.z = THREE.MathUtils.lerp(-0.06, 0.14, rightReach);
      tpRightArm.shoulder.rotation.y = THREE.MathUtils.lerp(0, reachYaw, rightReach);
      tpRightArm.elbow.rotation.x = THREE.MathUtils.lerp(0.14 + Math.max(0, walkSwingR) * 0.25, 0.16, rightReach);

      tpCablePlug.visible = state.reach.holdingCable;
    }

    // --- FIRST-PERSON OUTSTRETCHING ARMS UPDATE ---
    // Keep arms tucked neatly out of the way unless reaching or holding a cable (or slightly visible at periphery during twist/sway)
    const showFpArms = style === 'firstPerson' && (leftReach > 0.015 || rightReach > 0.015);
    firstPersonGroup.visible = showFpArms;
    if (showFpArms) {
      // Shift arms inversely to headYawOffset so twisting ONLY your head gives physical body-vs-head depth!
      const headCounterX = -Math.sin(step.headYawOffset) * 0.12;
      const swayX = -step.lateralOffset * 0.16;

      // Subtle directional bias if a worldTarget was clicked
      let aimBiasX = 0;
      let aimBiasY = 0;
      if (state.reach.worldTarget) {
        const dx = state.reach.worldTarget.x - step.eyeX;
        const dy = state.reach.worldTarget.y - step.eyeY;
        const dz = state.reach.worldTarget.z - step.eyeZ;
        const dist = Math.max(0.35, Math.hypot(dx, dy, dz));
        const rightX = Math.cos(step.gazeYaw);
        const rightZ = Math.sin(step.gazeYaw);
        _targetLocal.set((dx * rightX + dz * rightZ) / dist, dy / dist, 0);
        aimBiasX = THREE.MathUtils.clamp(_targetLocal.x * 0.14, -0.12, 0.12);
        aimBiasY = THREE.MathUtils.clamp(_targetLocal.y * 0.12, -0.09, 0.1);
      }

      // Left arm (reaches forward from lower-left periphery)
      fpLeft.armRoot.visible = leftReach > 0.015;
      if (fpLeft.armRoot.visible) {
        const easeL = 1 - (1 - leftReach) * (1 - leftReach);
        fpLeft.armRoot.position.set(
          THREE.MathUtils.lerp(-0.36, -0.19 + aimBiasX * 0.5, easeL) + headCounterX + swayX,
          THREE.MathUtils.lerp(-0.56, -0.23 + aimBiasY, easeL),
          THREE.MathUtils.lerp(-0.18, -0.54, easeL),
        );
        fpLeft.armRoot.rotation.set(
          THREE.MathUtils.lerp(-0.42, 0.06 + aimBiasY * 0.7, easeL),
          THREE.MathUtils.lerp(0.24, -0.26 - aimBiasX * 0.8, easeL) - step.headYawOffset * 0.28,
          THREE.MathUtils.lerp(0.22, -0.08, easeL),
        );
      }

      // Right arm (reaches forward from lower-right periphery; holds Cat6 plug when cabling)
      fpRight.armRoot.visible = rightReach > 0.015;
      if (fpRight.armRoot.visible) {
        const easeR = 1 - (1 - rightReach) * (1 - rightReach);
        fpRight.armRoot.position.set(
          THREE.MathUtils.lerp(0.36, 0.19 + aimBiasX * 0.5, easeR) + headCounterX + swayX,
          THREE.MathUtils.lerp(-0.56, -0.23 + aimBiasY, easeR),
          THREE.MathUtils.lerp(-0.18, -0.55, easeR),
        );
        fpRight.armRoot.rotation.set(
          THREE.MathUtils.lerp(-0.42, 0.06 + aimBiasY * 0.7, easeR),
          THREE.MathUtils.lerp(-0.24, 0.26 - aimBiasX * 0.8, easeR) - step.headYawOffset * 0.28,
          THREE.MathUtils.lerp(-0.22, 0.08, easeR),
        );
        fpCablePlug.visible = state.reach.holdingCable;
      }
    }
  };

  const dispose = () => {
    thirdPersonGroup.removeFromParent();
    firstPersonGroup.removeFromParent();
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
  };

  return {
    thirdPersonGroup,
    firstPersonGroup,
    update,
    dispose,
  };
}
