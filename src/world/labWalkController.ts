import * as THREE from 'three';
import { RACK_LAYOUT, type RackName } from './rackPresentation';

export type CameraViewStyle = 'orbit' | 'firstPerson' | 'thirdPerson';
export type LabStationPreset = 'overview' | 'rack_a' | 'rack_b' | 'rear' | 'kvm' | 'desk_1' | 'desk_2' | 'soc';

export interface LabCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WalkSnapPose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface ArmReachState {
  side: 'left' | 'right' | 'both';
  intensity: number;
  leftIntensity: number;
  rightIntensity: number;
  holdTimer: number;
  manualHold: boolean;
  holdingCable: boolean;
  cableColorHex: number;
  worldTarget: Vec3Like | null;
}

export interface LabWalkState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  bodyYaw: number;
  headYawOffset: number;
  headPitch: number;
  stridePhase: number;
  speedRatio: number;
  lateralVelocity: number;
  sideSwayOffset: number;
  sidePeekOffset: number;
  sideRoll: number;
  thirdPersonDistance: number;
  reach: ArmReachState;
}

export interface WalkStepInput {
  forward: number;
  right: number;
  sprint: boolean;
  peek: number; // -1 (Q left), 0, +1 (E right)
  headTwistOnly: boolean; // Alt held: lock torso, allow wider head-only twist
  manualReach: boolean; // F held: extend hand forward
  reducedMotion: boolean;
}

export interface WalkStepOutput {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  lookDirX: number;
  lookDirY: number;
  lookDirZ: number;
  roll: number;
  gazeYaw: number;
  bodyYaw: number;
  headYawOffset: number;
  headPitch: number;
  stridePhase: number;
  speedRatio: number;
  lateralOffset: number;
  thirdPersonPosX: number;
  thirdPersonPosY: number;
  thirdPersonPosZ: number;
  thirdPersonLookX: number;
  thirdPersonLookY: number;
  thirdPersonLookZ: number;
}

export const WALK_CONSTANTS = {
  EYE_HEIGHT: 1.62,
  PLAYER_RADIUS: 0.26,
  WALK_SPEED: 2.15,
  SPRINT_SPEED: 3.35,
  ACCEL_LAMBDA: 13,
  DECEL_LAMBDA: 15,
  ROOM_MIN_X: -4.6,
  ROOM_MAX_X: 4.45,
  ROOM_MIN_Z: -2.82,
  ROOM_MAX_Z: 4.4,
  MAX_COMFORT_HEAD_YAW: THREE.MathUtils.degToRad(46),
  MAX_FREE_HEAD_YAW: THREE.MathUtils.degToRad(68),
  MIN_HEAD_PITCH: THREE.MathUtils.degToRad(-46),
  MAX_HEAD_PITCH: THREE.MathUtils.degToRad(42),
  MAX_SIDE_SWAY: 0.022,
  MAX_SIDE_PEEK: 0.24,
  MAX_STRAFE_ROLL: 0.018,
  MAX_PEEK_ROLL: 0.055,
  DEFAULT_THIRD_PERSON_DIST: 2.25,
  MIN_THIRD_PERSON_DIST: 1.35,
  MAX_THIRD_PERSON_DIST: 3.6,
} as const;

export const DEFAULT_WALK_SPAWN: WalkSnapPose = {
  x: -0.45,
  z: 2.65,
  yaw: -0.22,
  pitch: -0.05,
};

