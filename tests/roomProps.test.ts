import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRoomProps } from '../src/world/roomProps';
import { RACK_LAYOUT } from '../src/world/rackPresentation';

describe('server room props layout', () => {
  it('builds human workspace fixtures and respects the second workstation flag', () => {
    const withSecond = createRoomProps({ hasSecondWorkstation: true });
    const namesWithSecond = withSecond.group.children.map((child) => child.name);

    expect(namesWithSecond).toContain('Workstation 1 ergonomic chair');
    expect(namesWithSecond).toContain('Workstation 2 ergonomic chair');
    expect(namesWithSecond).toContain('Desk 1 personal workspace props');
    expect(namesWithSecond).toContain('Desk 2 personal workspace props');
    expect(namesWithSecond).toContain('Network topology whiteboard');
    expect(namesWithSecond).toContain('Cork bulletin board and shift roster');
    expect(namesWithSecond).toContain('Mobile technician crash cart');
    expect(namesWithSecond).toContain('IT supplies and spares shelving rack');
    expect(namesWithSecond).toContain('Coffee and hydration break credenza');
    expect(namesWithSecond).toContain('Potted snake plant');

    withSecond.dispose();

    const withoutSecond = createRoomProps({ hasSecondWorkstation: false });
    const namesWithoutSecond = withoutSecond.group.children.map((child) => child.name);
    expect(namesWithoutSecond).toContain('Workstation 1 ergonomic chair');
    expect(namesWithoutSecond).not.toContain('Workstation 2 ergonomic chair');
    expect(namesWithoutSecond).not.toContain('Desk 2 personal workspace props');

    withoutSecond.dispose();
  });

  it('keeps floor fixtures grounded and clear of Rack A and Rack B footprints', () => {
    const props = createRoomProps({ hasSecondWorkstation: true });
    props.group.updateMatrixWorld(true);

    const rackBoxes = Object.entries(RACK_LAYOUT).map(([name, rack]) => ({
      name,
      box: new THREE.Box3(
        new THREE.Vector3(rack.x - 0.56, 0, rack.z - 0.56),
        new THREE.Vector3(rack.x + 0.56, 2.98, rack.z + 0.56),
      ),
    }));

    for (const child of props.group.children) {
      if (child.name === 'Overhead ladder tray' || child.name === 'Raised-floor airflow tile') continue;

      const box = new THREE.Box3().setFromObject(child);
      expect(box.min.y, `${child.name} should not sink below the floor`).toBeGreaterThanOrEqual(-0.02);
      expect(box.min.x, `${child.name} should stay inside the left wall`).toBeGreaterThanOrEqual(-4.95);
      expect(box.min.z, `${child.name} should stay inside the back wall`).toBeGreaterThanOrEqual(-3.2);

      for (const rack of rackBoxes) {
        expect(
          box.intersectsBox(rack.box),
          `${child.name} should not intersect ${rack.name}`,
        ).toBe(false);
      }
    }

    props.dispose();
  });

  it('registers interactive props and excludes desk 2 props when second workstation is absent', () => {
    const withSecond = createRoomProps({ hasSecondWorkstation: true });
    const idsWithSecond = withSecond.interactives.map((item) => item.id);
    expect(idsWithSecond).toEqual(
      expect.arrayContaining([
        'whiteboard',
        'pinboard',
        'desk_lamp',
        'coffee_maker',
        'chair_1',
        'chair_2',
        'crash_laptop',
        'cable_tester_cart',
        'cable_tester_desk2',
      ]),
    );
    for (const item of withSecond.interactives) {
      expect(item.hitMesh.visible).toBe(true);
      expect(item.hitMesh.userData.roomPropId).toBe(item.id);
    }
    withSecond.dispose();

    const withoutSecond = createRoomProps({ hasSecondWorkstation: false });
    const idsWithoutSecond = withoutSecond.interactives.map((item) => item.id);
    expect(idsWithoutSecond).toContain('chair_1');
    expect(idsWithoutSecond).toContain('cable_tester_cart');
    expect(idsWithoutSecond).not.toContain('chair_2');
    expect(idsWithoutSecond).not.toContain('cable_tester_desk2');
    withoutSecond.dispose();
  });

  it('toggles desk lamp state and damps the desk point light intensity', () => {
    const props = createRoomProps({ hasSecondWorkstation: true });
    const lampLight = new THREE.PointLight(0xffd29d, 1.9, 4.5);

    expect(props.getState().lampOn).toBe(true);
    const offResult = props.trigger('desk_lamp');
    expect(offResult.action).toBe('tactile');
    expect(props.getState().lampOn).toBe(false);

    for (let i = 0; i < 40; i++) {
      props.update(0.05, i * 0.05, { deskLampLight: lampLight, diagActive: false });
    }
    expect(lampLight.intensity).toBeLessThan(0.05);

    props.trigger('desk_lamp');
    expect(props.getState().lampOn).toBe(true);
    props.update(0.05, 2.5, { deskLampLight: lampLight, diagActive: false, reducedMotion: true });
    expect(lampLight.intensity).toBeCloseTo(1.9, 3);

    props.dispose();
  });

  it('spins ergonomic chairs around their seat pivot and damps velocity cleanly', () => {
    const props = createRoomProps({ hasSecondWorkstation: true });
    const chair = props.group.getObjectByName('Workstation 1 ergonomic chair');
    const seatPivot = chair?.getObjectByName('Workstation 1 ergonomic chair seat pivot');
    expect(chair).toBeTruthy();
    expect(seatPivot).toBeTruthy();

    const initialBaseRot = chair!.rotation.y;
    const initialSeatRot = seatPivot!.rotation.y;

    props.trigger('chair_1');
    expect(Math.abs(props.getState().chairSpins.chair_1)).toBeGreaterThan(5);

    let elapsed = 0;
    for (let i = 0; i < 80; i++) {
      elapsed += 0.05;
      props.update(0.05, elapsed);
    }

    expect(chair!.rotation.y).toBe(initialBaseRot);
    expect(seatPivot!.rotation.y).not.toBeCloseTo(initialSeatRot, 2);
    expect(Math.abs(props.getState().chairSpins.chair_1)).toBeLessThan(0.05);

    props.dispose();
  });

  it('runs a 5-second coffee brew cycle and signals completion once', () => {
    const props = createRoomProps({ hasSecondWorkstation: true });
    const startResult = props.trigger('coffee_maker');
    expect(startResult.action).toBe('tactile');
    expect(props.getState().isBrewing).toBe(true);

    let finishedCount = 0;
    let elapsed = 0;
    for (let i = 0; i < 120; i++) {
      elapsed += 0.05;
      const tick = props.update(0.05, elapsed);
      if (tick.brewJustFinished) finishedCount += 1;
    }

    expect(finishedCount).toBe(1);
    expect(props.getState().isBrewing).toBe(false);
    expect(props.getState().brewCount).toBe(1);
    expect(props.getState().coffeeLevel).toBeGreaterThan(0.9);

    // Reduced-motion brew completes immediately without staying in brewing state
    props.trigger('coffee_maker', { reducedMotion: true });
    expect(props.getState().isBrewing).toBe(false);
    expect(props.getState().brewCount).toBe(2);

    props.dispose();
  });

  it('returns inspection modal and console actions for whiteboard, pinboard, cable tester, and crash laptop', () => {
    const props = createRoomProps({ hasSecondWorkstation: true });

    expect(props.trigger('whiteboard')).toEqual({ action: 'inspect', modal: 'whiteboard' });
    expect(props.trigger('pinboard')).toEqual({ action: 'inspect', modal: 'pinboard' });
    expect(props.trigger('cable_tester_cart')).toEqual({ action: 'inspect', modal: 'cable_tester' });
    expect(props.trigger('cable_tester_desk2')).toEqual({ action: 'inspect', modal: 'cable_tester' });
    expect(props.trigger('crash_laptop')).toEqual({ action: 'console' });

    props.dispose();
  });
});

