import { describe, expect, it } from 'vitest';
import { NetworkSim } from '../src/sim/core/network_sim';
import { SCENARIO_M1, SCENARIO_TUTORIAL } from '../src/sim/scenario/scenarios';
import { activateRackPort } from '../src/world/rackCabling';

describe('rack cabling interaction', () => {
  it.each([
    ['S1:Fa0/2', 'PC-B:Eth0'],
    ['PC-B:Eth0', 'S1:Fa0/2'],
  ])('connects from %s to %s and updates objectives and inventory', (a, b) => {
    const sim = new NetworkSim();
    sim.loadScenario(SCENARIO_M1);
    const pick = activateRackPort(sim, null, a);
    expect(pick.kind).toBe('selected');
    expect(sim.spareCablesCount).toBe(1);

    const connected = activateRackPort(sim, pick.selectedPort, b);
    expect(connected).toMatchObject({ kind: 'connected', selectedPort: null });
    expect(sim.spareCablesCount).toBe(0);
    expect(sim.objectiveStates().find((objective) => objective.id === 'cable_pc_b')?.passed).toBe(true);

    expect(activateRackPort(sim, null, a).kind).toBe('disconnected');
    expect(sim.spareCablesCount).toBe(1);
    expect(sim.objectiveStates().find((objective) => objective.id === 'cable_pc_b')?.passed).toBe(false);
  });

  it('keeps the picked end when clicking occupied, reserved, or same-device ports', () => {
    const sim = new NetworkSim();
    sim.loadScenario(SCENARIO_M1);
    const { selectedPort } = activateRackPort(sim, null, 'S1:Fa0/2');
    for (const port of ['S1:Fa0/1', 'R1:Gi0/1', 'S1:Fa0/3']) {
      expect(activateRackPort(sim, selectedPort, port)).toMatchObject({ kind: 'blocked', selectedPort });
    }
    expect(sim.links).toHaveLength(2);
    expect(sim.spareCablesCount).toBe(1);
    expect(activateRackPort(sim, selectedPort, 'S1:Fa0/2')).toMatchObject({ kind: 'cancelled', selectedPort: null });
  });

  it('does not unplug locked cables or select a port with empty inventory', () => {
    const sim = new NetworkSim();
    sim.loadScenario(SCENARIO_TUTORIAL);
    expect(activateRackPort(sim, null, 'PC-A:Eth0')).toMatchObject({ kind: 'blocked', message: expect.stringMatching(/locked/) });
    expect(sim.links).toHaveLength(1);

    sim.loadScenario(SCENARIO_M1);
    const { selectedPort } = activateRackPort(sim, null, 'PC-B:Eth0');
    activateRackPort(sim, selectedPort, 'S1:Fa0/2');
    expect(activateRackPort(sim, null, 'S1:Fa0/3')).toMatchObject({ kind: 'blocked', message: expect.stringMatching(/No spare cables/) });
  });
});