/** Floor footprints for solid server room racks, workstations, and props. */
export function getLabColliders(hasSecondWorkstation: boolean): LabCollider[] {
  const colliders: LabCollider[] = [
    // Rack A (-1.8, 0.0), 1.08 x 1.08 cabinet
    { id: 'rack_a', minX: -2.35, maxX: -1.25, minZ: -0.56, maxZ: 0.56 },
    // Rack B (-0.3, -1.4), 1.08 x 1.08 cabinet
    { id: 'rack_b', minX: -0.85, maxX: 0.25, minZ: -1.96, maxZ: -0.84 },
    // Workstation 1 desk (0.5, 0.65), 1.4 x 0.9
    { id: 'desk_1', minX: -0.22, maxX: 1.22, minZ: 0.18, maxZ: 1.12 },
    // Workstation 1 PC tower (-0.44, 0.93)
    { id: 'tower_1', minX: -0.63, maxX: -0.25, minZ: 0.67, maxZ: 1.19 },
    // Desk 1 ergonomic chair (0.62, 1.48)
    { id: 'chair_1', minX: 0.36, maxX: 0.88, minZ: 1.22, maxZ: 1.74 },
    // CRAC cooling cabinet (3.42, -2.96)
    { id: 'crac', minX: 2.78, maxX: 4.06, minZ: -3.18, maxZ: -2.74 },
    // Mobile technician crash cart (-3.72, -0.22)
    { id: 'crash_cart', minX: -4.14, maxX: -3.3, minZ: -0.56, maxZ: 0.12 },
    // 2-step rack access stool (-3.12, 1.52)
    { id: 'step_stool', minX: -3.38, maxX: -2.86, minZ: 1.26, maxZ: 1.78 },
    // Stacked delivery boxes & ESD tote (-3.40, -2.40)
    { id: 'delivery_boxes', minX: -4.08, maxX: -2.72, minZ: -2.76, maxZ: -2.04 },
    // Heavy-duty IT supply shelving rack (4.28, -1.55)
    { id: 'shelving', minX: 4.02, maxX: 4.54, minZ: -2.24, maxZ: -0.86 },
    // Coffee & break credenza (3.68, 0.92)
    { id: 'coffee_credenza', minX: 3.36, maxX: 4.0, minZ: 0.38, maxZ: 1.46 },
    // Potted snake plant (3.08, 1.68) & recycling station (3.84, 1.66)
    { id: 'plant', minX: 2.86, maxX: 3.3, minZ: 1.46, maxZ: 1.9 },
    { id: 'recycling', minX: 3.62, maxX: 4.06, minZ: 1.32, maxZ: 2.0 },
  ];

  if (hasSecondWorkstation) {
    // Workstation 2 desk (2.16, -0.82), 1.4 x 0.9
    colliders.push({ id: 'desk_2', minX: 1.44, maxX: 2.88, minZ: -1.29, maxZ: -0.35 });
    // Workstation 2 PC tower (3.10, -0.54)
    colliders.push({ id: 'tower_2', minX: 2.91, maxX: 3.29, minZ: -0.8, maxZ: -0.28 });
    // Desk 2 ergonomic chair (2.04, -0.02)
    colliders.push({ id: 'chair_2', minX: 1.78, maxX: 2.3, minZ: -0.28, maxZ: 0.24 });
  }

  return colliders;
}

/**
 * Resolves circle-vs-AABB collisions against room walls and lab furniture so the
 * technician slides cleanly along racks and desks instead of clipping through them.
 */
