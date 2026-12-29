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
});
