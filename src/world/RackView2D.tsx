import { useState } from 'react';
import { Cable, EthernetPort, LockKeyhole, Monitor, Network, Server, Terminal, X } from 'lucide-react';
import type { NetworkSim } from '../sim/core/network_sim';
import type { Device } from '../sim/devices/device';
import { sounds } from '../utils/audio';
import { activateRackPort, rackPortLabel, SWITCH_PATCH_PORTS } from './rackCabling';

interface RackViewProps {
  sim: NetworkSim;
  fallback: boolean;
  selectedPort: string | null;
  onSelectPort: (port: string | null) => void;
  onOpenTerminal: (device: string) => void;
}

function rackLocation(device: Device) {
  if (device.rack === 'rack_a') return 'Rack A';
  if (device.rack === 'rack_b') return 'Rack B';
  return device.desk ? 'Workstations' : 'Network devices';
}

function RackDevice({ device, sim, selectedPort, onActivatePort, onOpenTerminal }: {
  device: Device;
  sim: NetworkSim;
  selectedPort: string | null;
  onActivatePort: (port: string) => void;
  onOpenTerminal: (device: string) => void;
}) {
  const Icon = device.type === 'host' ? Monitor : device.type === 'server' ? Server : Network;
  const ports = device.getOrderedInterfaces().filter((iface) => !iface.isSubinterface && (
    device.model !== 'switch_24' || SWITCH_PATCH_PORTS.includes(iface.fullName) || iface.peer || sim.reservedPorts.has(`${device.id}:${iface.fullName}`)
  ));

  return (
    <div className="rack-device">
      <div className="rack-device-heading">
        <span className="rack-device-icon"><Icon aria-hidden="true" /></span>
        <h4><span className="font-mono">{device.id}</span>{device.hostname !== device.id && <small>{device.hostname}</small>}</h4>
        <button type="button" className="ops-button rack-console" onClick={() => onOpenTerminal(device.id)} aria-label={`Open ${device.id} terminal`}>
          <Terminal aria-hidden="true" /> Console
        </button>
      </div>
      <ul className="rack-port-grid" aria-label={`${device.id} physical ports`}>
        {ports.map((iface) => {
          const portId = `${device.id}:${iface.fullName}`;
          const reserved = sim.reservedPorts.has(portId);
          const locked = sim.links.some((link) => link.locked && (link.a === portId || link.b === portId));
          const selected = portId === selectedPort;
          const state = reserved ? 'Reserved' : locked ? 'Locked' : iface.peer ? 'Connected' : 'Free';
          const status = reserved || !iface.peer ? state : `${state} · ${iface.operUp ? 'Link up' : 'Link down'}`;
          const action = !locked && !reserved && iface.peer && !selectedPort ? 'Unplug ' : '';
          return (
            <li key={portId}>
              <button type="button" className="rack-port" data-state={state.toLowerCase()} data-up={iface.operUp}
                aria-label={`${action}${device.id} ${iface.shortName}, ${status}${iface.peer ? `, to ${rackPortLabel(iface.peer)}` : ''}`}
                aria-pressed={selected} onClick={() => onActivatePort(portId)}>
                <span className="rack-port-face"><EthernetPort aria-hidden="true" /><span className="rack-port-led" aria-hidden="true" /></span>
                <span className="font-mono">{iface.shortName}</span>
                <span className="rack-port-status">{selected ? 'Selected' : status}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function RackView2D({ sim, fallback, selectedPort, onSelectPort, onOpenTerminal }: RackViewProps) {
  const [feedback, setFeedback] = useState<{ text: string; blocked: boolean } | null>(null);
  const groups = new Map<string, Device[]>();
  for (const device of sim.devices.values()) {
    const location = rackLocation(device);
    const group = groups.get(location);
    if (group) group.push(device);
    else groups.set(location, [device]);
  }
  const deviceCount = sim.devices.size;
  const cableCount = sim.spareCablesCount;
  const activeLinks = sim.links.length;

  const activatePort = (portId: string) => {
    sounds.playKeyClick();
    const action = activateRackPort(sim, selectedPort, portId);
    if (action.kind === 'blocked') sounds.playErrorBeep();
    if (action.kind === 'connected' || action.kind === 'disconnected') sounds.playCableSnap();
    onSelectPort(action.selectedPort);
    setFeedback({ text: action.message, blocked: action.kind === 'blocked' });
  };

  return (
    <section className="rack-workspace" aria-labelledby="rack-workspace-title" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !selectedPort) return;
      onSelectPort(null);
      setFeedback({ text: 'Cabling cancelled.', blocked: false });
    }}>
      <header className="rack-heading">
        <div>
          <p className="rack-eyebrow"><span aria-hidden="true" /> Room controls / 2D</p>
          <h2 id="rack-workspace-title">Rack view</h2>
          <p>{fallback ? 'The 3D room is unavailable. Continue the mission here.' : 'Patch cables and open device consoles without the 3D room.'}</p>
        </div>
        <span className="rack-device-count font-mono">{deviceCount} {deviceCount === 1 ? 'device' : 'devices'}</span>
      </header>

      <div className="rack-patch ops-panel" aria-label="Cable inventory">
        <span className="rack-device-icon"><Cable aria-hidden="true" /></span>
        <div className="rack-patch-copy">
          <h3>Patch cable <span className="font-mono">{cableCount} spare</span></h3>
          <p>{selectedPort ? <>First end: <strong>{rackPortLabel(selectedPort)}</strong>. Choose a free port on another device.</> : 'Select two free ports to connect them. Select an unlocked connection to unplug it.'}</p>
        </div>
        {selectedPort && <button type="button" className="ops-button rack-console" onClick={(event) => {
          event.currentTarget.closest('section')?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
          onSelectPort(null);
          setFeedback({ text: 'Cabling cancelled.', blocked: false });
        }}><X aria-hidden="true" /> Cancel cable</button>}
        <p className="rack-feedback" role="status" data-blocked={feedback?.blocked}>{feedback?.text}</p>
      </div>

      <div className="rack-workspace-columns">
        <div className="rack-groups">
          {Array.from(groups).map(([location, devices]) => (
            <section key={location} className="rack-frame ops-panel" data-workstations={location === 'Workstations'}>
              <h3 className="rack-frame-heading"><Server aria-hidden="true" /> {location}</h3>
              <div className="rack-rail">
                {devices.map((device) => <RackDevice key={device.id} device={device} sim={sim} selectedPort={selectedPort}
                  onActivatePort={activatePort} onOpenTerminal={onOpenTerminal} />)}
              </div>
            </section>
          ))}
        </div>

        <section className="rack-links ops-panel" aria-labelledby="rack-links-title">
          <h3 className="rack-frame-heading" id="rack-links-title"><Cable aria-hidden="true" /> Installed cables <span className="font-mono">{activeLinks}</span></h3>
          {activeLinks > 0 ? (
            <ul className="rack-link-list">
              {sim.links.map((link) => {
                const [device, iface] = link.a.split(':');
                const up = Boolean(sim.devices.get(device)?.getInterface(iface)?.operUp);
                return <li key={`${link.a}|${link.b}`}>
                  <div className="rack-link-endpoints font-mono"><span>{rackPortLabel(link.a)}</span><span>{rackPortLabel(link.b)}</span></div>
                  <p data-up={up}>{up ? 'Link up' : 'Link down'}{link.locked && <span><LockKeyhole aria-hidden="true" /> Locked</span>}</p>
                </li>;
              })}
            </ul>
          ) : <p className="rack-link-empty">No cables installed.</p>}
        </section>
      </div>
    </section>
  );
}