export function resolveLabCollision(
  x: number,
  z: number,
  colliders: LabCollider[],
  radius: number = WALK_CONSTANTS.PLAYER_RADIUS,
): { x: number; z: number; collided: boolean } {
  let px = THREE.MathUtils.clamp(x, WALK_CONSTANTS.ROOM_MIN_X, WALK_CONSTANTS.ROOM_MAX_X);
  let pz = THREE.MathUtils.clamp(z, WALK_CONSTANTS.ROOM_MIN_Z, WALK_CONSTANTS.ROOM_MAX_Z);
  let collided = px !== x || pz !== z;

  const rSq = radius * radius;
  // Two passes handle corner intersections between adjacent obstacles cleanly.
  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) {
      const closestX = THREE.MathUtils.clamp(px, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(pz, box.minZ, box.maxZ);
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < rSq) {
        collided = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          px += (dx / dist) * overlap;
          pz += (dz / dist) * overlap;
        } else {
          // Center fell inside box: push out through the nearest face.
          const penLeft = Math.abs(px - box.minX);
          const penRight = Math.abs(box.maxX - px);
          const penBack = Math.abs(pz - box.minZ);
          const penFront = Math.abs(box.maxZ - pz);
          const minPen = Math.min(penLeft, penRight, penBack, penFront);
          if (minPen === penLeft) px = box.minX - radius;
          else if (minPen === penRight) px = box.maxX + radius;
          else if (minPen === penBack) pz = box.minZ - radius;
          else pz = box.maxZ + radius;
        }
      }
    }

    const clampedX = THREE.MathUtils.clamp(px, WALK_CONSTANTS.ROOM_MIN_X, WALK_CONSTANTS.ROOM_MAX_X);
    const clampedZ = THREE.MathUtils.clamp(pz, WALK_CONSTANTS.ROOM_MIN_Z, WALK_CONSTANTS.ROOM_MAX_Z);
    if (clampedX !== px || clampedZ !== pz) collided = true;
    px = clampedX;
    pz = clampedZ;
  }

  return { x: px, z: pz, collided };
}

/** Pulls the third-person camera inward so it never clips outside walls or inside cabinets. */
export function resolveThirdPersonDistance(
  originX: number,
  originZ: number,
  backDirX: number,
  backDirZ: number,
  desiredDistance: number,
  colliders: LabCollider[],
): number {
  const steps = 12;
  const wallMargin = 0.22;
  let safeDist = 0.45;
  for (let i = 1; i <= steps; i++) {
    const d = (desiredDistance * i) / steps;
    const cx = originX + backDirX * d;
    const cz = originZ + backDirZ * d;
    if (
      cx < WALK_CONSTANTS.ROOM_MIN_X - 0.1 ||
      cx > WALK_CONSTANTS.ROOM_MAX_X + 0.1 ||
      cz < WALK_CONSTANTS.ROOM_MIN_Z - 0.1 ||
      cz > WALK_CONSTANTS.ROOM_MAX_Z + 0.2
    ) {
      return Math.max(0.55, safeDist);
    }
    let blocked = false;
    for (const box of colliders) {
      if (
        (box.id === 'rack_a' || box.id === 'rack_b' || box.id === 'crac' || box.id === 'shelving') &&
        cx >= box.minX - wallMargin &&
        cx <= box.maxX + wallMargin &&
        cz >= box.minZ - wallMargin &&
        cz <= box.maxZ + wallMargin
      ) {
        blocked = true;
        break;
      }
    }
    if (blocked) return Math.max(0.55, safeDist);
    safeDist = d;
  }
  return desiredDistance;
}

/** Computes yaw & pitch from an eye point looking toward a 3D target point. */
export function yawPitchToward(fromX: number, fromY: number, fromZ: number, targetX: number, targetY: number, targetZ: number) {
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  const dz = targetZ - fromZ;
  const horiz = Math.max(1e-5, Math.hypot(dx, dz));
  // Matches forward = (sin(yaw), 0, -cos(yaw))
  const yaw = Math.atan2(dx, -dz);
  const pitch = THREE.MathUtils.clamp(
    Math.atan2(dy, horiz),
    WALK_CONSTANTS.MIN_HEAD_PITCH,
    WALK_CONSTANTS.MAX_HEAD_PITCH,
  );
  return { yaw, pitch };
}

