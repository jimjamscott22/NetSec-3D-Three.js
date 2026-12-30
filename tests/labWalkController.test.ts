import { describe, expect, it } from 'vitest';
import {
  applyLookDelta,
  createLabWalkState,
  DEFAULT_WALK_SPAWN,
  getLabColliders,
  getWalkStationSnap,
  resolveLabCollision,
  resolveThirdPersonDistance,
  snapWalkState,
  stepLabWalk,
  triggerArmReach,
  WALK_CONSTANTS,
  type LabStationPreset,
} from '../src/world/labWalkController';
import { ALL_RACK_UNITS } from '../src/world/ServerRoom3D';

const IDLE_INPUT = {
  forward: 0,
  right: 0,
  sprint: false,
  peek: 0,
  headTwistOnly: false,
  manualReach: false,
  reducedMotion: false,
};

describe('labWalkController', () => {
  it('places default spawn and every station snap anchor outside all lab colliders', () => {
    const colliders = getLabColliders(true);
    const spawnCheck = resolveLabCollision(DEFAULT_WALK_SPAWN.x, DEFAULT_WALK_SPAWN.z, colliders);
    expect(spawnCheck.collided).toBe(false);

    const presets: LabStationPreset[] = ['overview', 'rack_a', 'rack_b', 'rear', 'kvm', 'desk_1', 'desk_2', 'soc'];
    for (const preset of presets) {
      for (const selectedRack of ['Rack A', 'Rack B'] as const) {
        const snap = getWalkStationSnap(preset, { selectedRack, hasSecondWorkstation: true });
        const check = resolveLabCollision(snap.x, snap.z, colliders);
        expect(check.collided, `${preset} (${selectedRack}) should not collide`).toBe(false);
      }
    }

    for (const unit of ALL_RACK_UNITS) {
      const snap = getWalkStationSnap(unit.rack === 'Rack A' ? 'rack_a' : 'rack_b', {
        selectedRack: unit.rack,
        hasSecondWorkstation: true,
        unitRack: unit.rack,
        unitY: unit.y,
      });
      const check = resolveLabCollision(snap.x, snap.z, colliders);
      expect(check.collided, `unit ${unit.id} on ${unit.rack} should not collide`).toBe(false);
    }
  });

  it('prevents walking through Rack A and slides smoothly without clipping', () => {
    const colliders = getLabColliders(true);
    const state = createLabWalkState({ x: -1.8, z: 1.2, yaw: 0, pitch: 0 });

    // Walk straight north toward Rack A (front face z = 0.56)
    for (let i = 0; i < 60; i++) {
      stepLabWalk(state, { ...IDLE_INPUT, forward: 1 }, 0.03, colliders);
    }

    expect(state.z).toBeGreaterThanOrEqual(0.56 + WALK_CONSTANTS.PLAYER_RADIUS - 0.002);
  });

  it('produces side-to-side sway and Q/E lateral peek with zero vertical head-bob', () => {
    const colliders = getLabColliders(true);
    const state = createLabWalkState(DEFAULT_WALK_SPAWN);

    let maxAbsLateral = 0;
    for (let i = 0; i < 40; i++) {
      const out = stepLabWalk(state, { ...IDLE_INPUT, forward: 1 }, 0.03, colliders);
      expect(out.eyeY).toBe(WALK_CONSTANTS.EYE_HEIGHT);
      maxAbsLateral = Math.max(maxAbsLateral, Math.abs(out.lateralOffset));
    }
    expect(maxAbsLateral).toBeGreaterThan(0.005);

    // Peek right with E while standing still
    snapWalkState(state, DEFAULT_WALK_SPAWN);
    let peekOut = stepLabWalk(state, IDLE_INPUT, 0.016, colliders);
    for (let i = 0; i < 30; i++) {
      peekOut = stepLabWalk(state, { ...IDLE_INPUT, peek: 1 }, 0.03, colliders);
      expect(peekOut.eyeY).toBe(WALK_CONSTANTS.EYE_HEIGHT);
    }
    expect(peekOut.lateralOffset).toBeGreaterThan(0.18);
    expect(peekOut.roll).toBeLessThan(-0.02);
  });

  it('supports independent head-only twists before torso follows, and full lock when Alt is held', () => {
    const colliders = getLabColliders(true);
    const state = createLabWalkState({ x: 0, z: 2.5, yaw: 0, pitch: 0 });

    // Small turn stays purely in head/neck while bodyYaw remains 0
    applyLookDelta(state, 0.35, 0.05, false);
    expect(state.bodyYaw).toBe(0);
    expect(state.headYawOffset).toBeCloseTo(0.35, 5);

    // Turning past comfort limit spills excess into bodyYaw
    applyLookDelta(state, 0.8, 0, false);
    expect(state.headYawOffset).toBeCloseTo(WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW, 5);
    expect(state.bodyYaw).toBeGreaterThan(0.2);

    // Holding Alt allows wide head-only twist while keeping torso completely locked
    const lockedBody = state.bodyYaw;
    applyLookDelta(state, 0.5, 0, true);
    expect(state.bodyYaw).toBe(lockedBody);
    expect(state.headYawOffset).toBeGreaterThan(WALK_CONSTANTS.MAX_COMFORT_HEAD_YAW);
    expect(state.headYawOffset).toBeLessThanOrEqual(WALK_CONSTANTS.MAX_FREE_HEAD_YAW + 1e-6);

    // Walking forward without Alt smoothly aligns torso to gaze while preserving gaze yaw
    const gazeBefore = state.bodyYaw + state.headYawOffset;
    state.headYawOffset = 0.4;
    const targetGaze = state.bodyYaw + state.headYawOffset;
    for (let i = 0; i < 40; i++) {
      stepLabWalk(state, { ...IDLE_INPUT, forward: 1 }, 0.03, colliders);
    }
    expect(Math.abs(state.headYawOffset)).toBeLessThan(0.05);
    expect(state.bodyYaw + state.headYawOffset).toBeCloseTo(targetGaze, 2);
    expect(gazeBefore).not.toBeNaN();
  });

  it('extends and retracts technician arms cleanly when reaching or holding a cable', () => {
    const colliders = getLabColliders(true);
    const state = createLabWalkState({ x: 0, z: 2.5, yaw: 0, pitch: 0 });

    // Target to the left chooses left arm
    triggerArmReach(state, { worldTarget: { x: -1.0, y: 1.5, z: 1.5 }, duration: 0.4 });
    expect(state.reach.side).toBe('left');
    for (let i = 0; i < 10; i++) {
      stepLabWalk(state, IDLE_INPUT, 0.03, colliders);
    }
    expect(state.reach.leftIntensity).toBeGreaterThan(0.7);

    // After duration elapses, arm smoothly retracts
    for (let i = 0; i < 30; i++) {
      stepLabWalk(state, IDLE_INPUT, 0.03, colliders);
    }
    expect(state.reach.leftIntensity).toBeLessThan(0.08);

    // Holding a cable keeps the right hand gently poised
    state.reach.holdingCable = true;
    for (let i = 0; i < 20; i++) {
      stepLabWalk(state, IDLE_INPUT, 0.03, colliders);
    }
    expect(state.reach.rightIntensity).toBeGreaterThan(0.5);
  });

  it('pulls third-person camera distance inward near walls and cabinets', () => {
    const colliders = getLabColliders(true);
    // Standing close to back wall (z = -2.65) looking south (+Z), camera behind is toward -Z (wall)
    const pulled = resolveThirdPersonDistance(0, -2.65, 0, -1, 2.5, colliders);
    expect(pulled).toBeLessThan(1.0);
  });
});
