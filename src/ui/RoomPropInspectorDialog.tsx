import React, { useState } from 'react';
import { Activity, Check, Circle, RefreshCw, Terminal } from 'lucide-react';
import { NetworkSim } from '../sim/core/network_sim';
import { toShortName } from '../sim/net/ifname';
import { sounds } from '../utils/audio';
import { GameDialog } from './GameDialog';
import type { RoomPropModalKind } from '../world/roomProps';

interface RoomPropInspectorDialogProps {
  kind: RoomPropModalKind;
  sim: NetworkSim;
  isDiagnosticMode: boolean;
  onToggleDiagnosticMode: () => void;
  onOpenTerminal: (deviceId: string) => void;
  onClose: () => void;
}

interface TestedLinkRow {
  key: string;
  endpointA: string;
  endpointB: string;
  status: 'PASS' | 'ADMIN SHUT' | 'LINK DOWN';
  detail: string;
  locked: boolean;
}

function inspectLinks(sim: NetworkSim): TestedLinkRow[] {
  return sim.links.map((link) => {
    const [devAId, ifAName] = link.a.split(':');
    const [devBId, ifBName] = link.b.split(':');
    const devA = sim.devices.get(devAId);
    const devB = sim.devices.get(devBId);
    const ifA = devA?.getInterface(ifAName);
    const ifB = devB?.getInterface(ifBName);

    const bothOperUp = Boolean(ifA?.operUp && ifB?.operUp);
    const anyAdminDown = Boolean((ifA && !ifA.adminUp) || (ifB && !ifB.adminUp));

    let status: TestedLinkRow['status'] = 'LINK DOWN';
    if (bothOperUp) status = 'PASS';
    else if (anyAdminDown) status = 'ADMIN SHUT';

    const notes: string[] = [];
    for (const [id, iface] of [
      [devAId, ifA],
      [devBId, ifB],
    ] as const) {
      if (!iface) continue;
      if (!iface.adminUp) notes.push(`${id}:${toShortName(iface.fullName)} shutdown`);
      else if (iface.mode === 'trunk') notes.push(`${id} 802.1Q trunk`);
      else if (iface.mode === 'access' && iface.accessVlan !== undefined) notes.push(`${id} VLAN ${iface.accessVlan}`);
    }

    const detail =
      notes.length > 0
        ? notes.join(' · ')
        : bothOperUp
          ? '4-pair continuity verified · 1000BASE-T'
          : 'No carrier detected across pair';

    return {
      key: `${link.a}|${link.b}`,
      endpointA: `${devAId}:${toShortName(ifAName)}`,
      endpointB: `${devBId}:${toShortName(ifBName)}`,
      status,
      detail,
      locked: Boolean(link.locked),
    };
  });
}