/** Verified collision-free standing anchor right in front of each lab station. */
export function getWalkStationSnap(
  preset: LabStationPreset,
  options: { selectedRack: RackName; hasSecondWorkstation: boolean; unitRack?: RackName; unitY?: number },
): WalkSnapPose {
  const eyeY = WALK_CONSTANTS.EYE_HEIGHT;

  if (options.unitRack && typeof options.unitY === 'number') {
    const rack = RACK_LAYOUT[options.unitRack];
    const x = options.unitRack === 'Rack B' ? rack.x - 0.04 : rack.x;
    const z = options.unitRack === 'Rack B' ? rack.z + 1.22 : rack.z + 1.38;
    const { yaw, pitch } = yawPitchToward(x, eyeY, z, rack.x, options.unitY, rack.z + 0.45);
    return { x, z, yaw, pitch };
  }

  switch (preset) {
    case 'rack_a': {
      const rack = RACK_LAYOUT['Rack A'];
      const x = rack.x + 0.04;
      const z = rack.z + 1.98;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, rack.x, 1.52, rack.z + 0.42);
      return { x, z, yaw, pitch };
    }
    case 'rack_b': {
      const rack = RACK_LAYOUT['Rack B'];
      const x = rack.x - 0.38;
      const z = rack.z + 1.64;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, rack.x, 1.52, rack.z + 0.42);
      return { x, z, yaw, pitch };
    }
    case 'rear': {
      const rack = RACK_LAYOUT[options.selectedRack];
      const x = rack.x - 0.08;
      const z = options.selectedRack === 'Rack B' ? -2.54 : -1.52;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, rack.x, 1.48, rack.z - 0.42);
      return { x, z, yaw, pitch };
    }
    case 'kvm': {
      const rack = RACK_LAYOUT['Rack A'];
      const x = rack.x + 0.18;
      const z = rack.z + 1.45;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, rack.x, 2.48, rack.z + 0.5);
      return { x, z, yaw, pitch };
    }
    case 'desk_1': {
      const x = -0.18;
      const z = 2.02;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, 0.25, 1.02, 0.72);
      return { x, z, yaw, pitch };
    }
    case 'desk_2': {
      if (!options.hasSecondWorkstation) return { ...DEFAULT_WALK_SPAWN };
      const x = 2.1;
      const z = 0.74;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, 2.24, 1.02, -0.74);
      return { x, z, yaw, pitch };
    }
    case 'soc': {
      const x = 0.72;
      const z = -0.58;
      const { yaw, pitch } = yawPitchToward(x, eyeY, z, 0, 2.15, -3.05);
      return { x, z, yaw, pitch };
    }
    case 'overview':
    default:
      return { ...DEFAULT_WALK_SPAWN };
  }
}

export function createLabWalkState(initial: WalkSnapPose = DEFAULT_WALK_SPAWN): LabWalkState {
  return {
    x: initial.x,
    z: initial.z,
    vx: 0,
    vz: 0,
    bodyYaw: initial.yaw,
    headYawOffset: 0,
    headPitch: initial.pitch,
    stridePhase: 0,
    speedRatio: 0,
    lateralVelocity: 0,
    sideSwayOffset: 0,
    sidePeekOffset: 0,
    sideRoll: 0,
    thirdPersonDistance: WALK_CONSTANTS.DEFAULT_THIRD_PERSON_DIST,
    reach: {
      side: 'right',
      intensity: 0,
      leftIntensity: 0,
      rightIntensity: 0,
      holdTimer: 0,
      manualHold: false,
      holdingCable: false,
      cableColorHex: 0x2563eb,
      worldTarget: null,
    },
  };
}

/** Instantly snaps the walking technician to a target floor anchor and gaze angle. */
export function snapWalkState(state: LabWalkState, snap: WalkSnapPose): void {
  state.x = snap.x;
  state.z = snap.z;
  state.vx = 0;
  state.vz = 0;
  state.bodyYaw = snap.yaw;
  state.headYawOffset = 0;
  state.headPitch = THREE.MathUtils.clamp(
    snap.pitch,
    WALK_CONSTANTS.MIN_HEAD_PITCH,
    WALK_CONSTANTS.MAX_HEAD_PITCH,
  );
  state.speedRatio = 0;
  state.lateralVelocity = 0;
  state.sideSwayOffset = 0;
  state.sidePeekOffset = 0;
  state.sideRoll = 0;
}

