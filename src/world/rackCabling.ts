import type { NetworkSim } from '../sim/core/network_sim';
import { normalizePortId, toShortName } from '../sim/net/ifname';

export const SWITCH_PATCH_PORTS: readonly string[] = [
  'FastEthernet0/1', 'FastEthernet0/2', 'FastEthernet0/3',
  'FastEthernet0/4', 'FastEthernet0/5', 'GigabitEthernet0/1',
];

export function rackPortLabel(portId: string) {
  const [device, iface] = portId.split(':');
  return iface ? `${device} ${toShortName(iface)}` : device;
}

type CableAction =
  | { kind: 'selected'; selectedPort: string; message: string }
  | { kind: 'connected'; selectedPort: null; message: string; from: string; to: string }
  | { kind: 'cancelled' | 'disconnected'; selectedPort: null; message: string }
  | { kind: 'blocked'; selectedPort: string | null; message: string };

export function activateRackPort(sim: NetworkSim, selectedPort: string | null, rawPort: string): CableAction {
  const portId = normalizePortId(rawPort);
  const source = selectedPort === null ? null : normalizePortId(selectedPort);
  const label = rackPortLabel(portId);
  if (sim.reservedPorts.has(portId)) {
    return { kind: 'blocked', selectedPort: source, message: `${label} is reserved (dust cap attached).` };
  }

  const [device, name] = portId.split(':');
  const iface = name ? sim.devices.get(device)?.getInterface(name) : undefined;
  if (!iface || iface.isSubinterface) {
    return { kind: 'blocked', selectedPort: source, message: `${label} is not an available physical port.` };
  }
  if (source === portId) {
    return { kind: 'cancelled', selectedPort: null, message: 'Cabling cancelled.' };
  }
  if (iface.peer) {
    if (source) return { kind: 'blocked', selectedPort: source, message: `${label} is already in use. Choose a free port.` };
    const result = sim.disconnectLink(portId);
    return result.ok
      ? { kind: 'disconnected', selectedPort: null, message: `Unplugged ${label}. Cable returned to inventory.` }
      : { kind: 'blocked', selectedPort: null, message: result.reason ?? 'Cannot unplug this cable.' };
  }
  if (!source) {
    return sim.spareCablesCount > 0
      ? { kind: 'selected', selectedPort: portId, message: `Selected ${label}. Choose a free port on another device.` }
      : { kind: 'blocked', selectedPort: null, message: 'No spare cables remaining in inventory.' };
  }

  const result = sim.connectLink(source, portId);
  return result.ok
    ? { kind: 'connected', selectedPort: null, from: source, to: portId, message: `Connected ${rackPortLabel(source)} to ${label}.` }
    : { kind: 'blocked', selectedPort: source, message: result.reason ?? 'Invalid connection.' };
}