export const RoomPropInspectorDialog: React.FC<RoomPropInspectorDialogProps> = ({
  kind,
  sim,
  isDiagnosticMode,
  onToggleDiagnosticMode,
  onOpenTerminal,
  onClose,
}) => {
  const [sweepCount, setSweepCount] = useState(1);

  if (kind === 'whiteboard') {
    const scenario = sim.currentScenario;
    const objectives = sim.objectiveStates();
    const links = inspectLinks(sim);
    const passedCount = objectives.filter((obj) => obj.passed).length;

    return (
      <GameDialog
        eyebrow="Wall whiteboard · Live mission topology"
        title={scenario ? scenario.title : 'Core topology and shift handoff'}
        onClose={onClose}
        className="game-dialog-wide"
        footer={
          <button type="button" className="ops-button ops-button-accent" onClick={onClose}>
            Close
          </button>
        }
      >
        <div className="space-y-5 text-slate-200">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{sim.devices.size} mission devices</span>
            <span aria-hidden="true">·</span>
            <span>{links.length} patched links</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-cyan-300">
              {passedCount}/{objectives.length} objectives complete
            </span>
          </div>

          <section aria-label="Live network links">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase mb-2">
              Active cabling map
            </h3>
            {links.length === 0 ? (
              <p className="text-sm text-slate-400">No patch cables are currently connected.</p>
            ) : (
              <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/60">
                {links.map((row) => (
                  <div key={row.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-mono text-slate-100">
                      {row.endpointA} <span className="text-slate-500">↔</span> {row.endpointB}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        row.status === 'PASS'
                          ? 'text-emerald-300'
                          : row.status === 'ADMIN SHUT'
                            ? 'text-amber-300'
                            : 'text-rose-300'
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Mission checklist">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase mb-2">
              Shift checklist
            </h3>
            <ul className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/60">
              {objectives.map((objective) => (
                <li key={objective.id} className="flex items-start gap-2.5 px-3 py-2.5 text-sm">
                  {objective.passed ? (
                    <Check className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <span className={objective.passed ? 'text-emerald-200 line-through decoration-emerald-500/50' : 'text-slate-100'}>
                      {objective.description}
                    </span>
                    <div className="text-xs text-slate-400">
                      {objective.passed ? 'Verified' : 'Pending'}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="pt-2 border-t border-slate-800 text-xs text-slate-400 space-y-1">
            <p className="font-semibold text-amber-300">Handwritten board reminders</p>
            <p>Maintenance window 02:00 UTC · Call NOC on-call x4412 before rebooting R1.</p>
            <p>Fluke cable tester is on the crash cart · Coffee filter supply is running low.</p>
          </section>
        </div>
      </GameDialog>
    );
  }

  if (kind === 'pinboard') {
    const devices = Array.from(sim.devices.values());

    return (
      <GameDialog
        eyebrow="Cork pinboard · Shift & rack reference"
        title="Rack directory and on-call roster"
        onClose={onClose}
        className="game-dialog-wide"
        footer={
          <button type="button" className="ops-button ops-button-accent" onClick={onClose}>
            Close
          </button>
        }
      >
        <div className="space-y-5 text-slate-200">
          <section aria-label="Mission device directory">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase mb-2">
              Active room hardware
            </h3>
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/60">
              {devices.map((device) => {
                const location = device.rack
                  ? `${device.rack}${device.slot ? ` · Slot ${device.slot}` : ''}`
                  : device.desk || 'Workstation';
                const ipList: string[] = [];
                if (device.ip) ipList.push(device.ip);
                for (const iface of device.interfaces.values()) {
                  if (iface.ip && !ipList.includes(iface.ip)) ipList.push(iface.ip);
                }

                return (
                  <div
                    key={device.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-cyan-300">{device.id}</span>
                        <span className="text-slate-400">{device.model}</span>
                      </div>
                      <div className="text-slate-400 mt-0.5 font-mono tabular-nums">
                        {location}
                        {ipList.length > 0 ? ` · ${ipList.join(', ')}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ops-button ops-button-accent whitespace-nowrap shrink-0"
                      onClick={() => {
                        sounds.playKeyClick();
                        onClose();
                        onOpenTerminal(device.id);
                      }}
                    >
                      <Terminal aria-hidden="true" />
                      <span>Open console</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 text-xs">
            <div className="border border-slate-800 rounded-lg bg-slate-950/50 p-3 space-y-1.5">
              <h3 className="font-semibold text-cyan-300 uppercase tracking-wider">On-call shift roster</h3>
              <p className="font-mono text-slate-300">MON–TUE · A. Chen</p>
              <p className="font-mono text-slate-300">WED–THU · M. Patel</p>
              <p className="font-mono text-slate-300">FRI–SUN · J. Scott</p>
              <p className="font-mono text-slate-400">Backup · K. Okafor (Pager #884-NOC)</p>
            </div>
            <div className="border border-slate-800 rounded-lg bg-slate-950/50 p-3 space-y-1.5">
              <h3 className="font-semibold text-amber-300 uppercase tracking-wider">Emergency contacts</h3>
              <p className="font-mono text-slate-300">Facilities · x2100</p>
              <p className="font-mono text-slate-300">Power / UPS · x2144</p>
              <p className="font-mono text-slate-300">SOC Lead · x4410</p>
              <p className="text-slate-400 pt-1">Reminder: label both ends of every new patch cable.</p>
            </div>
          </section>
        </div>
      </GameDialog>
    );
  }

  // Handheld Fluke-Style Cable Continuity Tester
  const testedLinks = inspectLinks(sim);
  const passCount = testedLinks.filter((row) => row.status === 'PASS').length;
  const faultCount = testedLinks.length - passCount;

  return (
    <GameDialog
      eyebrow={`Fluke LinkIQ · Sweep #${sweepCount}`}
      title="Cable continuity and wiremap test"
      tone={faultCount > 0 ? 'caution' : 'complete'}
      onClose={onClose}
      className="game-dialog-wide"
      footer={
        <>
          <button
            type="button"
            className="ops-button"
            onClick={() => {
              sounds.playTesterBeep();
              setSweepCount((n) => n + 1);
            }}
          >
            <RefreshCw aria-hidden="true" />
            <span>Re-run sweep</span>
          </button>
          <button
            type="button"
            className="ops-button"
            onClick={() => {
              sounds.playKeyClick();
              onToggleDiagnosticMode();
            }}
          >
            <Activity aria-hidden="true" />
            <span>{isDiagnosticMode ? 'Hide neon trace' : 'Show neon trace'}</span>
          </button>
          <button type="button" className="ops-button ops-button-accent" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="space-y-4 text-slate-200">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-300">
          <span>{testedLinks.length} tested</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-300">{passCount} pass</span>
          <span aria-hidden="true">·</span>
          <span className={faultCount > 0 ? 'text-amber-300' : 'text-slate-400'}>{faultCount} fault</span>
          <span aria-hidden="true">·</span>
          <span className="text-cyan-300">{sim.spareCablesCount} spare cables available</span>
        </div>

        {testedLinks.length === 0 ? (
          <div className="border border-slate-800 rounded-lg bg-slate-950/60 p-4 text-sm text-slate-400">
            No Ethernet patch cables detected. Connect two free ports in the room and run the sweep again.
          </div>
        ) : (
          <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-slate-950/60">
            {testedLinks.map((row) => (
              <div key={row.key} className="px-3.5 py-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-slate-100">
                    {row.endpointA} <span className="text-slate-500">↔</span> {row.endpointB}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold ${
                      row.status === 'PASS'
                        ? 'text-emerald-300'
                        : row.status === 'ADMIN SHUT'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>{row.detail}</span>
                  <span className="font-mono">{row.locked ? 'Locked trunk' : 'Patch cable'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </GameDialog>
  );
};