/**
 * Applies horizontal and vertical look deltas with realistic head-only neck twist decoupling.
 * Turning first rotates the head/neck independently up to the comfort arc; beyond that arc
 * (unless headTwistOnly is held) the torso smoothly carries the overflow so 360-degree turning feels seamless.
 */
export function applyLookDelta(
  state: LabWalkState,
  deltaYaw: number,
  deltaPitch: number,
  headTwistOnly: boolean,
): void {
  state.headPitch = THREE.MathUtils.clamp(
    state.headPitch + deltaPitch,
    WALK_CONSTANTS.MIN_HEAD_PITCH,
    WALK_CONSTANTS.MAX_HEAD_PITCH,
  );

  if (headTwistOnly) {
    state.headYawOffset = THREE.MathUtils.clamp(
      state.headYawOffset + deltaYaw,
      -WALK_CONSTANTS.MAX_FREE_HEAD_YAW,
      WALK_CONSTANTS.MAX_FREE_HEAD_YAW,
    );
    return;
  }

  const nextHeadYaw = state.headYawOffset + deltaYaw;
  const limit = WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW;
  if (nextHeadYaw > limit) {
    const overflow = nextHeadYaw - limit;
    state.bodyYaw += overflow;
    state.headYawOffset = limit;
  } else if (nextHeadYaw < -limit) {
    const overflow = nextHeadYaw + limit;
    state.bodyYaw += overflow;
    state.headYawOffset = -limit;
  } else {
    state.headYawOffset = nextHeadYaw;
  }
}

/** Triggers a smooth arm outstretching gesture toward a world point or forward reach. */
export function triggerArmReach(
  state: LabWalkState,
  options?: {
    side?: 'left' | 'right' | 'both';
    worldTarget?: Vec3Like | null;
    duration?: number;
  },
): void {
  const duration = options?.duration ?? 0.65;
  const target = options?.worldTarget ?? null;

  let side = options?.side;
  if (!side) {
    if (target) {
      const gazeYaw = state.bodyYaw + state.headYawOffset;
      const rightX = Math.cos(gazeYaw);
      const rightZ = Math.sin(gazeYaw);
      const dotRight = (target.x - state.x) * rightX + (target.z - state.z) * rightZ;
      side = dotRight < -0.18 ? 'left' : 'right';
    } else {
      side = 'right';
    }
  }

  state.reach.side = side;
  state.reach.worldTarget = target ? { x: target.x, y: target.y, z: target.z } : null;
  state.reach.holdTimer = Math.max(state.reach.holdTimer, duration);
}

/**
 * Advances human-scale walking kinematics, collision sliding, side-to-side sway (zero Y bob),
 * decoupled head-only twist & torso follow, and arm outstretching envelopes.
 */
export function stepLabWalk(
  state: LabWalkState,
  input: WalkStepInput,
  delta: number,
  colliders: LabCollider[],
): WalkStepOutput {
  const dt = Math.min(Math.max(delta, 0), 0.05);

  const hasMoveInput = input.forward !== 0 || input.right !== 0;

  // When not holding Alt (pure head-only twist):
  // - If walking, torso smoothly turns to align with gaze while preserving the exact world gaze direction.
  // - If releasing Alt from beyond comfort angle, neck gently returns into comfort range.
  if (!input.headTwistOnly) {
    if (hasMoveInput && Math.abs(state.headYawOffset) > 1e-4) {
      const nextHead = THREE.MathUtils.damp(state.headYawOffset, 0, 7.5, dt);
      const transfer = state.headYawOffset - nextHead;
      state.bodyYaw += transfer;
      state.headYawOffset = nextHead;
    } else if (Math.abs(state.headYawOffset) > WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW) {
      const clampedTarget = THREE.MathUtils.clamp(
        state.headYawOffset,
        -WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW,
        WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW,
      );
      state.headYawOffset = THREE.MathUtils.damp(state.headYawOffset, clampedTarget, 10, dt);
    }
  }

  // Movement direction follows gaze unless holding Alt (head-only glance while walking straight along torso).
  const moveYaw = input.headTwistOnly ? state.bodyYaw : state.bodyYaw + state.headYawOffset;
  const fwdX = Math.sin(moveYaw);
  const fwdZ = -Math.cos(moveYaw);
  const rightX = Math.cos(moveYaw);
  const rightZ = Math.sin(moveYaw);

  let targetVx = 0;
  let targetVz = 0;
  if (hasMoveInput) {
    const moveLen = Math.hypot(input.forward, input.right);
    const nf = input.forward / moveLen;
    const nr = input.right / moveLen;
    const maxSpeed = input.sprint ? WALK_CONSTANTS.SPRINT_SPEED : WALK_CONSTANTS.WALK_SPEED;
    targetVx = (fwdX * nf + rightX * nr) * maxSpeed;
    targetVz = (fwdZ * nf + rightZ * nr) * maxSpeed;
  }

  const velLambda = hasMoveInput ? WALK_CONSTANTS.ACCEL_LAMBDA : WALK_CONSTANTS.DECEL_LAMBDA;
  state.vx = THREE.MathUtils.damp(state.vx, targetVx, velLambda, dt);
  state.vz = THREE.MathUtils.damp(state.vz, targetVz, velLambda, dt);
  if (Math.hypot(state.vx, state.vz) < 0.005 && !hasMoveInput) {
    state.vx = 0;
    state.vz = 0;
  }

  const rawNextX = state.x + state.vx * dt;
  const rawNextZ = state.z + state.vz * dt;
  const resolved = resolveLabCollision(rawNextX, rawNextZ, colliders, WALK_CONSTANTS.PLAYER_RADIUS);
  const actualSpeed = dt > 1e-5 ? Math.hypot(resolved.x - state.x, resolved.z - state.z) / dt : 0;
  state.x = resolved.x;
  state.z = resolved.z;

  const speedRatio = THREE.MathUtils.clamp(actualSpeed / WALK_CONSTANTS.WALK_SPEED, 0, 1.55);
  state.speedRatio = THREE.MathUtils.damp(state.speedRatio, speedRatio, 10, dt);

  // Advance stride phase for strictly horizontal side-to-side stride sway & third-person leg animation.
  if (actualSpeed > 0.05) {
    state.stridePhase += dt * (4.8 + actualSpeed * 1.65);
  }

  // Strictly side-to-side weight shift & Q/E lateral peek (NO vertical head-bob).
  const targetPeek = THREE.MathUtils.clamp(input.peek, -1, 1) * WALK_CONSTANTS.MAX_SIDE_PEEK;
  state.sidePeekOffset = input.reducedMotion
    ? targetPeek * 0.5
    : THREE.MathUtils.damp(state.sidePeekOffset, targetPeek, 11, dt);

  const rawSway =
    input.reducedMotion || state.speedRatio < 0.04
      ? 0
      : Math.sin(state.stridePhase) * WALK_CONSTANTS.MAX_SIDE_SWAY * Math.min(1, state.speedRatio);
  state.sideSwayOffset = THREE.MathUtils.damp(state.sideSwayOffset, rawSway, 12, dt);

  const strafeDot = state.vx * rightX + state.vz * rightZ;
  state.lateralVelocity = THREE.MathUtils.damp(state.lateralVelocity, strafeDot, 10, dt);
  const targetRoll = input.reducedMotion
    ? 0
    : -(state.lateralVelocity / WALK_CONSTANTS.WALK_SPEED) * WALK_CONSTANTS.MAX_STRAFE_ROLL -
      (state.sidePeekOffset / WALK_CONSTANTS.MAX_SIDE_PEEK) * WALK_CONSTANTS.MAX_PEEK_ROLL;
  state.sideRoll = THREE.MathUtils.damp(state.sideRoll, targetRoll, 11, dt);

  // Arm outstretching envelope (auto-retract after interaction timer unless F held or cabling).
  state.reach.manualHold = input.manualReach;
  if (state.reach.holdTimer > 0) {
    state.reach.holdTimer = Math.max(0, state.reach.holdTimer - dt);
  }

  const activeReach = state.reach.holdTimer > 0 || state.reach.manualHold;
  const cableReady = state.reach.holdingCable;
  const targetRight =
    activeReach && (state.reach.side === 'right' || state.reach.side === 'both')
      ? 1
      : state.reach.manualHold
        ? 0.92
        : cableReady
          ? 0.58
          : 0;
  const targetLeft =
    activeReach && (state.reach.side === 'left' || state.reach.side === 'both')
      ? 1
      : state.reach.manualHold
        ? 0.35
        : 0;

  state.reach.rightIntensity = THREE.MathUtils.damp(state.reach.rightIntensity, targetRight, 13, dt);
  state.reach.leftIntensity = THREE.MathUtils.damp(state.reach.leftIntensity, targetLeft, 13, dt);
  state.reach.intensity = Math.max(state.reach.leftIntensity, state.reach.rightIntensity);

  // Compute final gaze vector & lateral eye offset (Y remains locked at EYE_HEIGHT — zero vertical bob).
  const gazeYaw = state.bodyYaw + state.headYawOffset;
  const cosPitch = Math.cos(state.headPitch);
  const lookDirX = Math.sin(gazeYaw) * cosPitch;
  const lookDirY = Math.sin(state.headPitch);
  const lookDirZ = -Math.cos(gazeYaw) * cosPitch;

  const torsoRightX = Math.cos(state.bodyYaw);
  const torsoRightZ = Math.sin(state.bodyYaw);
  const lateralOffset = state.sideSwayOffset + state.sidePeekOffset;

  const eyeX = state.x + torsoRightX * lateralOffset;
  const eyeY = WALK_CONSTANTS.EYE_HEIGHT;
  const eyeZ = state.z + torsoRightZ * lateralOffset;

  // Third-person trailing camera with collision-safe distance pull-in.
  const backDirX = -Math.sin(gazeYaw);
  const backDirZ = Math.cos(gazeYaw);
  const safeThirdDist = resolveThirdPersonDistance(
    state.x,
    state.z,
    backDirX,
    backDirZ,
    state.thirdPersonDistance,
    colliders,
  );
  const thirdPersonPosX = state.x + backDirX * safeThirdDist + torsoRightX * (0.28 + state.sidePeekOffset * 0.65);
  const thirdPersonPosY = 1.84;
  const thirdPersonPosZ = state.z + backDirZ * safeThirdDist + torsoRightZ * (0.28 + state.sidePeekOffset * 0.65);
  const thirdPersonLookX = state.x + lookDirX * 1.45 + torsoRightX * (0.14 + state.sidePeekOffset * 0.45);
  const thirdPersonLookY = 1.38 + lookDirY * 1.15;
  const thirdPersonLookZ = state.z + lookDirZ * 1.45 + torsoRightZ * (0.14 + state.sidePeekOffset * 0.45);

  return {
    eyeX,
    eyeY,
    eyeZ,
    lookDirX,
    lookDirY,
    lookDirZ,
    roll: state.sideRoll,
    gazeYaw,
    bodyYaw: state.bodyYaw,
    headYawOffset: state.headYawOffset,
    headPitch: state.headPitch,
    stridePhase: state.stridePhase,
    speedRatio: state.speedRatio,
    lateralOffset,
    thirdPersonPosX,
    thirdPersonPosY,
    thirdPersonPosZ,
    thirdPersonLookX,
    thirdPersonLookY,
    thirdPersonLookZ,
  };
}
