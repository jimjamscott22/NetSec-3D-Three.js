import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { NetworkSim } from '../sim/core/network_sim';
import { sounds } from '../utils/audio';
import { toShortName } from '../sim/net/ifname';
import { activateRackPort, SWITCH_PATCH_PORTS } from './rackCabling';
import {
  createRackPlate, frontRackView, rackUnitAccent, rackUnitView, rearRackView,
  roomOrbitFov, roomOverview, PORTRAIT_ROOM_SHIFT, RACK_LAYOUT, type RackName,
} from './rackPresentation';
import { createRoomProps, type RoomPropId, type RoomPropModalKind } from './roomProps';
import {
  applyLookDelta,
  createLabWalkState,
  DEFAULT_WALK_SPAWN,
  getLabColliders,
  getWalkStationSnap,
  snapWalkState,
  stepLabWalk,
  triggerArmReach,
  WALK_CONSTANTS,
  type CameraViewStyle,
  type LabStationPreset,
} from './labWalkController';
import { createTechnicianRig } from './technicianRig';
import { RoomPropInspectorDialog } from '../ui/RoomPropInspectorDialog';
import {
  Camera,
  Crosshair,
  Layers,
  Palette,
  Terminal,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Cpu,
  HardDrive,
  Activity,
  Sliders,
  Check,
  RotateCcw,
  Sparkles,
  Zap,
  Wind,
  Power,
  ShieldAlert,
  Server,
  Cable,
  FolderOpen,
  Info,
  Radio,
  SlidersHorizontal,
} from 'lucide-react';

interface ServerRoom3DProps {
  active: boolean;
  onUnavailable: () => void;
  sim: NetworkSim;
  /** Rebuilds port sockets when the mission changes (different devices). */
  scenarioId: string;
  /** Changes whenever sim state changes (objective re-evaluation), so cables/LEDs redraw. */
  simRevision?: unknown;
  onOpenTerminal: (deviceId: string) => void;
  selectedPort: string | null;
  onSelectPort: (port: string | null) => void;
  onOpenThreatMap?: () => void;
  onOpenCodeEditor?: (deviceAndPath: string) => void;
}

interface PortMarker {
  portId: string; // canonical, e.g. "R1:GigabitEthernet0/0"
  deviceId: string;
  shortName: string;
  position: THREE.Vector3;
  cableExit?: THREE.Vector3;
  isReserved: boolean;
  mesh?: THREE.Mesh;
  ledMesh?: THREE.Mesh;
}

interface EquipmentLabelTarget {
  id: string;
  rack?: RackName;
  object: THREE.Object3D;
  offset: THREE.Vector3;
}

export interface CableColorOption {
  id: string;
  label: string;
  role: string;
  hex: number;
  css: string;
}

export const CABLE_COLORS: CableColorOption[] = [
  { id: 'blue', label: 'Cat6 Blue', role: 'General LAN / Access', hex: 0x2563eb, css: '#2563eb' },
  { id: 'cyan', label: 'Aqua Cyan', role: '802.1Q Trunk / Uplink', hex: 0x06b6d4, css: '#06b6d4' },
  { id: 'amber', label: 'Amber Gold', role: 'Workstation / Sales VLAN 20', hex: 0xf59e0b, css: '#f59e0b' },
  { id: 'green', label: 'Emerald', role: 'Default Gateway / Core', hex: 0x10b981, css: '#10b981' },
  { id: 'red', label: 'Crimson Red', role: 'Firewall / DMZ Security', hex: 0xef4444, css: '#ef4444' },
  { id: 'purple', label: 'SOC Purple', role: 'SPAN / IDS Tap Sensor', hex: 0xa855f7, css: '#a855f7' },
  { id: 'orange', label: 'Fiber Orange', role: 'SAN Storage Array', hex: 0xea580c, css: '#ea580c' },
  { id: 'slate', label: 'Stealth Slate', role: 'Out-of-Band / IPMI Mgmt', hex: 0x475569, css: '#475569' },
  { id: 'yellow', label: 'High-Vis Yellow', role: 'Restricted / Audit Zone', hex: 0xeab308, css: '#eab308' },
  { id: 'white', label: 'Polar White', role: 'Inter-Rack Backbone Tie', hex: 0xf8fafc, css: '#f8fafc' },
];

export interface RackUnitSpec {
  id: string;
  name: string;
  rack: RackName;
  slot: number;
  uHeight: number;
  y: number;
  color: number;
  canSlide: boolean;
  canTerminal: boolean;
  model: string;
  specs: string;
  isKvm?: boolean;
  driveCount?: number;
  hasDualPsu?: boolean;
}

export const ALL_RACK_UNITS: RackUnitSpec[] = [
  // --- RACK A UNITS ---
  {
    id: 'KVM1',
    name: '1U Master Rack Console (KVM Drawer)',
    rack: 'Rack A',
    slot: 1,
    uHeight: 1,
    y: 2.62,
    color: 0x0f172a,
    canSlide: true,
    canTerminal: false,
    model: 'kvm_1u',
    specs: '17" TFT 1080p Fold-Up LCD • 104-Key Chiclet Keyboard • USB/VGA Hub',
    isKvm: true,
  },
  {
    id: 'BRUSH_A',
    name: '1U Cable Management Duct',
    rack: 'Rack A',
    slot: 2,
    uHeight: 1,
    y: 2.44,
    color: 0x0f172a,
    canSlide: false,
    canTerminal: false,
    model: 'duct_1u',
    specs: 'Horizontal high-density nylon brush passthrough with strain relief',
  },
  {
    id: 'R1',
    name: 'Router R1 (Cisco 2901 ISR)',
    rack: 'Rack A',
    slot: 3,
    uHeight: 1,
    y: 2.22,
    color: 0x0284c7,
    canSlide: true,
    canTerminal: true,
    model: 'router_2port',
    specs: 'Cisco 2901 Integrated Services Router • 2x GigabitEthernet • Cisco IOS 15.1',
    hasDualPsu: true,
  },
  {
    id: 'PATCH_A',
    name: '1U 24-Port Cat6 Patch Bay',
    rack: 'Rack A',
    slot: 4,
    uHeight: 1,
    y: 2.02,
    color: 0x1e293b,
    canSlide: false,
    canTerminal: false,
    model: 'patch_24',
    specs: '24-Port RJ45 Cat6 TIA-568A/B Unshielded 110 Punchdown Bay',
  },
  {
    id: 'FIBER_A',
    name: '1U OM4 LC Duplex Fiber Enclosure',
    rack: 'Rack A',
    slot: 5,
    uHeight: 1,
    y: 1.86,
    color: 0x082f49,
    canSlide: false,
    canTerminal: false,
    model: 'fiber_1u',
    specs: '12x LC Duplex Aqua Couplers • 50/125µm Multimode 100G Trunking',
  },
  {
    id: 'S1',
    name: 'Switch S1 (Cisco Catalyst 2960)',
    rack: 'Rack A',
    slot: 6,
    uHeight: 1,
    y: 1.68,
    color: 0x334155,
    canSlide: true,
    canTerminal: true,
    model: 'switch_24',
    specs: 'Cisco Catalyst 2960-24TT • 24x 10/100 + 2x 1000BASE-T • 802.1Q Trunking',
    hasDualPsu: true,
  },
  {
    id: 'WEB1',
    name: 'Server WEB1 (PowerEdge R640)',
    rack: 'Rack A',
    slot: 7,
    uHeight: 1,
    y: 1.48,
    color: 0x1e293b,
    canSlide: true,
    canTerminal: true,
    model: 'server',
    specs: 'Dell PowerEdge R640 1U • 2x Intel Xeon Silver • 64GB DDR4 • Apache/PHP',
    driveCount: 8,
    hasDualPsu: true,
  },
  {
    id: 'HSM1',
    name: 'Hardware Security Module (HSM-100)',
    rack: 'Rack A',
    slot: 8,
    uHeight: 1,
    y: 1.32,
    color: 0x701a75,
    canSlide: true,
    canTerminal: false,
    model: 'hsm_1u',
    specs: 'FIPS 140-2 Level 4 Crypto Processor • Zeroized Tamper Grid • OLED Screen',
  },
  {
    id: 'DB1',
    name: 'Server DB1 (Database Array)',
    rack: 'Rack A',
    slot: 9,
    uHeight: 2,
    y: 1.10,
    color: 0x111827,
    canSlide: true,
    canTerminal: false,
    model: 'server_2u',
    specs: '2U Storage Server • 12x 3.84TB SAS SSD • Hardware RAID 10 • MySQL Core',
    driveCount: 12,
    hasDualPsu: true,
  },
  {
    id: 'ATS1',
    name: '1U Dual-Source Automatic Transfer Switch',
    rack: 'Rack A',
    slot: 10,
    uHeight: 1,
    y: 0.96,
    color: 0x1e1b4b,
    canSlide: false,
    canTerminal: false,
    model: 'ats_1u',
    specs: 'APC Rack ATS 1U • 16A 230V Dual IEC Inputs • 10ms Fast Relay Transfer',
  },
  {
    id: 'FW1',
    name: 'Firewall FW1 (Next-Gen Appliance)',
    rack: 'Rack A',
    slot: 11,
    uHeight: 1,
    y: 0.82,
    color: 0x991b1b,
    canSlide: true,
    canTerminal: false,
    model: 'firewall_1u',
    specs: 'Enterprise State-Inspection Firewall • Deep Packet Inspection • IPS Engine',
    hasDualPsu: true,
  },
  {
    id: 'ENV1',
    name: 'Rack Environmental & Thermal Monitor',
    rack: 'Rack A',
    slot: 12,
    uHeight: 1,
    y: 0.66,
    color: 0x064e3b,
    canSlide: false,
    canTerminal: false,
    model: 'env_1u',
    specs: 'Dual Temp & Humidity Sensors (21.4°C / 42% RH) • 320 CFM Airflow Mon',
  },
  {
    id: 'PDU1',
    name: 'Smart Rack PDU & UPS Battery',
    rack: 'Rack A',
    slot: 13,
    uHeight: 2,
    y: 0.40,
    color: 0x0f172a,
    canSlide: false,
    canTerminal: false,
    model: 'ups_2u',
    specs: 'APC Smart-UPS On-Line 3000VA • Dual Inverter • 208V/120V Pure Sine',
  },

  // --- RACK B UNITS ---
  {
    id: 'BRUSH_B',
    name: '1U Cable Management Duct B',
    rack: 'Rack B',
    slot: 1,
    uHeight: 1,
    y: 2.62,
    color: 0x0f172a,
    canSlide: false,
    canTerminal: false,
    model: 'duct_1u',
    specs: 'Rack B Top-of-rack horizontal cable management duct',
  },
  {
    id: 'R2',
    name: 'Core Router R2 (Gateway B)',
    rack: 'Rack B',
    slot: 2,
    uHeight: 1,
    y: 2.38,
    color: 0x0284c7,
    canSlide: true,
    canTerminal: false,
    model: 'router_2port',
    specs: 'Redundant Core Edge Router • Dual 10G SFP+ Uplinks • BGP Peering',
    hasDualPsu: true,
  },
  {
    id: 'PATCH_B',
    name: '1U Cat6A Shielded Patch Bay',
    rack: 'Rack B',
    slot: 3,
    uHeight: 1,
    y: 2.16,
    color: 0x1e293b,
    canSlide: false,
    canTerminal: false,
    model: 'patch_24',
    specs: '24-Port STP Shielded Cat6A Patch Panel • 10GbE Certified',
  },
  {
    id: 'S2',
    name: 'Distribution Switch S2',
    rack: 'Rack B',
    slot: 4,
    uHeight: 1,
    y: 1.94,
    color: 0x334155,
    canSlide: true,
    canTerminal: false,
    model: 'switch_24',
    specs: 'Catalyst 3850 24-Port Stackable Distribution Switch • Multigigabit',
    hasDualPsu: true,
  },
  {
    id: 'FIBER_B',
    name: '1U MPO/MTP High-Density Cassette',
    rack: 'Rack B',
    slot: 5,
    uHeight: 1,
    y: 1.76,
    color: 0x082f49,
    canSlide: false,
    canTerminal: false,
    model: 'fiber_1u',
    specs: '24-Fiber MPO to LC Breakout Module • Low Insertion Loss',
  },
  {
    id: 'SAN1',
    name: 'SAN Storage Array (Enterprise Vault)',
    rack: 'Rack B',
    slot: 6,
    uHeight: 2,
    y: 1.52,
    color: 0x1e293b,
    canSlide: true,
    canTerminal: false,
    model: 'storage_2u',
    specs: '12-Bay Fibre Channel / iSCSI SAN Storage Array • 192TB RAW',
    driveCount: 12,
    hasDualPsu: true,
  },
  {
    id: 'PATCH_48',
    name: '1U 48-Port High-Density Keystone Passthrough',
    rack: 'Rack B',
    slot: 7,
    uHeight: 1,
    y: 1.36,
    color: 0x1e293b,
    canSlide: false,
    canTerminal: false,
    model: 'patch_48',
    specs: 'Cat6A STP Shielded 48-Port Feed-Through Bay • High-Density Gold Pins',
  },
  {
    id: 'SAN_EXP',
    name: 'SAN High-Density Expansion Shelf',
    rack: 'Rack B',
    slot: 8,
    uHeight: 2,
    y: 1.20,
    color: 0x111827,
    canSlide: true,
    canTerminal: false,
    model: 'storage_2u',
    specs: '12-Bay JBOD Expansion Enclosure • 12Gb/s SAS-3 Interconnect',
    driveCount: 12,
    hasDualPsu: true,
  },
  {
    id: 'IDS1',
    name: 'Security Sensor IDS1 (Suricata/Zeek)',
    rack: 'Rack B',
    slot: 10,
    uHeight: 1,
    y: 0.94,
    color: 0x7e22ce,
    canSlide: true,
    canTerminal: false,
    model: 'sensor_1u',
    specs: 'Full-Packet Capture & Network Intrusion Detection Appliance • Tap Interface',
  },
  {
    id: 'APP2',
    name: 'Secondary Compute Node APP2',
    rack: 'Rack B',
    slot: 11,
    uHeight: 2,
    y: 0.68,
    color: 0x111827,
    canSlide: true,
    canTerminal: false,
    model: 'server_2u',
    specs: 'Kubernetes Worker Node 02 • High-Memory 128GB • Docker Container Host',
    driveCount: 8,
    hasDualPsu: true,
  },
  {
    id: 'UPS2',
    name: 'Backup Battery Array UPS2',
    rack: 'Rack B',
    slot: 13,
    uHeight: 2,
    y: 0.36,
    color: 0x0f172a,
    canSlide: false,
    canTerminal: false,
    model: 'ups_2u',
    specs: 'Redundant Power Distribution Unit • Phase Balanced • ATS Failover',
  },
];

const WORKSTATION_LAYOUT = {
  desk_1: { desk: [0.5, 0, 0.65], tower: [-0.94, 0.31, 0.28], accent: '#67e8f9' },
  desk_2: { desk: [2.16, 0, -0.82], tower: [0.94, 0.31, 0.28], accent: '#fbbf24' },
} as const;

const workstationView = (preset: keyof typeof WORKSTATION_LAYOUT) => {
  const { desk, tower } = WORKSTATION_LAYOUT[preset];
  const center = new THREE.Vector3(...desk).add(new THREE.Vector3(...tower));
  return {
    pos: center.clone().add(new THREE.Vector3(Math.sign(-tower[0]) * 0.64, 0.82, 1.85)),
    lookAt: center.add(new THREE.Vector3(0, 0.1, 0.2)),
  };
};

/** Key for a cable. Uses '|' because device ids such as "PC-B" contain '-'. */
const linkKeyOf = (a: string, b: string) => `${a}|${b}`;

/** True if the port id names this interface, e.g. portIs('S1:GigabitEthernet0/1', 'GigabitEthernet0/1'). */
const portIs = (portId: string, ifName: string) => portId.endsWith(`:${ifName}`);

export const ServerRoom3D: React.FC<ServerRoom3DProps> = ({
  active,
  onUnavailable,
  sim,
  scenarioId,
  simRevision,
  onOpenTerminal,
  selectedPort,
  onSelectPort,
  onOpenThreatMap,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  // Latest render's state and handlers, read by the long-lived Three.js loop and
  // event listeners so the scene doesn't have to be rebuilt on every state change.
  const liveRef = useRef<any>(null);

  // Interaction state
  const [hoveredPort, setHoveredPort] = useState<string | null>(null);
  const [hoveredDevice, setHoveredDevice] = useState<string | null>(null);
  const [hoveredProp, setHoveredProp] = useState<{ label: string; hint: string } | null>(null);
  const [activePropModal, setActivePropModal] = useState<RoomPropModalKind | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('R1');
  const [slidOutUnitIds, setSlidOutUnitIds] = useState<string[]>(['WEB1']); // WEB1 slid out slightly by default
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Advanced Server Chassis Animations State
  const [ejectedDrives, setEjectedDrives] = useState<Record<string, number[]>>({ WEB1: [2] }); // Drive 2 ejected on WEB1 by default
  const [ejectedPsus, setEjectedPsus] = useState<Record<string, number[]>>({}); // Dual hot-swap PSUs
  const [lidOpenUnits, setLidOpenUnits] = useState<string[]>(['WEB1']); // WEB1 lid open by default to show interior
  const [powerOffUnits, setPowerOffUnits] = useState<string[]>([]);
  const [isTurboFan, setIsTurboFan] = useState<boolean>(false);
  const [isKvmFoldedUp, setIsKvmFoldedUp] = useState<boolean>(true); // KVM monitor upright when slid
  const [explodedSeparation, setExplodedSeparation] = useState<number>(0); // 0 = flush, 1 = fully exploded layers

  // Cable Customization & Inspection State
  const [activeCableColor, setActiveCableColor] = useState<string>('#2563eb');
  const [customCableColors, setCustomCableColors] = useState<Record<string, number>>({});
  const [customCableTension, setCustomCableTension] = useState<number>(0.28); // Catenary sag multiplier
  const [isSignalPulseActive, setIsSignalPulseActive] = useState<boolean>(true);
  const [showCableCombs, setShowCableCombs] = useState<boolean>(true); // Velcro bundle comb ties
  const [selectedCableKey, setSelectedCableKey] = useState<string | null>(null);
  const [customHexInput, setCustomHexInput] = useState<string>('#00e5ff');

  // UI Dock & Camera state (default to First-Person walking in the lab)
  const [isDockCollapsed, setIsDockCollapsed] = useState(true);
  const [activeDockTab, setActiveDockTab] = useState<'cables' | 'chassis' | 'catalog' | 'cameras'>('chassis');
  const [cameraStyle, setCameraStyle] = useState<CameraViewStyle>('firstPerson');
  const [cameraPreset, setActiveCameraPreset] = useState<string>('firstPerson');
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [focusedEquipmentId, setFocusedEquipmentId] = useState('');
  const inspectedRack = cameraPreset === 'rack_a' ? 'Rack A' : cameraPreset === 'rack_b' ? 'Rack B' : null;
  const primaryWorkstationId = sim.devices.has('SOC-PC') ? 'SOC-PC' : sim.devices.has('PC-1') ? 'PC-1' : 'PC-A';
  const hasSecondWorkstation = sim.devices.has('PC-B');
  const focusedWorkstationId = cameraPreset === 'desk_1'
    ? primaryWorkstationId
    : cameraPreset === 'desk_2' && hasSecondWorkstation ? 'PC-B' : null;
  const touchDirections = useRef(new Map<number, string>());
  const stopTouchMovement = (event: React.PointerEvent<HTMLButtonElement>) => {
    touchDirections.current.delete(event.pointerId);
  };
  const [areEquipmentLabelsVisible, setAreEquipmentLabelsVisible] = useState(false);
  const [isDiagnosticMode, setIsDiagnosticMode] = useState(false);
  const [selectedRack, setSelectedRack] = useState<'Rack A' | 'Rack B'>('Rack A');
  const equipmentLabelsVisibleRef = useRef(false);
  const equipmentLabelTargetsRef = useRef<Map<string, EquipmentLabelTarget>>(new Map());
  const equipmentLabelElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  // Human-scale walking, head-twist, and arm-reach imperative state
  const walkStateRef = useRef(createLabWalkState(DEFAULT_WALK_SPAWN));
  const snapPendingRef = useRef(true);

  // Three.js instances refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const portMarkersRef = useRef<PortMarker[]>([]);
  const cableMeshesRef = useRef<Array<{ mesh: THREE.Mesh; linkKey: string; curve: THREE.CatmullRomCurve3 }>>([]);
  const diagnosticGlowMeshesRef = useRef<THREE.Mesh[]>([]);
  const diagnosticHaloMaterialsRef = useRef<Array<{ mat: THREE.MeshBasicMaterial; baseOpacity: number; phase: number }>>([]);
  const rackFrameMeshesRef = useRef<Map<'Rack A' | 'Rack B', THREE.Mesh[]>>(new Map());
  const rackHighlightGroupsRef = useRef<Map<'Rack A' | 'Rack B', { group: THREE.Group; mats: THREE.MeshBasicMaterial[] }>>(new Map());
  const cableCombsRef = useRef<THREE.Mesh[]>([]);
  const pulseSpheresRef = useRef<Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; progress: number; speed: number }>>([]);
  const unitGroupsRef = useRef<
    Map<
      string,
      {
        group: THREE.Group;
        zBase: number;
        targetZ: number;
        fans: THREE.Mesh[];
        leds: THREE.Mesh[];
        drives: Array<{ mesh: THREE.Mesh; baseZ: number; driveIdx: number }>;
        psus: Array<{ mesh: THREE.Mesh; baseZ: number; psuIdx: number; led: THREE.Mesh }>;
        lidMesh?: THREE.Mesh;
        kvmScreenGroup?: THREE.Group;
        subLayers?: Array<{ mesh: THREE.Object3D; baseY: number; explodeMult: number }>;
        powerLeds: THREE.Mesh[];
      }
    >
  >(new Map());
  const clickableMeshesRef = useRef<Array<{ id: string; mesh: THREE.Mesh; type: 'device' | 'rackUnit' | 'cable' | 'drive' | 'powerBtn' | 'psu'; meta?: any }>>([]);

  // Camera animation target (used in Orbit mode)
  const [initialCameraTarget] = useState(roomOverview);
  const cameraTargetRef = useRef(initialCameraTarget);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const releasePointerLock = useCallback(() => {
    if (typeof document !== 'undefined' && document.pointerLockElement === mountRef.current) {
      document.exitPointerLock?.();
    }
  }, []);

  const togglePointerLock = useCallback(() => {
    const container = mountRef.current;
    if (!container || cameraStyle === 'orbit') return;
    sounds.playKeyClick();
    if (document.pointerLockElement === container) {
      document.exitPointerLock?.();
    } else {
      try {
        const result = container.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Ignore if browser/iframe disallows pointer lock
      }
    }
  }, [cameraStyle]);

  // Keep in-hand patch plug synced with selected port & chosen jacket color
  useEffect(() => {
    const reach = walkStateRef.current.reach;
    reach.holdingCable = Boolean(selectedPort);
    const activeHex = CABLE_COLORS.find((c) => c.css === activeCableColor)?.hex ?? 0x2563eb;
    reach.cableColorHex = activeHex;
  }, [selectedPort, activeCableColor]);

  // Exit pointer lock cleanly if a prop modal opens
  useEffect(() => {
    if (activePropModal) releasePointerLock();
  }, [activePropModal, releasePointerLock]);

  const reachTowardUnit = useCallback((unitId: string) => {
    const unitData = unitGroupsRef.current.get(unitId);
    if (unitData) {
      const worldPos = new THREE.Vector3();
      unitData.group.getWorldPosition(worldPos);
      triggerArmReach(walkStateRef.current, { worldTarget: worldPos, duration: 0.72 });
    } else {
      triggerArmReach(walkStateRef.current, { duration: 0.65 });
    }
  }, []);

  const setViewingStyle = (style: CameraViewStyle) => {
    sounds.playKeyClick();
    setCameraStyle(style);
    setFocusedEquipmentId('');
    setActiveCameraPreset(style === 'orbit' ? 'overview' : style);
    if (liveRef.current) liveRef.current.cameraStyle = style;
    snapPendingRef.current = true;

    if (style === 'orbit') {
      releasePointerLock();
      cameraTargetRef.current = roomOverview();
    }
  };

  // Camera view preset handler — snaps immediately into view.
  const setCameraPreset = (preset: LabStationPreset) => {
    sounds.playKeyClick();
    setFocusedEquipmentId('');
    snapPendingRef.current = true;

    if (preset === 'overview') {
      releasePointerLock();
      setCameraStyle('orbit');
      setActiveCameraPreset('overview');
      if (liveRef.current) liveRef.current.cameraStyle = 'orbit';
      cameraTargetRef.current = roomOverview();
      return;
    }

    const nextRack: RackName = preset === 'rack_a' ? 'Rack A' : preset === 'rack_b' ? 'Rack B' : selectedRack;
    if (preset === 'rack_a' || preset === 'rack_b') {
      setSelectedRack(nextRack);
    }
    setActiveCameraPreset(preset);

    // Stay in First/Third Person and snap the technician cleanly right in front of the station.
    if (cameraStyle !== 'orbit') {
      snapWalkState(
        walkStateRef.current,
        getWalkStationSnap(preset, { selectedRack: nextRack, hasSecondWorkstation }),
      );
      return;
    }

    // Orbit mode: snap studio camera directly to the station vantage.
    if (preset === 'rack_a' || preset === 'rack_b') {
      cameraTargetRef.current = frontRackView(nextRack);
    } else if (preset === 'rear') {
      cameraTargetRef.current = rearRackView(nextRack);
    } else if (preset === 'kvm') {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(-1.4, 2.75, 0.95),
        lookAt: new THREE.Vector3(-1.8, 2.62, 0.45),
      };
    } else if (preset === 'desk_1' || preset === 'desk_2') {
      cameraTargetRef.current = workstationView(preset);
    } else if (preset === 'soc') {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(0, 2.2, 1.8),
        lookAt: new THREE.Vector3(0, 2.2, -2.9),
      };
    }
  };

  const focusRackEquipment = (rack: RackName, unitId: string) => {
    const unit = ALL_RACK_UNITS.find((item) => item.rack === rack && item.id === unitId);
    sounds.playKeyClick();
    setFocusedEquipmentId(unit?.id ?? '');
    if (unit) setSelectedUnitId(unit.id);
    snapPendingRef.current = true;

    if (cameraStyle !== 'orbit') {
      const preset: LabStationPreset = rack === 'Rack A' ? 'rack_a' : 'rack_b';
      snapWalkState(
        walkStateRef.current,
        getWalkStationSnap(preset, {
          selectedRack: rack,
          hasSecondWorkstation,
          unitRack: unit ? rack : undefined,
          unitY: unit?.y,
        }),
      );
      return;
    }

    cameraTargetRef.current = unit ? rackUnitView(rack, unit.y) : frontRackView(rack);
  };

  // Toggle sliding out an equipment chassis
  const toggleSlideChassis = (unitId: string) => {
    sounds.playRailSlide();
    reachTowardUnit(unitId);
    setSlidOutUnitIds((prev) => {
      const isOut = prev.includes(unitId);
      const next = isOut ? prev.filter((id) => id !== unitId) : [...prev, unitId];
      showToast(isOut ? `Retracted ${unitId} into rack rails.` : `Slid out ${unitId} chassis on telescopic rails.`);
      return next;
    });
  };

  // Toggle Chassis Top Lid / Cover
  const toggleLid = (unitId: string) => {
    sounds.playLatchClick();
    reachTowardUnit(unitId);
    setLidOpenUnits((prev) => {
      const isOpen = prev.includes(unitId);
      const next = isOpen ? prev.filter((id) => id !== unitId) : [...prev, unitId];
      showToast(isOpen ? `Attached top cover lid to ${unitId}.` : `Removed top lid from ${unitId} (motherboard exposed).`);
      return next;
    });
  };

  // Toggle Power State of Chassis
  const toggleChassisPower = (unitId: string) => {
    sounds.playSwitchClick();
    reachTowardUnit(unitId);
    setPowerOffUnits((prev) => {
      const isOff = prev.includes(unitId);
      const next = isOff ? prev.filter((id) => id !== unitId) : [...prev, unitId];
      showToast(isOff ? `Powering UP ${unitId} (POST boot sequence initiated).` : `Powering DOWN ${unitId} (Standby mode).`);
      return next;
    });
  };

  // Toggle Hot-Swap Drive Tray Ejection
  const toggleDriveEject = (unitId: string, driveIdx: number) => {
    sounds.playLatchClick();
    reachTowardUnit(unitId);
    setEjectedDrives((prev) => {
      const currentList = prev[unitId] || [];
      const isEjected = currentList.includes(driveIdx);
      const updatedList = isEjected ? currentList.filter((i) => i !== driveIdx) : [...currentList, driveIdx];
      showToast(
        isEjected
          ? `Latched SAS Drive #${driveIdx + 1} into ${unitId} backplane.`
          : `⚠️ Unlatched & ejected SAS Drive #${driveIdx + 1} from ${unitId} tray.`
      );
      return { ...prev, [unitId]: updatedList };
    });
  };

  // Toggle Hot-Swap Redundant Power Supply (PSU) Ejection
  const togglePsuEject = (unitId: string, psuIdx: number) => {
    sounds.playLatchClick();
    reachTowardUnit(unitId);
    setEjectedPsus((prev) => {
      const currentList = prev[unitId] || [];
      const isEjected = currentList.includes(psuIdx);
      const updatedList = isEjected ? currentList.filter((i) => i !== psuIdx) : [...currentList, psuIdx];
      const psuNum = psuIdx + 1;
      if (isEjected) {
        showToast(`Latched hot-swap PSU #${psuNum} into ${unitId} rear bay (AC input online).`);
      } else {
        if (updatedList.length === 1) {
          showToast(`⚠️ Unlatched PSU #${psuNum} from ${unitId}. Redundancy degraded: running on single PSU.`);
        } else if (updatedList.length >= 2) {
          showToast(`❌ Unlatched both PSUs from ${unitId}! Total AC loss: server unpowered.`);
        }
      }
      return { ...prev, [unitId]: updatedList };
    });
  };

  // Re-sync cables and LEDs when state changes
  const updateCablesAndLeds = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    // 1. Remove old cable meshes, diagnostic neon glow meshes, pulse spheres, and cable combs
    for (const item of cableMeshesRef.current) {
      scene.remove(item.mesh);
      item.mesh.geometry.dispose();
      if (Array.isArray(item.mesh.material)) {
        item.mesh.material.forEach((m) => m.dispose());
      } else {
        item.mesh.material.dispose();
      }
    }
    cableMeshesRef.current = [];

    for (const glowMesh of diagnosticGlowMeshesRef.current) {
      scene.remove(glowMesh);
      glowMesh.geometry.dispose();
      if (Array.isArray(glowMesh.material)) {
        glowMesh.material.forEach((m) => m.dispose());
      } else {
        glowMesh.material.dispose();
      }
    }
    diagnosticGlowMeshesRef.current = [];
    diagnosticHaloMaterialsRef.current = [];

    for (const comb of cableCombsRef.current) {
      scene.remove(comb);
      comb.geometry.dispose();
      (comb.material as THREE.Material).dispose();
    }
    cableCombsRef.current = [];

    for (const p of pulseSpheresRef.current) {
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
    pulseSpheresRef.current = [];

    // Filter clickable meshes to drop previous cables
    clickableMeshesRef.current = clickableMeshesRef.current.filter((c) => c.type !== 'cable');

    // Helper to resolve which rack a device belongs to
    const getDeviceRack = (devId: string): 'Rack A' | 'Rack B' | null => {
      const simDev = sim.devices.get(devId);
      if (simDev?.rack === 'Rack A' || simDev?.rack === 'Rack B') return simDev.rack;
      const spec = ALL_RACK_UNITS.find((u) => u.id === devId);
      return spec ? spec.rack : null;
    };

    // 2. Build cables for each active link
    let pathIndex = 0;
    for (const link of sim.links) {
      const markerA = portMarkersRef.current.find((p) => p.portId === link.a);
      const markerB = portMarkersRef.current.find((p) => p.portId === link.b);
      if (!markerA || !markerB) continue;

      const pA = markerA.position.clone();
      const pB = markerB.position.clone();
      const exitA = markerA.cableExit;
      const exitB = markerB.cableExit;

      // Leave the face of a tower before bending toward the other port.
      const midPoint = (exitA ?? pA).clone().lerp(exitB ?? pB, 0.5);
      const dist = pA.distanceTo(pB);
      midPoint.y -= Math.min(0.85, dist * customCableTension);
      if (exitA || exitB) midPoint.y = Math.max(0.08, midPoint.y);

      const curve = new THREE.CatmullRomCurve3([
        pA, ...(exitA ? [exitA] : []), midPoint, ...(exitB ? [exitB] : []), pB,
      ]);
      const linkKey = linkKeyOf(link.a, link.b);
      const revKey = linkKeyOf(link.b, link.a);
      const isSelectedCable = selectedCableKey === linkKey || selectedCableKey === revKey;

      const [devAId, ifAName] = link.a.split(':');
      const [devBId, ifBName] = link.b.split(':');
      const rackA = getDeviceRack(devAId);
      const rackB = getDeviceRack(devBId);
      const touchesSelectedRack = rackA === selectedRack || rackB === selectedRack;
      const ifA = sim.devices.get(devAId)?.getInterface(ifAName);
      const ifB = sim.devices.get(devBId)?.getInterface(ifBName);
      const isLinkActive = Boolean(ifA?.operUp && ifB?.operUp);

      // Determine cable color: check custom color, then default role
      let cableHex = customCableColors[linkKey] || customCableColors[revKey];

      if (!cableHex) {
        if (portIs(link.a, 'GigabitEthernet0/1') || portIs(link.b, 'GigabitEthernet0/1')) {
          cableHex = 0x06b6d4; // aqua for trunk
        } else if (link.a.includes('PC-B') || link.b.includes('PC-B')) {
          cableHex = 0xf59e0b; // amber for PC-B
        } else if (link.a.includes('PC-A') || link.b.includes('PC-A') || link.a.includes('SOC') || link.b.includes('SOC')) {
          cableHex = 0x2563eb; // blue for PC-A
        } else {
          cableHex = 0x10b981; // green
        }
      }

      if (isDiagnosticMode) {
        if (touchesSelectedRack && isLinkActive) {
          // Glowing Neon Active Path: bright core + additive dual-layer neon aura + endpoint rings
          const isTrunk = portIs(link.a, 'GigabitEthernet0/1') || portIs(link.b, 'GigabitEthernet0/1');
          const neonHex = isTrunk ? 0x00f5ff : 0x00ff9d;

          const coreGeo = new THREE.TubeGeometry(curve, 44, 0.023, 10, false);
          const coreMat = new THREE.MeshBasicMaterial({
            color: neonHex,
            toneMapped: false,
          });
          const cableMesh = new THREE.Mesh(coreGeo, coreMat);
          scene.add(cableMesh);
          cableMeshesRef.current.push({ mesh: cableMesh, linkKey, curve });
          clickableMeshesRef.current.push({
            id: linkKey,
            mesh: cableMesh,
            type: 'cable',
            meta: { link, hex: neonHex },
          });

          // Inner Neon Glow Sheath
          const innerGlowGeo = new THREE.TubeGeometry(curve, 44, 0.044, 10, false);
          const innerGlowMat = new THREE.MeshBasicMaterial({
            color: neonHex,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          });
          const innerGlowMesh = new THREE.Mesh(innerGlowGeo, innerGlowMat);
          scene.add(innerGlowMesh);
          diagnosticGlowMeshesRef.current.push(innerGlowMesh);
          diagnosticHaloMaterialsRef.current.push({
            mat: innerGlowMat,
            baseOpacity: 0.42,
            phase: pathIndex * 0.9,
          });

          // Outer Soft Neon Halo Sheath
          const outerGlowGeo = new THREE.TubeGeometry(curve, 44, 0.076, 10, false);
          const outerGlowMat = new THREE.MeshBasicMaterial({
            color: neonHex,
            transparent: true,
            opacity: 0.16,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          });
          const outerGlowMesh = new THREE.Mesh(outerGlowGeo, outerGlowMat);
          scene.add(outerGlowMesh);
          diagnosticGlowMeshesRef.current.push(outerGlowMesh);
          diagnosticHaloMaterialsRef.current.push({
            mat: outerGlowMat,
            baseOpacity: 0.16,
            phase: pathIndex * 0.9,
          });

          // Glowing Endpoint Halos
          for (const endPos of [pA, pB]) {
            const nodeGeo = new THREE.SphereGeometry(0.036, 12, 12);
            const nodeMat = new THREE.MeshBasicMaterial({
              color: neonHex,
              transparent: true,
              opacity: 0.55,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              toneMapped: false,
            });
            const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
            nodeMesh.position.copy(endPos);
            scene.add(nodeMesh);
            diagnosticGlowMeshesRef.current.push(nodeMesh);
            diagnosticHaloMaterialsRef.current.push({
              mat: nodeMat,
              baseOpacity: 0.55,
              phase: pathIndex * 0.9,
            });
          }

          // High-visibility fast neon tracer pulses along active path
          for (let k = 0; k < 2; k++) {
            const pulseGeo = new THREE.SphereGeometry(0.034, 10, 10);
            const pulseMat = new THREE.MeshBasicMaterial({
              color: 0xffffff,
              transparent: true,
              opacity: 0.95,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              toneMapped: false,
            });
            const pulseSphere = new THREE.Mesh(pulseGeo, pulseMat);
            scene.add(pulseSphere);
            pulseSpheresRef.current.push({
              mesh: pulseSphere,
              curve,
              progress: (k * 0.5 + pathIndex * 0.17) % 1.0,
              speed: 0.65 + (pathIndex % 3) * 0.12,
            });
          }
          pathIndex++;
        } else if (touchesSelectedRack && !isLinkActive) {
          // Connected to selected rack, but link is down / shutdown -> amber diagnostic fault glow
          const faultHex = 0xff7b00;
          const coreGeo = new THREE.TubeGeometry(curve, 38, 0.021, 8, false);
          const coreMat = new THREE.MeshBasicMaterial({
            color: faultHex,
            toneMapped: false,
          });
          const cableMesh = new THREE.Mesh(coreGeo, coreMat);
          scene.add(cableMesh);
          cableMeshesRef.current.push({ mesh: cableMesh, linkKey, curve });
          clickableMeshesRef.current.push({
            id: linkKey,
            mesh: cableMesh,
            type: 'cable',
            meta: { link, hex: faultHex },
          });

          const warnGlowGeo = new THREE.TubeGeometry(curve, 38, 0.044, 8, false);
          const warnGlowMat = new THREE.MeshBasicMaterial({
            color: 0xff4500,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          });
          const warnGlowMesh = new THREE.Mesh(warnGlowGeo, warnGlowMat);
          scene.add(warnGlowMesh);
          diagnosticGlowMeshesRef.current.push(warnGlowMesh);
          diagnosticHaloMaterialsRef.current.push({
            mat: warnGlowMat,
            baseOpacity: 0.25,
            phase: pathIndex * 1.3,
          });
          pathIndex++;
        } else {
          // Unrelated rack/desk cable -> dimmed ghost slate
          const dimGeo = new THREE.TubeGeometry(curve, 32, 0.015, 8, false);
          const dimMat = new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            transparent: true,
            opacity: 0.25,
            roughness: 0.85,
            metalness: 0.1,
          });
          const cableMesh = new THREE.Mesh(dimGeo, dimMat);
          scene.add(cableMesh);
          cableMeshesRef.current.push({ mesh: cableMesh, linkKey, curve });
          clickableMeshesRef.current.push({
            id: linkKey,
            mesh: cableMesh,
            type: 'cable',
            meta: { link, hex: 0x1e293b },
          });
        }
      } else {
        const tubeGeo = new THREE.TubeGeometry(curve, 38, isSelectedCable ? 0.026 : 0.019, 8, false);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: cableHex,
          roughness: isSelectedCable ? 0.2 : 0.35,
          metalness: isSelectedCable ? 0.4 : 0.2,
          emissive: isSelectedCable ? cableHex : 0x000000,
          emissiveIntensity: isSelectedCable ? 0.35 : 0,
        });

        const cableMesh = new THREE.Mesh(tubeGeo, tubeMat);
        cableMesh.castShadow = true;
        scene.add(cableMesh);
        cableMeshesRef.current.push({ mesh: cableMesh, linkKey, curve });

        // Add to clickable raycaster
        clickableMeshesRef.current.push({
          id: linkKey,
          mesh: cableMesh,
          type: 'cable',
          meta: { link, hex: cableHex },
        });

        // Add Velcro Cable Management Combs along the span if enabled
        if (showCableCombs) {
          const combGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.038, 12);
          const combMat = new THREE.MeshStandardMaterial({
            color: 0x0284c7, // Velcro strap with cyan accent
            metalness: 0.3,
            roughness: 0.8,
          });
          for (const t of [0.32, 0.68]) {
            const pt = curve.getPointAt(t);
            const tangent = curve.getTangentAt(t);
            const comb = new THREE.Mesh(combGeo, combMat);
            comb.position.copy(pt);
            comb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
            scene.add(comb);
            cableCombsRef.current.push(comb);
          }
        }

        // Add signal pulse sphere if enabled
        if (isSignalPulseActive) {
          const pulseGeo = new THREE.SphereGeometry(0.026, 8, 8);
          const pulseMat = new THREE.MeshBasicMaterial({
            color: isSelectedCable ? 0xffffff : 0x7dd3fc,
          });
          const pulseSphere = new THREE.Mesh(pulseGeo, pulseMat);
          scene.add(pulseSphere);
          pulseSpheresRef.current.push({
            mesh: pulseSphere,
            curve,
            progress: Math.random(),
            speed: 0.35 + Math.random() * 0.2,
          });
        }
      }
    }

    // 3. Update Port LED colors
    for (const marker of portMarkersRef.current) {
      if (!marker.ledMesh) continue;

      const [devId, ifName] = marker.portId.split(':');
      const dev = sim.devices.get(devId);
      const iface = dev?.getInterface(ifName);
      const ledMat = marker.ledMesh.material as THREE.MeshStandardMaterial;

      if (marker.isReserved) {
        ledMat.color.setHex(0xeab308);
        ledMat.emissive.setHex(0x713f12);
      } else if (!iface?.peer) {
        ledMat.color.setHex(0x1e293b);
        ledMat.emissive.setHex(0x000000);
      } else if (!iface.adminUp) {
        ledMat.color.setHex(0xf59e0b);
        ledMat.emissive.setHex(0xd97706);
      } else if (iface.operUp) {
        ledMat.color.setHex(0x22c55e);
        ledMat.emissive.setHex(0x16a34a);
      } else {
        ledMat.color.setHex(0xf59e0b);
        ledMat.emissive.setHex(0xb45309);
      }
    }
  }, [
    sim,
    customCableColors,
    customCableTension,
    isSignalPulseActive,
    showCableCombs,
    selectedCableKey,
    isDiagnosticMode,
    selectedRack,
  ]);

  useEffect(() => {
    updateCablesAndLeds();
  }, [
    sim.links,
    simRevision,
    customCableColors,
    customCableTension,
    isSignalPulseActive,
    showCableCombs,
    selectedCableKey,
    isDiagnosticMode,
    selectedRack,
    updateCablesAndLeds,
  ]);

  // Recolor all cables to a selected palette
  const handleRecolorAllCables = (hex: number) => {
    sounds.playKeyClick();
    const updated: Record<string, number> = {};
    for (const link of sim.links) {
      updated[linkKeyOf(link.a, link.b)] = hex;
    }
    setCustomCableColors(updated);
    showToast('Applied color to all Cat6 network cables in the room.');
  };

  // Quick-Apply Cable Preset Profiles
  const handleApplyCablePreset = (presetId: 'vlan_standard' | 'datacenter_fabric' | 'san_storage' | 'high_contrast') => {
    sounds.playSuccessBeep();
    const updated: Record<string, number> = {};
    for (const link of sim.links) {
      const key = linkKeyOf(link.a, link.b);
      const either = (ifName: string) => portIs(link.a, ifName) || portIs(link.b, ifName);

      if (presetId === 'vlan_standard') {
        if (either('GigabitEthernet0/1')) {
          updated[key] = 0x06b6d4; // Aqua for 802.1Q Trunk
        } else if (link.a.includes('PC-B') || link.b.includes('PC-B') || either('FastEthernet0/2')) {
          updated[key] = 0xf59e0b; // Amber for Sales VLAN 20
        } else if (link.a.includes('PC-A') || link.b.includes('PC-A') || either('FastEthernet0/1')) {
          updated[key] = 0x2563eb; // Blue for Accounting VLAN 10
        } else if (link.a.includes('WEB') || link.b.includes('WEB')) {
          updated[key] = 0x10b981; // Emerald for Production Web Server
        } else {
          updated[key] = 0x2563eb;
        }
      } else if (presetId === 'datacenter_fabric') {
        if (either('GigabitEthernet0/1') || either('GigabitEthernet0/0')) {
          updated[key] = 0x00e5ff; // Electric Cyan
        } else if (link.a.includes('PC') || link.b.includes('PC')) {
          updated[key] = 0x1d4ed8; // Deep Blue Host Access
        } else if (link.a.includes('SAN') || link.b.includes('SAN') || link.a.includes('DB') || link.b.includes('DB')) {
          updated[key] = 0xea580c; // Tangerine Storage
        } else {
          updated[key] = 0x475569; // Stealth Slate
        }
      } else if (presetId === 'san_storage') {
        if (link.a.includes('SAN') || link.b.includes('SAN') || link.a.includes('DB') || link.b.includes('DB')) {
          updated[key] = 0xea580c; // Fiber Orange SAN
        } else if (either('GigabitEthernet0/1')) {
          updated[key] = 0x06b6d4; // Aqua
        } else {
          updated[key] = 0xf59e0b; // Amber LAN
        }
      } else if (presetId === 'high_contrast') {
        if (either('GigabitEthernet0/1')) {
          updated[key] = 0xf8fafc; // Polar White
        } else if (link.a.includes('PC-B') || link.b.includes('PC-B')) {
          updated[key] = 0xeab308; // High-Vis Yellow
        } else if (link.a.includes('PC-A') || link.b.includes('PC-A')) {
          updated[key] = 0x06b6d4; // Cyan
        } else {
          updated[key] = 0xef4444; // Crimson
        }
      }
    }
    setCustomCableColors(updated);
    showToast(`Applied "${presetId.replace('_', ' ').toUpperCase()}" cable bundle styling profile.`);
  };

  // TIA-606-C Standards Cable Auto-Color
  const handleApplyTiaStandards = () => {
    handleApplyCablePreset('vlan_standard');
  };

  // Color specific selected cable
  const handleColorSelectedCable = (hex: number) => {
    if (!selectedCableKey) return;
    sounds.playKeyClick();
    setCustomCableColors((prev) => ({
      ...prev,
      [selectedCableKey]: hex,
    }));
    showToast(`Updated color for cable ${selectedCableKey}`);
  };

  // Main Three.js Scene Setup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;

    // Scene with a command-wall backdrop and smooth depth fog.
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060911);
    scene.fog = new THREE.FogExp2(0x060911, 0.075);
    sceneRef.current = scene;

    const terminalBackdrop = new THREE.TextureLoader().load(
      '/terminal-command-wall.png',
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        scene.background = texture;
        scene.backgroundIntensity = 0.42;
      }
    );

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
    const frameRoom = (w: number, h: number) => {
      camera.aspect = w / h;
      if (camera.aspect < 1) {
        camera.setViewOffset(w, h, 0, -h * PORTRAIT_ROOM_SHIFT, w, h);
      } else {
        camera.clearViewOffset();
      }
    };
    const targetFov = () => {
      const { cameraStyle, cameraPreset, focusedEquipmentId } = liveRef.current;
      if (cameraStyle === 'firstPerson') return 68;
      if (cameraStyle === 'thirdPerson') return 52;
      return roomOrbitFov(camera.aspect, cameraPreset, focusedEquipmentId);
    };
    frameRoom(width, height);
    if (!hasSecondWorkstation && liveRef.current.cameraPreset === 'desk_2') {
      cameraTargetRef.current = roomOverview();
      snapWalkState(walkStateRef.current, DEFAULT_WALK_SPAWN);
      setActiveCameraPreset(liveRef.current.cameraStyle === 'orbit' ? 'overview' : liveRef.current.cameraStyle);
    }
    camera.fov = targetFov();
    camera.updateProjectionMatrix();
    scene.add(camera);
    const initWalk = walkStateRef.current;
    if ((liveRef.current?.cameraStyle ?? 'firstPerson') === 'orbit') {
      camera.position.copy(cameraTargetRef.current.pos);
      camera.lookAt(cameraTargetRef.current.lookAt);
    } else {
      const initYaw = initWalk.bodyYaw + initWalk.headYawOffset;
      const initCos = Math.cos(initWalk.headPitch);
      camera.position.set(initWalk.x, WALK_CONSTANTS.EYE_HEIGHT, initWalk.z);
      camera.lookAt(
        initWalk.x + Math.sin(initYaw) * initCos,
        WALK_CONSTANTS.EYE_HEIGHT + Math.sin(initWalk.headPitch),
        initWalk.z - Math.cos(initYaw) * initCos,
      );
    }
    snapPendingRef.current = true;
    cameraRef.current = camera;

    // WebGL Renderer
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      terminalBackdrop.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      onUnavailable();
      return;
    }
    renderer.domElement.addEventListener('webglcontextlost', onUnavailable);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Subtle procedural studio environment for metallic and ceramic surface highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Articulated human technician rig (1P outstretching arms + 3P head-twist/walking avatar) & room colliders.
    const pressedKeys = new Set<string>();
    const labColliders = getLabColliders(hasSecondWorkstation);
    const technicianRig = createTechnicianRig();
    scene.add(technicianRig.thirdPersonGroup);
    camera.add(technicianRig.firstPersonGroup);

    // Lighting Rig (Key, Fill, Rim)
    const ambientLight = new THREE.AmbientLight(0x2a3648, 1.6);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 1.3);
    scene.add(hemiLight);

    // Ceiling Key Lights
    const ceilingKeyLight = new THREE.PointLight(0xe0f2fe, 3.2, 16);
    ceilingKeyLight.position.set(-1.8, 3.5, 0.2);
    ceilingKeyLight.castShadow = true;
    scene.add(ceilingKeyLight);

    const ceilingKeyLightB = new THREE.PointLight(0xbae6fd, 2.6, 16);
    ceilingKeyLightB.position.set(RACK_LAYOUT['Rack B'].x, 3.5, RACK_LAYOUT['Rack B'].z + 0.2);
    ceilingKeyLightB.castShadow = true;
    scene.add(ceilingKeyLightB);

    const ceilingFillLight = new THREE.PointLight(0x93c5fd, 2.2, 16);
    ceilingFillLight.position.set(1.5, 3.4, 0);
    scene.add(ceilingFillLight);

    // Wall Display Glow
    const socWallGlow = new THREE.PointLight(0x0284c7, 3.8, 8);
    socWallGlow.position.set(0, 2.4, -2.85);
    scene.add(socWallGlow);

    // Warm Human Workspace Accent Lights (desk lamp & coffee break station)
    const deskLampLight = new THREE.PointLight(0xffcf96, 1.9, 4.2, 1.6);
    deskLampLight.position.set(0.06, 1.18, 0.48);
    scene.add(deskLampLight);

    const breakAreaLight = new THREE.PointLight(0xffd7a8, 1.35, 5.2, 1.5);
    breakAreaLight.position.set(3.25, 1.85, 0.92);
    scene.add(breakAreaLight);

    const whiteboardFillLight = new THREE.PointLight(0xe2e8f0, 1.15, 5.0, 1.5);
    whiteboardFillLight.position.set(-3.7, 2.2, 0.15);
    scene.add(whiteboardFillLight);

    // --- ENVIRONMENT ARCHITECTURE ---
    // Floor Tiles with reflective finish
    const floorGeo = new THREE.PlaneGeometry(16, 16);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b1120,
      roughness: 0.28,
      metalness: 0.65,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Floor raised server-room grid lines
    const grid = new THREE.GridHelper(16, 32, 0x1e293b, 0x0f172a);
    grid.position.y = 0.005;
    scene.add(grid);

    // Back & Side Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x080d18, roughness: 0.85 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 5, 0.2), wallMat);
    backWall.position.set(0, 2.5, -3.2);
    scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5, 16), wallMat);
    leftWall.position.set(-5.0, 2.5, 0);
    scene.add(leftWall);

    // Ceiling
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ color: 0x05070d, roughness: 0.9 }));
    ceiling.position.y = 4.2;
    ceiling.rotation.x = Math.PI / 2;
    scene.add(ceiling);

    // Recessed Fluorescent Panels
    for (const zPos of [-1.6, 0.2, 1.8]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 2.0), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      panel.position.set(-1.8, 4.18, zPos);
      scene.add(panel);

      const panel2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 2.0), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      panel2.position.set(1.5, 4.18, zPos);
      scene.add(panel2);
    }

    const roomProps = createRoomProps({
      hasSecondWorkstation,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    scene.add(roomProps.group);

    // Wall SOC Threat Screen Frame
    const socFrame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.0, 0.1), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8 }));
    socFrame.position.set(0, 2.4, -3.08);
    scene.add(socFrame);

    const socScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 1.8),
      new THREE.MeshBasicMaterial({
        map: terminalBackdrop,
        color: 0xffffff,
        toneMapped: false,
      })
    );
    socScreen.position.set(0, 2.4, -3.02);
    scene.add(socScreen);

    // --- 19" SERVER RACK CAGE BUILDER ---
    const rackMeshesMap = new Map<'Rack A' | 'Rack B', THREE.Mesh[]>();
    const rackHighlightsMap = new Map<'Rack A' | 'Rack B', { group: THREE.Group; mats: THREE.MeshBasicMaterial[] }>();

    const rackPlates: NonNullable<ReturnType<typeof createRackPlate>>[] = [];
    const frameTrims: { geometry: THREE.BoxGeometry; material: THREE.MeshBasicMaterial }[] = [];
    const buildRackFrame = (rackLabel: RackName) => {
      const { x, z, accent } = RACK_LAYOUT[rackLabel];
      const rackGroup = new THREE.Group();
      rackGroup.position.set(x, 0, z);
      const frameMeshes: THREE.Mesh[] = [];

      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: accent, emissiveIntensity: 0.11, metalness: 0.4, roughness: 0.55 });
      const pGeo = new THREE.BoxGeometry(0.08, 2.95, 0.08);

      for (const [px, pz] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) {
        const pillar = new THREE.Mesh(pGeo, pillarMat);
        pillar.position.set(px, 1.47, pz);
        pillar.castShadow = true;
        rackGroup.add(pillar);
        frameMeshes.push(pillar);
      }

      // 19" Vertical Steel Equipment Mounting Rails (front and rear)
      const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.9, roughness: 0.2 });
      const rGeo = new THREE.BoxGeometry(0.04, 2.8, 0.04);
      for (const rx of [-0.42, 0.42]) {
        const railFront = new THREE.Mesh(rGeo, railMat);
        railFront.position.set(rx, 1.47, 0.38);
        rackGroup.add(railFront);

        const railRear = new THREE.Mesh(rGeo, railMat);
        railRear.position.set(rx, 1.47, -0.38);
        rackGroup.add(railRear);
      }

      // Top and bottom heavy plates
      const plateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 });
      const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 1.08), plateMat);
      topPlate.position.set(0, 2.92, 0);
      rackGroup.add(topPlate);
      frameMeshes.push(topPlate);

      const trim = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
      const trimGeometry = new THREE.BoxGeometry(1.08, 0.022, 0.012);
      frameTrims.push({ geometry: trimGeometry, material: trim });
      const rackPlate = createRackPlate(rackLabel.toUpperCase(), accent, 0.78, 0.16);
      for (const side of [1, -1]) {
        const trimBar = new THREE.Mesh(trimGeometry, trim);
        trimBar.position.set(0, 2.96, side * 0.548);
        rackGroup.add(trimBar);
        if (rackPlate) {
          const sign = side === 1 ? rackPlate : rackPlate.clone();
          sign.position.set(0, 2.85, side * 0.558);
          if (side === -1) sign.rotation.y = Math.PI;
          frameMeshes.push(sign);
          rackGroup.add(sign);
        }
      }
      if (rackPlate) rackPlates.push(rackPlate);

      const botPlate = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.08, 1.08), plateMat);
      botPlate.position.set(0, 0.04, 0);
      rackGroup.add(botPlate);
      frameMeshes.push(botPlate);

      // Perforated mesh side panels
      const sidePanelMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.8, wireframe: true });
      const leftSide = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.75, 0.98), sidePanelMat);
      leftSide.position.set(-0.49, 1.47, 0);
      rackGroup.add(leftSide);

      const rightSide = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.75, 0.98), sidePanelMat);
      rightSide.position.set(0.49, 1.47, 0);
      rackGroup.add(rightSide);

      // Diagnostic Mode Neon Perimeter Highlight Cage
      const highlightGroup = new THREE.Group();
      const highlightMats: THREE.MeshBasicMaterial[] = [];
      const neonStripMat = new THREE.MeshBasicMaterial({
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      highlightMats.push(neonStripMat);

      const pillarGlowGeo = new THREE.BoxGeometry(0.025, 2.98, 0.025);
      for (const [px, pz] of [[-0.53, -0.53], [0.53, -0.53], [-0.53, 0.53], [0.53, 0.53]]) {
        const strip = new THREE.Mesh(pillarGlowGeo, neonStripMat);
        strip.position.set(px, 1.48, pz);
        highlightGroup.add(strip);
      }
      const xBarGeo = new THREE.BoxGeometry(1.08, 0.025, 0.025);
      const zBarGeo = new THREE.BoxGeometry(0.025, 0.025, 1.08);
      for (const barY of [0.02, 2.96]) {
        for (const barZ of [-0.53, 0.53]) {
          const bar = new THREE.Mesh(xBarGeo, neonStripMat);
          bar.position.set(0, barY, barZ);
          highlightGroup.add(bar);
        }
        for (const barX of [-0.53, 0.53]) {
          const bar = new THREE.Mesh(zBarGeo, neonStripMat);
          bar.position.set(barX, barY, 0);
          highlightGroup.add(bar);
        }
      }
      highlightGroup.visible = false;
      rackGroup.add(highlightGroup);

      rackMeshesMap.set(rackLabel, frameMeshes);
      rackHighlightsMap.set(rackLabel, { group: highlightGroup, mats: highlightMats });

      scene.add(rackGroup);
      return rackGroup;
    };

    buildRackFrame('Rack A');
    buildRackFrame('Rack B');
    rackFrameMeshesRef.current = rackMeshesMap;
    rackHighlightGroupsRef.current = rackHighlightsMap;

    // --- WORKSTATION DESKS ---
    const towerBadges: THREE.MeshBasicMaterial[] = [];
    const buildDesk = (preset: keyof typeof WORKSTATION_LAYOUT, deviceId: string) => {
      const layout = WORKSTATION_LAYOUT[preset];
      const deskGroup = new THREE.Group();
      deskGroup.position.fromArray(layout.desk);

      const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.9), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 }));
      top.position.set(0, 0.8, 0);
      deskGroup.add(top);

      const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7 });
      for (const [lx, lz] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.8, 0.06), legMat);
        leg.position.set(lx, 0.4, lz);
        deskGroup.add(leg);
      }

      // Computer Monitor
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.25, 0.16), legMat);
      stand.position.set(0, 0.93, -0.15);
      deskGroup.add(stand);

      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.05), legMat);
      mon.position.set(0, 1.15, -0.15);
      deskGroup.add(mon);

      const screenCanvas = document.createElement('canvas');
      screenCanvas.width = 512;
      screenCanvas.height = 312;
      const sctx = screenCanvas.getContext('2d');
      let screenMat: THREE.MeshBasicMaterial;
      if (sctx) {
        sctx.fillStyle = '#08111d';
        sctx.fillRect(0, 0, 512, 312);
        // Top desktop status bar
        sctx.fillStyle = '#111c2e';
        sctx.fillRect(0, 0, 512, 26);
        sctx.fillStyle = layout.accent;
        sctx.font = 'bold 14px monospace';
        sctx.fillText(`NETOPS WORKSTATION · ${deviceId}`, 12, 17);
        sctx.fillStyle = '#94a3b8';
        sctx.fillText('ETH0 UP · 1Gbps', 368, 17);
        // Left terminal window
        sctx.fillStyle = '#0c1829';
        sctx.fillRect(14, 38, 296, 250);
        sctx.strokeStyle = '#1e293b';
        sctx.lineWidth = 2;
        sctx.strokeRect(14, 38, 296, 250);
        sctx.fillStyle = '#16253b';
        sctx.fillRect(14, 38, 296, 22);
        sctx.fillStyle = '#e2e8f0';
        sctx.font = 'bold 12px monospace';
        sctx.fillText(`ssh ops@${deviceId.toLowerCase()}`, 24, 53);
        sctx.fillStyle = '#34d399';
        sctx.font = '12px monospace';
        const lines = [
          '$ ip addr show eth0',
          '  state UP qlen 1000',
          '  inet 192.168.10.10/24',
          '$ ping -c 3 192.168.10.1',
          '64 bytes: icmp_seq=1 0.4ms',
          '64 bytes: icmp_seq=2 0.3ms',
          '64 bytes: icmp_seq=3 0.4ms',
          '$ tail -n 3 /var/log/syslog',
          'sshd: session opened ops',
          'link: carrier ok on eth0',
          '$ _',
        ];
        lines.forEach((line, idx) => sctx.fillText(line, 24, 80 + idx * 19));
        // Right telemetry card
        sctx.fillStyle = '#0c1829';
        sctx.fillRect(322, 38, 176, 250);
        sctx.strokeRect(322, 38, 176, 250);
        sctx.fillStyle = '#cbd5e1';
        sctx.font = 'bold 12px monospace';
        sctx.fillText('LINK TELEMETRY', 334, 60);
        sctx.fillStyle = '#0f2740';
        sctx.fillRect(334, 72, 152, 92);
        sctx.strokeStyle = layout.accent;
        sctx.lineWidth = 2.5;
        sctx.beginPath();
        const wave = [140, 128, 134, 110, 122, 96, 108, 102, 118, 92, 106];
        wave.forEach((wy, idx) => {
          const wx = 340 + idx * 14;
          if (idx === 0) sctx.moveTo(wx, wy);
          else sctx.lineTo(wx, wy);
        });
        sctx.stroke();
        sctx.fillStyle = '#94a3b8';
        sctx.font = '11px monospace';
        sctx.fillText('RACK A TEMP: 21.2 C', 334, 192);
        sctx.fillText('UPS LOAD:    38%', 334, 214);
        sctx.fillText('PKT LOSS:    0.0%', 334, 236);
        sctx.fillStyle = '#34d399';
        sctx.fillText('STATUS: NOMINAL', 334, 266);

        const screenTex = new THREE.CanvasTexture(screenCanvas);
        screenTex.colorSpace = THREE.SRGBColorSpace;
        screenTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
        towerBadges.push(screenMat);
      } else {
        screenMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
      }
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.39), screenMat);
      screen.position.set(0, 1.15, -0.12);
      deskGroup.add(screen);

      // Keyboard & PC Tower
      const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.14), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
      kb.position.set(0, 0.83, 0.15);
      deskGroup.add(kb);

      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.62, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x64748b, emissive: 0x334155, emissiveIntensity: 0.25, roughness: 0.5 }),
      );
      tower.position.fromArray(layout.tower);
      tower.castShadow = true;
      deskGroup.add(tower);

      const front = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.57, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x334155, emissive: 0x334155, emissiveIntensity: 0.22, roughness: 0.65 }),
      );
      front.position.z = 0.25;
      tower.add(front);

      const badgeCanvas = document.createElement('canvas');
      badgeCanvas.width = 256;
      badgeCanvas.height = 128;
      const badgeContext = badgeCanvas.getContext('2d');
      if (badgeContext) {
        badgeContext.fillStyle = '#101925';
        badgeContext.fillRect(0, 0, 256, 128);
        badgeContext.fillStyle = layout.accent;
        badgeContext.fillRect(0, 0, 256, 8);
        badgeContext.textAlign = 'center';
        badgeContext.font = 'bold 52px monospace';
        badgeContext.fillText(deviceId, 128, 65, 232);
        badgeContext.fillStyle = '#e2e8f0';
        badgeContext.font = 'bold 25px monospace';
        badgeContext.fillText('ETHERNET', 128, 108);

        const texture = new THREE.CanvasTexture(badgeCanvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
        towerBadges.push(material);
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.145), material);
        badge.position.set(0, 0.177, 0.262);
        tower.add(badge);
      }

      const jackTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.146, 0.11, 0.016),
        new THREE.MeshBasicMaterial({ color: layout.accent, toneMapped: false }),
      );
      jackTrim.position.set(0, 0.013, 0.265);
      tower.add(jackTrim);

      const socket = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.084, 0.024), new THREE.MeshBasicMaterial({ color: 0x101925 }));
      socket.position.set(0, 0.013, 0.275);
      tower.add(socket);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
      led.position.set(0.108, 0.013, 0.266);
      tower.add(led);

      scene.add(deskGroup);
      return { deviceId, tower, screen, socket, jackTrim, led };
    };

    const workstations = [buildDesk('desk_1', primaryWorkstationId)];
    if (hasSecondWorkstation) workstations.push(buildDesk('desk_2', 'PC-B'));

    // --- PROCEDURAL DETAILED RACK EQUIPMENT CHASSIS BUILDER ---
    const markers: PortMarker[] = [];
    const clickables: Array<{ id: string; mesh: THREE.Mesh; type: 'device' | 'rackUnit' | 'cable' | 'drive' | 'powerBtn' | 'psu'; meta?: any }> = [];
    const unitMap = new Map<
      string,
      {
        group: THREE.Group;
        zBase: number;
        targetZ: number;
        fans: THREE.Mesh[];
        leds: THREE.Mesh[];
        drives: Array<{ mesh: THREE.Mesh; baseZ: number; driveIdx: number }>;
        psus: Array<{ mesh: THREE.Mesh; baseZ: number; psuIdx: number; led: THREE.Mesh }>;
        lidMesh?: THREE.Mesh;
        kvmScreenGroup?: THREE.Group;
        subLayers?: Array<{ mesh: THREE.Object3D; baseY: number; explodeMult: number }>;
        powerLeds: THREE.Mesh[];
      }
    >();

    // Helper to build high-detail composite server chassis
    const createChassis = (spec: RackUnitSpec) => {
      const chassisGroup = new THREE.Group();
      const { x: xPos, z: zBase } = RACK_LAYOUT[spec.rack];
      const accent = rackUnitAccent(spec.model);
      chassisGroup.position.set(xPos, spec.y, zBase);

      const heightMeters = spec.uHeight * 0.0444 + (spec.uHeight - 1) * 0.02; // 1U ≈ 0.045m, 2U ≈ 0.11m
      const widthMeters = 0.88;
      const depthMeters = 0.72;

      const subLayers: Array<{ mesh: THREE.Object3D; baseY: number; explodeMult: number }> = [];

      // 1. Outer Chassis Base Shell
      const outerMat = new THREE.MeshStandardMaterial({
        color: spec.color,
        metalness: 0.72,
        roughness: 0.35,
      });
      const outerBox = new THREE.Mesh(new THREE.BoxGeometry(widthMeters, heightMeters, depthMeters), outerMat);
      outerBox.castShadow = true;
      chassisGroup.add(outerBox);
      clickables.push({ id: spec.id, mesh: outerBox, type: spec.canTerminal ? 'device' : 'rackUnit' });

      // 2. Telescopic Side Rails (Left and Right stainless steel rails)
      const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.95, roughness: 0.15 });
      const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.015, heightMeters * 0.7, depthMeters * 0.95), railMat);
      leftRail.position.set(-widthMeters / 2 - 0.01, 0, 0);
      chassisGroup.add(leftRail);

      const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.015, heightMeters * 0.7, depthMeters * 0.95), railMat);
      rightRail.position.set(widthMeters / 2 + 0.01, 0, 0);
      chassisGroup.add(rightRail);

      // 3. Front Faceplate Details
      const faceplateColor = new THREE.Color(0x334155).lerp(new THREE.Color(accent), 0.14);
      const faceplateMat = new THREE.MeshStandardMaterial({
        color: faceplateColor, emissive: faceplateColor, emissiveIntensity: 0.3, metalness: 0.35, roughness: 0.6,
      });
      const faceplate = new THREE.Mesh(new THREE.BoxGeometry(widthMeters + 0.02, heightMeters, 0.02), faceplateMat);
      faceplate.position.set(0, 0, depthMeters / 2 + 0.01);
      chassisGroup.add(faceplate);

      // Place the slot tag in the gap above the faceplate so it never covers controls or ports.
      const slotTag = createRackPlate(`${String(spec.slot).padStart(2, '0')}  ${spec.id}`, accent, 0.43, 0.062);
      if (slotTag) {
        slotTag.position.set(-0.22, heightMeters / 2 + 0.035, depthMeters / 2 + 0.035);
        rackPlates.push(slotTag);
        chassisGroup.add(slotTag);
        clickables.push({ id: spec.id, mesh: slotTag, type: spec.canTerminal ? 'device' : 'rackUnit' });
      }

      // Rack Ears (Mounting brackets with screw holes)
      const earMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.9, roughness: 0.2 });
      for (const earX of [-widthMeters / 2 - 0.03, widthMeters / 2 + 0.03]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.04, heightMeters, 0.01), earMat);
        ear.position.set(earX, 0, depthMeters / 2 + 0.01);
        chassisGroup.add(ear);
      }

      // Front Power Button & Power Status LED
      const powerLeds: THREE.Mesh[] = [];
      const powerBtnGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12);
      const powerBtnMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.8 });
      const powerBtn = new THREE.Mesh(powerBtnGeo, powerBtnMat);
      powerBtn.rotation.x = Math.PI / 2;
      powerBtn.position.set(widthMeters / 2 - 0.04, 0, depthMeters / 2 + 0.022);
      chassisGroup.add(powerBtn);

      const powerLedGeo = new THREE.SphereGeometry(0.005, 8, 8);
      const powerLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a });
      const powerLed = new THREE.Mesh(powerLedGeo, powerLedMat);
      powerLed.position.set(widthMeters / 2 - 0.04, heightMeters * 0.28, depthMeters / 2 + 0.023);
      chassisGroup.add(powerLed);
      powerLeds.push(powerLed);

      clickables.push({ id: spec.id, mesh: powerBtn, type: 'powerBtn', meta: { unitId: spec.id } });

      // 4. Removable Top Chassis Cover Lid
      let lidMesh: THREE.Mesh | undefined;
      if (spec.canSlide && !spec.isKvm) {
        const lidGeo = new THREE.BoxGeometry(widthMeters - 0.02, 0.008, depthMeters - 0.04);
        const lidMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8, roughness: 0.25 });
        lidMesh = new THREE.Mesh(lidGeo, lidMat);
        lidMesh.position.set(0, heightMeters / 2 + 0.004, -0.01);
        chassisGroup.add(lidMesh);
        subLayers.push({ mesh: lidMesh, baseY: heightMeters / 2 + 0.004, explodeMult: 1.4 });
      }

      // 5. Detailed Interior Motherboard Components
      const internalFans: THREE.Mesh[] = [];
      const driveLeds: THREE.Mesh[] = [];
      const driveMeshes: Array<{ mesh: THREE.Mesh; baseZ: number; driveIdx: number }> = [];

      if (spec.canSlide && !spec.isKvm) {
        // Motherboard PCB (Dark green / black circuitry)
        const pcbMat = new THREE.MeshStandardMaterial({ color: 0x064e3b, metalness: 0.4, roughness: 0.6 });
        const pcb = new THREE.Mesh(new THREE.BoxGeometry(widthMeters - 0.06, 0.008, depthMeters - 0.15), pcbMat);
        pcb.position.set(0, -heightMeters / 2 + 0.01, -0.04);
        chassisGroup.add(pcb);
        subLayers.push({ mesh: pcb, baseY: -heightMeters / 2 + 0.01, explodeMult: 0.0 });

        // Dual CPU Sockets with Aluminum Micro-Fin Heatsinks
        const heatsinkMat = new THREE.MeshStandardMaterial({ color: 0xc0c8d0, metalness: 0.85, roughness: 0.2 });
        for (const cpuX of [-0.14, 0.14]) {
          const heatsink = new THREE.Mesh(new THREE.BoxGeometry(0.12, heightMeters * 0.6, 0.12), heatsinkMat);
          heatsink.position.set(cpuX, -heightMeters / 2 + heightMeters * 0.3 + 0.015, -0.06);
          chassisGroup.add(heatsink);
          subLayers.push({ mesh: heatsink, baseY: -heightMeters / 2 + heightMeters * 0.3 + 0.015, explodeMult: 0.6 });
        }

        // 8x RAM DIMM Sticks with Gold Edge Pins
        const ramMat = new THREE.MeshStandardMaterial({ color: 0x15803d, metalness: 0.5, roughness: 0.4 });
        for (let r = 0; r < 8; r++) {
          const rx = -0.32 + r * 0.035;
          const ram = new THREE.Mesh(new THREE.BoxGeometry(0.012, heightMeters * 0.45, 0.11), ramMat);
          ram.position.set(rx, -heightMeters / 2 + heightMeters * 0.23, -0.06);
          chassisGroup.add(ram);
          subLayers.push({ mesh: ram, baseY: -heightMeters / 2 + heightMeters * 0.23, explodeMult: 0.4 });
        }

        // Mid-Chassis Cooling Fan Bulkhead with Spinning Fan Impellers
        const fanBulkhead = new THREE.Mesh(
          new THREE.BoxGeometry(widthMeters - 0.08, heightMeters * 0.75, 0.03),
          new THREE.MeshStandardMaterial({ color: 0x0f172a })
        );
        fanBulkhead.position.set(0, -heightMeters / 2 + heightMeters * 0.4, 0.12);
        chassisGroup.add(fanBulkhead);
        subLayers.push({ mesh: fanBulkhead, baseY: -heightMeters / 2 + heightMeters * 0.4, explodeMult: 0.8 });

        const fanMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.3 });
        for (let f = 0; f < 5; f++) {
          const fx = -0.28 + f * 0.14;
          const fanRotor = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 8), fanMat);
          fanRotor.rotation.x = Math.PI / 2;
          fanRotor.position.set(fx, -heightMeters / 2 + heightMeters * 0.4, 0.135);
          chassisGroup.add(fanRotor);
          internalFans.push(fanRotor);
        }
      }

      // 6. Interactive Hot-Swap Drive Bays with Ejectable Trays
      if (spec.driveCount) {
        const driveCount = spec.driveCount;
        const cols = spec.uHeight === 2 ? Math.min(12, driveCount) : Math.min(8, driveCount);
        const colWidth = 0.085;
        const startX = -((cols - 1) * colWidth) / 2;

        for (let d = 0; d < cols; d++) {
          const dx = startX + d * colWidth;
          const caddyGroup = new THREE.Mesh(
            new THREE.BoxGeometry(0.075, heightMeters * 0.72, 0.024),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 })
          );
          const baseZ = depthMeters / 2 + 0.02;
          caddyGroup.position.set(dx, 0, baseZ);
          chassisGroup.add(caddyGroup);

          // Eject Latch Handle on front of caddy
          const latch = new THREE.Mesh(
            new THREE.BoxGeometry(0.045, 0.012, 0.008),
            new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.6 })
          );
          latch.position.set(0, -heightMeters * 0.22, 0.015);
          caddyGroup.add(latch);

          // Drive Activity LED
          const driveLed = new THREE.Mesh(
            new THREE.SphereGeometry(0.006, 6, 6),
            new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a })
          );
          driveLed.position.set(0.022, heightMeters * 0.24, 0.015);
          caddyGroup.add(driveLed);
          driveLeds.push(driveLed);

          driveMeshes.push({ mesh: caddyGroup, baseZ, driveIdx: d });
          clickables.push({
            id: `${spec.id}_drive_${d}`,
            mesh: caddyGroup,
            type: 'drive',
            meta: { unitId: spec.id, driveIdx: d },
          });
        }
      }

      // 7. Special KVM Console Drawer (1U) with Fold-Up LCD Screen & Chiclet Keyboard
      let kvmScreenGroup: THREE.Group | undefined;
      if (spec.isKvm) {
        // Keyboard & trackball embedded in drawer base
        const kbBase = new THREE.Mesh(
          new THREE.BoxGeometry(widthMeters - 0.1, 0.012, depthMeters - 0.2),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
        );
        kbBase.position.set(0, 0, 0.05);
        chassisGroup.add(kbBase);

        // Keys grid texture simulation
        const keyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
        const keyCluster = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.006, 0.22), keyMat);
        keyCluster.position.set(-0.1, 0.01, 0.05);
        chassisGroup.add(keyCluster);

        // Trackball
        const trackball = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.9 }));
        trackball.position.set(0.26, 0.015, 0.05);
        chassisGroup.add(trackball);

        // Fold-Up 17" LCD Monitor Hinged Unit
        kvmScreenGroup = new THREE.Group();
        kvmScreenGroup.position.set(0, heightMeters / 2, -depthMeters / 2 + 0.12); // Hinge line

        const monFrame = new THREE.Mesh(
          new THREE.BoxGeometry(0.68, 0.42, 0.02),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.3 })
        );
        monFrame.position.set(0, 0.21, 0);
        kvmScreenGroup.add(monFrame);

        const kvmDisplay = new THREE.Mesh(
          new THREE.PlaneGeometry(0.62, 0.36),
          new THREE.MeshBasicMaterial({ color: 0x0284c7 })
        );
        kvmDisplay.position.set(0, 0.21, 0.012);
        kvmScreenGroup.add(kvmDisplay);

        chassisGroup.add(kvmScreenGroup);
      }

      // 8. Special HSM 1U (Hardware Security Module) with Crypto Display
      if (spec.id === 'HSM1') {
        const oledFrame = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.024, 0.01),
          new THREE.MeshBasicMaterial({ color: 0x000000 })
        );
        oledFrame.position.set(-0.18, 0, depthMeters / 2 + 0.022);
        chassisGroup.add(oledFrame);

        const oledScreen = new THREE.Mesh(
          new THREE.PlaneGeometry(0.22, 0.02),
          new THREE.MeshBasicMaterial({ color: 0x10b981 })
        );
        oledScreen.position.set(-0.18, 0, depthMeters / 2 + 0.028);
        chassisGroup.add(oledScreen);
      }

      // 9. Special Environmental Monitor 1U with Dual Digital Readouts
      if (spec.id === 'ENV1') {
        for (let s = 0; s < 2; s++) {
          const sx = -0.16 + s * 0.32;
          const numDisplay = new THREE.Mesh(
            new THREE.PlaneGeometry(0.12, 0.024),
            new THREE.MeshBasicMaterial({ color: s === 0 ? 0x38bdf8 : 0x10b981 })
          );
          numDisplay.position.set(sx, 0, depthMeters / 2 + 0.022);
          chassisGroup.add(numDisplay);
        }
      }

      // 10. Dual Hot-Swap Redundant Power Supply Units (PSU 1 & PSU 2) on rear face
      const psuMeshes: Array<{ mesh: THREE.Mesh; baseZ: number; psuIdx: number; led: THREE.Mesh }> = [];
      if (spec.hasDualPsu) {
        const psuWidth = 0.13;
        const psuHeight = Math.min(0.042, heightMeters * 0.78);
        const psuDepth = 0.22;
        const psuBaseZ = -depthMeters / 2 - 0.015;

        for (let p = 0; p < 2; p++) {
          const psuX = -0.22 + p * 0.16; // Side-by-side PSUs on rear left
          const psuGroup = new THREE.Mesh(
            new THREE.BoxGeometry(psuWidth, psuHeight, psuDepth),
            new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.25 })
          );
          psuGroup.position.set(psuX, 0, psuBaseZ);
          chassisGroup.add(psuGroup);

          // IEC C14 power inlet socket (black recessed block on rear face)
          const iecSocket = new THREE.Mesh(
            new THREE.BoxGeometry(0.042, 0.026, 0.01),
            new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 })
          );
          iecSocket.position.set(0.02, 0, -psuDepth / 2 - 0.005);
          psuGroup.add(iecSocket);

          // Red mechanical extraction lever latch handle
          const psuLever = new THREE.Mesh(
            new THREE.BoxGeometry(0.02, 0.028, 0.018),
            new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.5, roughness: 0.4 })
          );
          psuLever.position.set(-0.04, 0, -psuDepth / 2 - 0.008);
          psuGroup.add(psuLever);

          // Wire bail extraction handle
          const bailHandle = new THREE.Mesh(
            new THREE.BoxGeometry(0.005, 0.032, 0.025),
            new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.95, roughness: 0.1 })
          );
          bailHandle.position.set(-0.02, 0, -psuDepth / 2 - 0.012);
          psuGroup.add(bailHandle);

          // Dual-state AC status LED (Green = OK, Amber = Degraded Single, Off = Ejected)
          const psuLed = new THREE.Mesh(
            new THREE.SphereGeometry(0.005, 8, 8),
            new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a })
          );
          psuLed.position.set(0.048, 0.012, -psuDepth / 2 - 0.005);
          psuGroup.add(psuLed);

          psuMeshes.push({ mesh: psuGroup, baseZ: psuBaseZ, psuIdx: p, led: psuLed });
          clickables.push({
            id: `${spec.id}_psu_${p}`,
            mesh: psuGroup,
            type: 'psu',
            meta: { unitId: spec.id, psuIdx: p },
          });
        }
      }

      // 11. Special 1U Dual ATS (Automatic Transfer Switch) Front & Rear Details
      if (spec.id === 'ATS1') {
        // Dual Source indicators (Source A: Blue, Source B: Green)
        const srcAGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.01, 8);
        const srcAMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7 });
        const srcA = new THREE.Mesh(srcAGeo, srcAMat);
        srcA.rotation.x = Math.PI / 2;
        srcA.position.set(-0.25, 0, depthMeters / 2 + 0.022);
        chassisGroup.add(srcA);

        const srcBGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.01, 8);
        const srcBMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a });
        const srcB = new THREE.Mesh(srcBGeo, srcBMat);
        srcB.rotation.x = Math.PI / 2;
        srcB.position.set(-0.20, 0, depthMeters / 2 + 0.022);
        chassisGroup.add(srcB);

        // Fast Relay Status & 4-segment load meter
        for (let seg = 0; seg < 4; seg++) {
          const segMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.018, 0.008),
            new THREE.MeshBasicMaterial({ color: 0x10b981 })
          );
          segMesh.position.set(0.05 + seg * 0.024, 0, depthMeters / 2 + 0.022);
          chassisGroup.add(segMesh);
        }

        // Dual rear IEC C20 source inlets
        for (let src = 0; src < 2; src++) {
          const inletMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 0.03, 0.015),
            new THREE.MeshStandardMaterial({ color: src === 0 ? 0x0284c7 : 0x15803d, metalness: 0.7 })
          );
          inletMesh.position.set(-0.15 + src * 0.3, 0, -depthMeters / 2 - 0.01);
          chassisGroup.add(inletMesh);
        }
      }

      // 12. Special 1U 48-Port Keystone Passthrough Bay Details
      if (spec.id === 'PATCH_48') {
        const portMat = new THREE.MeshStandardMaterial({ color: 0x020617, roughness: 0.8 });
        // Two rows of 24 ports
        for (let r = 0; r < 2; r++) {
          const py = r === 0 ? 0.01 : -0.01;
          for (let p = 0; p < 24; p++) {
            const px = -0.36 + p * 0.031;
            const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.008), portMat);
            pMesh.position.set(px, py, depthMeters / 2 + 0.021);
            chassisGroup.add(pMesh);
          }
        }
      }

      scene.add(chassisGroup);
      unitMap.set(spec.id, {
        group: chassisGroup,
        zBase,
        targetZ: zBase,
        fans: internalFans,
        leds: driveLeds,
        drives: driveMeshes,
        psus: psuMeshes,
        lidMesh,
        kvmScreenGroup,
        subLayers,
        powerLeds,
      });
      return chassisGroup;
    };

    // Instantiate all rack units across Rack A and Rack B
    for (const spec of ALL_RACK_UNITS) {
      createChassis(spec);
    }

    // --- INTERACTIVE SOCKETS FOR MISSION DEVICES ---
    // Router R1 Sockets (Rack A)
    const r1Ports = [
      { name: 'Gi0/0', canonical: 'GigabitEthernet0/0', x: -1.8 - 0.16, isRes: false },
      { name: 'Gi0/1', canonical: 'GigabitEthernet0/1', x: -1.8 + 0.16, isRes: true },
    ];
    for (const p of r1Ports) {
      const portId = `R1:${p.canonical}`;
      const isReserved = sim.reservedPorts.has(portId);

      const sockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.038, 0.03), new THREE.MeshStandardMaterial({ color: isReserved ? 0xeab308 : 0x0f172a }));
      sockMesh.position.set(p.x, 2.22, 0.38);
      scene.add(sockMesh);

      const ledMesh = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshStandardMaterial({ color: isReserved ? 0xeab308 : 0x1e293b }));
      ledMesh.position.set(p.x, 2.245, 0.385);
      scene.add(ledMesh);

      markers.push({
        portId,
        deviceId: 'R1',
        shortName: p.name,
        position: new THREE.Vector3(p.x, 2.22, 0.39),
        isReserved,
        mesh: sockMesh,
        ledMesh,
      });
    }

    // Switch S1 Sockets (Rack A)
    const switchPortOffsets = [-0.32, -0.24, -0.16, -0.08, 0, 0.28];
    const switchKeyPorts = SWITCH_PATCH_PORTS.map((canonical, index) => ({
      canonical,
      name: toShortName(canonical),
      x: -1.8 + switchPortOffsets[index],
    }));
    for (const p of switchKeyPorts) {
      const portId = `S1:${p.canonical}`;
      const isReserved = sim.reservedPorts.has(portId);

      const sockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.03), new THREE.MeshStandardMaterial({ color: isReserved ? 0xeab308 : 0x0f172a }));
      sockMesh.position.set(p.x, 1.68, 0.38);
      scene.add(sockMesh);

      const ledMesh = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
      ledMesh.position.set(p.x, 1.705, 0.385);
      scene.add(ledMesh);

      markers.push({
        portId,
        deviceId: 'S1',
        shortName: p.name,
        position: new THREE.Vector3(p.x, 1.68, 0.39),
        isReserved,
        mesh: sockMesh,
        ledMesh,
      });
    }

    // Server WEB1 Socket (Rack A)
    const webPortId = 'WEB1:Ethernet0';
    const webSockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.03), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    webSockMesh.position.set(-1.8 + 0.16, 1.48, 0.38);
    scene.add(webSockMesh);

    const webLedMesh = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    webLedMesh.position.set(-1.8 + 0.16, 1.505, 0.385);
    scene.add(webLedMesh);

    markers.push({
      portId: webPortId,
      deviceId: 'WEB1',
      shortName: 'Eth0',
      position: new THREE.Vector3(-1.8 + 0.16, 1.48, 0.39),
      isReserved: false,
      mesh: webSockMesh,
      ledMesh: webLedMesh,
    });

    for (const { deviceId, screen, tower, socket, jackTrim, led } of workstations) {
      clickables.push({ id: deviceId, mesh: screen, type: 'device' }, { id: deviceId, mesh: tower, type: 'device' });
      const portId = `${deviceId}:Ethernet0`;
      markers.push({
        portId,
        deviceId,
        shortName: 'Eth0',
        position: socket.localToWorld(new THREE.Vector3(0, 0, 0.012)),
        cableExit: socket.localToWorld(new THREE.Vector3(0, 0, 0.19)),
        isReserved: sim.reservedPorts.has(portId),
        mesh: jackTrim,
        ledMesh: led,
      });
    }

    portMarkersRef.current = markers;
    unitGroupsRef.current = unitMap;
    clickableMeshesRef.current = clickables;
    equipmentLabelTargetsRef.current = new Map<string, EquipmentLabelTarget>([
      ...ALL_RACK_UNITS.map(({ id, rack }) => [
        id,
        { id, rack, object: unitMap.get(id)!.group, offset: new THREE.Vector3(0.49, 0, 0.43) },
      ] as const),
      ...workstations.map(({ deviceId, screen }) => [
        deviceId,
        { id: deviceId, object: screen, offset: new THREE.Vector3(0, 0.3, 0) },
      ] as const),
    ]);

    liveRef.current.updateCablesAndLeds();

    // Raycaster for mouse & crosshair interaction
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let lastLockedHoverMs = 0;

    const runHoverRaycast = (ndcX: number, ndcY: number) => {
      mouse.set(ndcX, ndcY);
      raycaster.setFromCamera(mouse, camera);

      // 1. Port sockets hover
      const portMeshes = markers.map((m) => m.mesh).filter((m): m is THREE.Mesh => !!m);
      const portHits = raycaster.intersectObjects(portMeshes);
      if (portHits.length > 0) {
        const hitMesh = portHits[0].object as THREE.Mesh;
        const found = markers.find((m) => m.mesh === hitMesh);
        if (found) {
          setHoveredPort(found.portId);
          setHoveredDevice(null);
          setHoveredProp(null);
          container.style.cursor = 'pointer';
          return;
        }
      }

      // 2. Cables hover
      const cableMeshes = cableMeshesRef.current.map((c) => c.mesh);
      const cableHits = raycaster.intersectObjects(cableMeshes);
      if (cableHits.length > 0) {
        const hitMesh = cableHits[0].object as THREE.Mesh;
        const found = cableMeshesRef.current.find((c) => c.mesh === hitMesh);
        if (found) {
          setHoveredPort(null);
          setHoveredDevice(`Cable: ${found.linkKey}`);
          setHoveredProp(null);
          container.style.cursor = 'pointer';
          return;
        }
      }

      // 3. Rack units & devices hover
      const devMeshes = clickableMeshesRef.current.map((c) => c.mesh);
      const devHits = raycaster.intersectObjects(devMeshes);
      if (devHits.length > 0) {
        const hitMesh = devHits[0].object as THREE.Mesh;
        const found = clickableMeshesRef.current.find((c) => c.mesh === hitMesh);
        if (found) {
          if (found.type === 'drive') {
            setHoveredDevice(`${found.meta.unitId} Drive #${found.meta.driveIdx + 1} (Hot-Swap)`);
          } else if (found.type === 'psu') {
            setHoveredDevice(`${found.meta.unitId} Power Supply PSU #${found.meta.psuIdx + 1} (Hot-Swap Redundant)`);
          } else if (found.type === 'powerBtn') {
            setHoveredDevice(`${found.meta.unitId} Power Switch`);
          } else {
            setHoveredDevice(found.id);
          }
          setHoveredPort(null);
          setHoveredProp(null);
          container.style.cursor = 'pointer';
          return;
        }
      }

      // 4. Rack frame hover (Rack A / Rack B)
      const allRackMeshes: THREE.Mesh[] = [];
      for (const list of rackFrameMeshesRef.current.values()) {
        allRackMeshes.push(...list);
      }
      const rackHits = raycaster.intersectObjects(allRackMeshes);
      if (rackHits.length > 0) {
        const hitMesh = rackHits[0].object as THREE.Mesh;
        for (const [rackName, list] of rackFrameMeshesRef.current.entries()) {
          if (list.includes(hitMesh)) {
            setHoveredDevice(`${rackName} (Click to select rack for diagnostics)`);
            setHoveredPort(null);
            setHoveredProp(null);
            container.style.cursor = 'pointer';
            return;
          }
        }
      }

      // 5. Interactive room props hover
      const propHitMeshes = roomProps.interactives.map((item) => item.hitMesh);
      const propHits = raycaster.intersectObjects(propHitMeshes);
      if (propHits.length > 0) {
        const propId = propHits[0].object.userData.roomPropId as RoomPropId | undefined;
        const prop = roomProps.interactives.find((item) => item.id === propId);
        if (prop) {
          setHoveredPort(null);
          setHoveredDevice(null);
          setHoveredProp({ label: prop.label, hint: prop.getHint(roomProps.getState()) });
          container.style.cursor = 'pointer';
          return;
        }
      }

      setHoveredPort(null);
      setHoveredDevice(null);
      setHoveredProp(null);
      container.style.cursor = 'default';
    };

    const handleMouseMove = (event: MouseEvent) => {
      const activeCameraStyle = liveRef.current?.cameraStyle ?? 'firstPerson';
      if (document.pointerLockElement === container && activeCameraStyle !== 'orbit') {
        applyLookDelta(
          walkStateRef.current,
          event.movementX * 0.0024,
          -event.movementY * 0.0022,
          pressedKeys.has('alt'),
        );
        const now = performance.now();
        if (now - lastLockedHoverMs >= 45) {
          lastLockedHoverMs = now;
          runHoverRaycast(0, 0);
        }
        return;
      }

      const rect = container.getBoundingClientRect();
      const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      runHoverRaycast(ndcX, ndcY);
    };

    const interactAtNdc = (ndcX: number, ndcY: number) => {
      mouse.set(ndcX, ndcY);
      raycaster.setFromCamera(mouse, camera);

      // Check Port Click for cabling
      const portMeshes = markers.map((m) => m.mesh).filter((m): m is THREE.Mesh => !!m);
      const portHits = raycaster.intersectObjects(portMeshes);
      if (portHits.length > 0) {
        const hitMesh = portHits[0].object as THREE.Mesh;
        const found = markers.find((m) => m.mesh === hitMesh);
        if (found) {
          triggerArmReach(walkStateRef.current, { worldTarget: portHits[0].point, duration: 0.72 });
          liveRef.current.handlePortClick(found);
          return;
        }
      }

      // Check Cable Click for cable inspector & color customization
      const cableMeshes = cableMeshesRef.current.map((c) => c.mesh);
      const cableHits = raycaster.intersectObjects(cableMeshes);
      if (cableHits.length > 0) {
        const hitMesh = cableHits[0].object as THREE.Mesh;
        const found = cableMeshesRef.current.find((c) => c.mesh === hitMesh);
        if (found) {
          triggerArmReach(walkStateRef.current, { worldTarget: cableHits[0].point, duration: 0.68 });
          sounds.playKeyClick();
          setSelectedCableKey(found.linkKey);
          setActiveDockTab('cables');
          showToast(`Selected cable: ${found.linkKey}. Customize jacket color, sag, or disconnect below.`);
          return;
        }
      }

      // Check Drive / PSU / Power Button / Device Click
      const devMeshes = clickableMeshesRef.current.map((c) => c.mesh);
      const devHits = raycaster.intersectObjects(devMeshes);
      if (devHits.length > 0) {
        const hitMesh = devHits[0].object as THREE.Mesh;
        const found = clickableMeshesRef.current.find((c) => c.mesh === hitMesh);
        if (found) {
          triggerArmReach(walkStateRef.current, { worldTarget: devHits[0].point, duration: 0.72 });

          if (found.type === 'drive') {
            liveRef.current.toggleDriveEject(found.meta.unitId, found.meta.driveIdx);
            return;
          }

          if (found.type === 'psu') {
            liveRef.current.togglePsuEject(found.meta.unitId, found.meta.psuIdx);
            return;
          }

          if (found.type === 'powerBtn') {
            liveRef.current.toggleChassisPower(found.meta.unitId);
            return;
          }

          // Holding a cable and clicking a PC/server: plug into its only NIC.
          if (liveRef.current.selectedPort && found.type === 'device') {
            const nics = markers.filter((m) => m.deviceId === found.id);
            if (nics.length === 1) {
              liveRef.current.handlePortClick(nics[0]);
              return;
            }
          }

          sounds.playKeyClick();
          setSelectedUnitId(found.id);
          const clickedUnitSpec = ALL_RACK_UNITS.find((u) => u.id === found.id);
          if (clickedUnitSpec) {
            setSelectedRack(clickedUnitSpec.rack);
          }

          if (found.type === 'device' && sim.devices.has(found.id)) {
            releasePointerLock();
            liveRef.current.onOpenTerminal(found.id);
          }
          return;
        }
      }

      // Check Rack Frame Click (select Rack A or Rack B for diagnostics)
      const allRackMeshes: THREE.Mesh[] = [];
      for (const list of rackFrameMeshesRef.current.values()) {
        allRackMeshes.push(...list);
      }
      const rackHits = raycaster.intersectObjects(allRackMeshes);
      if (rackHits.length > 0) {
        const hitMesh = rackHits[0].object as THREE.Mesh;
        for (const [rackName, list] of rackFrameMeshesRef.current.entries()) {
          if (list.includes(hitMesh)) {
            triggerArmReach(walkStateRef.current, { worldTarget: rackHits[0].point, duration: 0.62 });
            sounds.playKeyClick();
            setSelectedRack(rackName);
            showToast(
              liveRef.current.isDiagnosticMode
                ? `Diagnostic trace focused on ${rackName}.`
                : `Selected ${rackName}. Toggle Diagnostic mode to trace active neon cable paths.`
            );
            return;
          }
        }
      }

      // Check Interactive Room Props Click (below rack/cable/port priority)
      const propHitMeshes = roomProps.interactives.map((item) => item.hitMesh);
      const propHits = raycaster.intersectObjects(propHitMeshes);
      if (propHits.length > 0) {
        const propId = propHits[0].object.userData.roomPropId as RoomPropId | undefined;
        const prop = roomProps.interactives.find((item) => item.id === propId);
        if (prop) {
          triggerArmReach(walkStateRef.current, { worldTarget: propHits[0].point, duration: 0.72 });
          const reducedMotion = reducedMotionQuery?.matches ?? false;
          const result = roomProps.trigger(prop.id, { reducedMotion });

          if (prop.id === 'desk_lamp') sounds.playSwitchClick();
          else if (prop.id === 'chair_1' || prop.id === 'chair_2') sounds.playChairSwivel();
          else if (prop.id === 'coffee_maker') sounds.playBrewStart();
          else if (prop.id === 'cable_tester_cart' || prop.id === 'cable_tester_desk2') sounds.playTesterBeep();
          else sounds.playKeyClick();

          if (result.message) showToast(result.message);
          if (result.action === 'inspect' && result.modal) {
            releasePointerLock();
            setActivePropModal(result.modal);
          } else if (result.action === 'console') {
            releasePointerLock();
            const preferredOrder = ['S1', 'R1', 'WEB1', primaryWorkstationId];
            const targetDeviceId =
              preferredOrder.find((id) => sim.devices.has(id)) ?? Array.from(sim.devices.keys())[0];
            if (targetDeviceId) {
              liveRef.current.onOpenTerminal(targetDeviceId);
              showToast(`Connected crash-cart serial console to ${targetDeviceId}.`);
            }
          }

          setHoveredProp({ label: prop.label, hint: prop.getHint(roomProps.getState()) });
          return;
        }
      }

      // Check Wall Monitor click
      const socHits = raycaster.intersectObject(socScreen);
      if (socHits.length > 0 && liveRef.current.onOpenThreatMap) {
        triggerArmReach(walkStateRef.current, { worldTarget: socHits[0].point, duration: 0.6 });
        releasePointerLock();
        sounds.playKeyClick();
        liveRef.current.onOpenThreatMap();
        return;
      }
    };

    const handleClick = (event: MouseEvent) => {
      if (document.pointerLockElement === container) {
        interactAtNdc(0, 0);
        return;
      }
      // Ignore the click that ends an orbit or look drag.
      if (dragDistance > 6) return;
      const rect = container.getBoundingClientRect();
      const ndcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      interactAtNdc(ndcX, ndcY);
    };

    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('click', handleClick);

    // Mouse and touch rotate the same camera without treating a drag as a click.
    let dragPointer: number | null = null;
    let prevMouseX = 0;
    let prevMouseY = 0;
    let dragDistance = 0;

    const handlePointerDown = (e: PointerEvent) => {
      if (document.pointerLockElement === container) return;
      if (e.button !== 0 || !e.isPrimary || dragPointer !== null) return;
      dragPointer = e.pointerId;
      dragDistance = 0;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
      container.setPointerCapture(e.pointerId);
    };

    const releaseDrag = () => {
      const pointer = dragPointer;
      dragPointer = null;
      if (pointer !== null && container.hasPointerCapture(pointer)) container.releasePointerCapture(pointer);
    };
    const handlePointerEnd = (e: PointerEvent) => {
      if (e.pointerId === dragPointer) releaseDrag();
    };

    const handlePointerDrag = (e: PointerEvent) => {
      if (document.pointerLockElement === container) return;
      if (dragPointer !== e.pointerId) return;
      const deltaX = e.clientX - prevMouseX;
      const deltaY = e.clientY - prevMouseY;
      dragDistance += Math.abs(deltaX) + Math.abs(deltaY);
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;

      const activeCameraStyle = liveRef.current?.cameraStyle ?? 'firstPerson';
      if (activeCameraStyle === 'orbit') {
        const target = cameraTargetRef.current;
        const offset = target.pos.clone().sub(target.lookAt);
        const spherical = new THREE.Spherical().setFromVector3(offset);

        spherical.theta -= deltaX * 0.0055;
        spherical.phi = Math.max(0.08, Math.min(Math.PI / 2 - 0.04, spherical.phi - deltaY * 0.0055));

        offset.setFromSpherical(spherical);
        target.pos.copy(target.lookAt).add(offset);
      } else {
        applyLookDelta(
          walkStateRef.current,
          -deltaX * 0.0045,
          -deltaY * 0.0035,
          pressedKeys.has('alt'),
        );
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const activeCameraStyle = liveRef.current?.cameraStyle ?? 'firstPerson';
      if (activeCameraStyle === 'orbit') {
        const target = cameraTargetRef.current;
        const dir = target.pos.clone().sub(target.lookAt).normalize();
        const dist = target.pos.distanceTo(target.lookAt);
        const newDist = Math.max(1.1, Math.min(9.5, dist + e.deltaY * 0.0045));
        target.pos.copy(target.lookAt).add(dir.multiplyScalar(newDist));
      } else if (activeCameraStyle === 'thirdPerson') {
        walkStateRef.current.thirdPersonDistance = THREE.MathUtils.clamp(
          walkStateRef.current.thirdPersonDistance + e.deltaY * 0.0025,
          WALK_CONSTANTS.MIN_THIRD_PERSON_DIST,
          WALK_CONSTANTS.MAX_THIRD_PERSON_DIST,
        );
      }
    };

    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === container;
      setIsPointerLocked(locked);
      if (locked) {
        releaseDrag();
        runHoverRaycast(0, 0);
      }
    };

    const isTypingTarget = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return !!element && (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(element.tagName));
    };

    const movementKeys = new Set([
      'w',
      'a',
      's',
      'd',
      'arrowup',
      'arrowdown',
      'arrowleft',
      'arrowright',
      'shift',
      'q',
      'e',
      'alt',
      'f',
    ]);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        isTypingTarget(e.target) ||
        document.querySelector('dialog[open]') ||
        (liveRef.current?.cameraStyle ?? 'firstPerson') === 'orbit'
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (movementKeys.has(key)) {
        e.preventDefault();
        pressedKeys.add(key);
        if (key === 'f') {
          triggerArmReach(walkStateRef.current, { side: 'both', worldTarget: null, duration: 0.45 });
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };
    const handleWindowBlur = () => {
      pressedKeys.clear();
      touchDirections.current.clear();
      releaseDrag();
    };

    container.addEventListener('pointerdown', handlePointerDown);
    container.addEventListener('pointerup', handlePointerEnd);
    container.addEventListener('pointercancel', handlePointerEnd);
    container.addEventListener('lostpointercapture', handlePointerEnd);
    container.addEventListener('pointermove', handlePointerDrag);
    container.addEventListener('wheel', handleWheel, { passive: false });
    document.addEventListener('pointerlockchange', handlePointerLockChange);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleWindowBlur);

    // Pre-allocated scratch vectors for zero-GC animation ticks
    const _orbitLook = new THREE.Vector3();
    const _tpPos = new THREE.Vector3();
    const _walkInput = {
      forward: 0,
      right: 0,
      sprint: false,
      peek: 0,
      headTwistOnly: false,
      manualReach: false,
      reducedMotion: false,
    };

    // Animation & Kinematics Loop
    let animId: number;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const activeCameraStyle: CameraViewStyle = liveRef.current?.cameraStyle ?? 'firstPerson';
      const reducedMotion = reducedMotionQuery?.matches ?? false;
      const walkState = walkStateRef.current;

      let forwardInput = 0;
      let rightInput = 0;
      if (activeCameraStyle !== 'orbit') {
        forwardInput = Number(pressedKeys.has('w') || pressedKeys.has('arrowup')) - Number(pressedKeys.has('s') || pressedKeys.has('arrowdown'));
        rightInput = Number(pressedKeys.has('d') || pressedKeys.has('arrowright')) - Number(pressedKeys.has('a') || pressedKeys.has('arrowleft'));
        for (const direction of touchDirections.current.values()) {
          if (direction === 'arrowup') forwardInput++;
          else if (direction === 'arrowdown') forwardInput--;
          else if (direction === 'arrowleft') rightInput--;
          else if (direction === 'arrowright') rightInput++;
        }
      }

      _walkInput.forward = forwardInput;
      _walkInput.right = rightInput;
      _walkInput.sprint = activeCameraStyle !== 'orbit' && pressedKeys.has('shift');
      _walkInput.peek = activeCameraStyle !== 'orbit' ? Number(pressedKeys.has('e')) - Number(pressedKeys.has('q')) : 0;
      _walkInput.headTwistOnly = activeCameraStyle !== 'orbit' && pressedKeys.has('alt');
      _walkInput.manualReach = activeCameraStyle !== 'orbit' && pressedKeys.has('f');
      _walkInput.reducedMotion = reducedMotion;

      const walkStep = stepLabWalk(walkState, _walkInput, delta, labColliders);

      if (cameraRef.current) {
        const cam = cameraRef.current;
        const desiredFov = targetFov();
        if (snapPendingRef.current) {
          cam.fov = desiredFov;
          cam.updateProjectionMatrix();
        } else if (Math.abs(cam.fov - desiredFov) > 0.01) {
          cam.fov = THREE.MathUtils.damp(cam.fov, desiredFov, 12, delta);
          cam.updateProjectionMatrix();
        }

        if (activeCameraStyle === 'orbit') {
          const target = cameraTargetRef.current;
          cam.up.set(0, 1, 0);
          if (snapPendingRef.current) {
            cam.position.copy(target.pos);
            cam.lookAt(target.lookAt);
            snapPendingRef.current = false;
          } else {
            cam.position.lerp(target.pos, 1 - Math.exp(-9 * delta));
            _orbitLook.set(0, 0, -1).applyQuaternion(cam.quaternion).add(cam.position);
            _orbitLook.lerp(target.lookAt, 1 - Math.exp(-9 * delta));
            cam.lookAt(_orbitLook);
          }
        } else if (activeCameraStyle === 'firstPerson') {
          cam.up.set(0, 1, 0);
          cam.position.set(walkStep.eyeX, walkStep.eyeY, walkStep.eyeZ);
          cam.lookAt(
            walkStep.eyeX + walkStep.lookDirX,
            walkStep.eyeY + walkStep.lookDirY,
            walkStep.eyeZ + walkStep.lookDirZ,
          );
          if (Math.abs(walkStep.roll) > 1e-4) {
            cam.rotateZ(walkStep.roll);
          }
          snapPendingRef.current = false;
        } else {
          cam.up.set(0, 1, 0);
          _tpPos.set(walkStep.thirdPersonPosX, walkStep.thirdPersonPosY, walkStep.thirdPersonPosZ);
          if (snapPendingRef.current) {
            cam.position.copy(_tpPos);
            snapPendingRef.current = false;
          } else {
            cam.position.lerp(_tpPos, 1 - Math.exp(-14 * delta));
          }
          cam.lookAt(walkStep.thirdPersonLookX, walkStep.thirdPersonLookY, walkStep.thirdPersonLookZ);
        }
      }

      technicianRig.update(walkState, walkStep, activeCameraStyle, delta);

      // Smooth diagnostic room dimming & neon pulsing
      const diagActive = Boolean(liveRef.current.isDiagnosticMode);
      const activeRack = liveRef.current.selectedRack as 'Rack A' | 'Rack B';
      ambientLight.intensity = THREE.MathUtils.damp(ambientLight.intensity, diagActive ? 0.55 : 1.6, 6, delta);
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, diagActive ? 0.45 : 1.3, 6, delta);
      ceilingKeyLight.intensity = THREE.MathUtils.damp(ceilingKeyLight.intensity, diagActive ? 1.15 : 3.2, 6, delta);
      ceilingKeyLightB.intensity = THREE.MathUtils.damp(ceilingKeyLightB.intensity, diagActive ? 0.95 : 2.6, 6, delta);
      ceilingFillLight.intensity = THREE.MathUtils.damp(ceilingFillLight.intensity, diagActive ? 0.75 : 2.2, 6, delta);

      const elapsed = clock.elapsedTime;
      const propTick = roomProps.update(delta, elapsed, {
        deskLampLight,
        diagActive,
        reducedMotion,
      });
      if (propTick.brewJustFinished) {
        sounds.playSuccessBeep();
        showToast('Fresh pot of coffee is ready on the warming plate.');
      }

      for (const halo of diagnosticHaloMaterialsRef.current) {
        halo.mat.opacity = halo.baseOpacity * (0.78 + 0.22 * Math.sin(elapsed * 4.2 + halo.phase));
      }

      for (const [rackName, hGroup] of rackHighlightGroupsRef.current.entries()) {
        const shouldShow = diagActive && activeRack === rackName;
        hGroup.group.visible = shouldShow;
        if (shouldShow) {
          for (const mat of hGroup.mats) {
            mat.opacity = 0.7 + 0.25 * Math.sin(elapsed * 3.5);
          }
        }
      }

      // Signal photon pulses travelling along network cables
      if (liveRef.current.isSignalPulseActive || diagActive) {
        for (const pulse of pulseSpheresRef.current) {
          pulse.progress = (pulse.progress + delta * pulse.speed) % 1.0;
          const pos = pulse.curve.getPointAt(pulse.progress);
          pulse.mesh.position.copy(pos);
        }
      }

      // Chassis Slide Kinematics & Advanced Mechanics (Fans, Drives, PSUs, Lid, KVM, Power, Exploded Layers)
      for (const [unitId, data] of unitMap.entries()) {
        const isSlid = liveRef.current.slidOutUnitIds.includes(unitId);
        const isPowerOff = liveRef.current.powerOffUnits.includes(unitId);
        const isLidOff = liveRef.current.lidOpenUnits.includes(unitId);
        const isSelectedChassis = liveRef.current.selectedUnitId === unitId;

        // Dual hot-swap PSU redundancy & power loss calculation
        const unitEjectedPsus = (liveRef.current.ejectedPsus && liveRef.current.ejectedPsus[unitId]) || [];
        const isDualPsuUnit = !!(data.psus && data.psus.length > 0);
        const totalPsuCount = data.psus ? data.psus.length : 0;
        const activePsuCount = totalPsuCount - unitEjectedPsus.length;
        const hasTotalPowerLoss = isDualPsuUnit && activePsuCount <= 0;
        const isEffectivelyPoweredOff = isPowerOff || hasTotalPowerLoss;

        data.targetZ = isSlid ? data.zBase + 0.58 : data.zBase;

        // 1. Exponential smooth glide along rack rails
        data.group.position.z = THREE.MathUtils.damp(data.group.position.z, data.targetZ, 9, delta);

        // 2. Exploded layer separation (only the selected chassis; others reassemble)
        if (data.subLayers) {
          const separation = isSelectedChassis ? liveRef.current.explodedSeparation : 0;
          for (const layer of data.subLayers) {
            const targetY = layer.baseY + separation * layer.explodeMult * 0.18;
            layer.mesh.position.y = THREE.MathUtils.damp(layer.mesh.position.y, targetY, 8, delta);
          }
        }

        // 3. Top Lid Visibility
        if (data.lidMesh) {
          data.lidMesh.visible = !isLidOff;
        }

        // 4. Power Status LEDs
        for (const pLed of data.powerLeds) {
          const mat = pLed.material as THREE.MeshStandardMaterial;
          if (hasTotalPowerLoss) {
            mat.color.setHex(0x0f172a);
            mat.emissive.setHex(0x000000); // Dead power loss
          } else if (isPowerOff) {
            mat.color.setHex(0xf59e0b);
            mat.emissive.setHex(0x78350f); // Amber standby
          } else {
            mat.color.setHex(0x22c55e);
            mat.emissive.setHex(0x16a34a); // Operational green
          }
        }

        // 5. Spin internal cooling blower fans
        if (data.fans.length > 0) {
          if (!isEffectivelyPoweredOff) {
            const baseSpinSpeed = liveRef.current.isTurboFan ? 58 : isSlid ? 28 : 14;
            for (const fan of data.fans) {
              fan.rotation.z += delta * baseSpinSpeed;
            }
          }
        }

        // 6. Drive Caddies Ejection Kinematics
        const unitEjected = liveRef.current.ejectedDrives[unitId] || [];
        for (const d of data.drives) {
          const isDriveEjected = unitEjected.includes(d.driveIdx);
          const targetDriveZ = isDriveEjected ? d.baseZ + 0.14 : d.baseZ;
          d.mesh.position.z = THREE.MathUtils.damp(d.mesh.position.z, targetDriveZ, 12, delta);
        }

        // 7. Hot-Swap PSU Ejection Kinematics & LED status
        if (data.psus) {
          for (const p of data.psus) {
            const isPsuEjected = unitEjectedPsus.includes(p.psuIdx);
            const targetPsuZ = isPsuEjected ? p.baseZ - 0.16 : p.baseZ;
            p.mesh.position.z = THREE.MathUtils.damp(p.mesh.position.z, targetPsuZ, 12, delta);

            const psuLedMat = p.led.material as THREE.MeshStandardMaterial;
            if (isPsuEjected) {
              psuLedMat.color.setHex(0x1e293b);
              psuLedMat.emissive.setHex(0x000000); // Unpowered / unlatched
            } else if (activePsuCount === 1) {
              psuLedMat.color.setHex(0xf59e0b);
              psuLedMat.emissive.setHex(0xd97706); // Degraded single PSU amber warning
            } else {
              psuLedMat.color.setHex(0x22c55e);
              psuLedMat.emissive.setHex(0x16a34a); // Dual redundant green
            }
          }
        }

        // 8. Drive Activity LEDs
        if (data.leds.length > 0 && !isEffectivelyPoweredOff && Math.random() < 0.2) {
          const randomIdx = Math.floor(Math.random() * data.leds.length);
          const randomLed = data.leds[randomIdx];
          const isDriveEjected = unitEjected.includes(randomIdx);
          const ledMat = randomLed.material as THREE.MeshStandardMaterial;

          if (isDriveEjected) {
            ledMat.color.setHex(0xf59e0b);
            ledMat.emissive.setHex(0xd97706); // Warning amber
          } else {
            ledMat.color.setHex(Math.random() > 0.4 ? 0x22c55e : 0x0284c7);
            ledMat.emissive.setHex(Math.random() > 0.4 ? 0x16a34a : 0x0284c7);
          }
        }

        // 9. KVM Screen Fold Up / Down Hinge Kinematics
        if (data.kvmScreenGroup) {
          const targetAngle = isSlid && liveRef.current.isKvmFoldedUp ? -Math.PI * 0.42 : 0;
          data.kvmScreenGroup.rotation.x = THREE.MathUtils.damp(data.kvmScreenGroup.rotation.x, targetAngle, 8, delta);
        }
      }

      const labelElements = equipmentLabelElementsRef.current;
      if (equipmentLabelsVisibleRef.current) {
        const viewportWidth = container.clientWidth;
        const viewportHeight = container.clientHeight;
        const occupiedRects: Array<{ left: number; top: number; right: number; bottom: number }> = [];
        const cameraDirection = new THREE.Vector3();
        camera.getWorldDirection(cameraDirection);
        const { cameraPreset, focusedEquipmentId } = liveRef.current;
        const currentRack = cameraPreset === 'rack_a' ? 'Rack A' : cameraPreset === 'rack_b' ? 'Rack B' : null;

        for (const target of equipmentLabelTargetsRef.current.values()) {
          const element = labelElements.get(target.id);
          if (!element) continue;
          if ((currentRack && target.rack !== currentRack) || (focusedEquipmentId && target.id !== focusedEquipmentId) ||
              (target.rack && camera.position.z <= target.object.position.z + target.offset.z)) {
            element.style.opacity = '0';
            continue;
          }

          const worldPosition = target.object.localToWorld(target.offset.clone());
          const towardTarget = worldPosition.clone().sub(camera.position);
          const projected = worldPosition.clone().project(camera);
          const isInFront = cameraDirection.dot(towardTarget) > 0;
          const isOnScreen = projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 0.94 && Math.abs(projected.y) < 0.9;

          if (!isInFront || !isOnScreen) {
            element.style.opacity = '0';
            continue;
          }

          const anchorX = (projected.x * 0.5 + 0.5) * viewportWidth;
          const anchorY = (-projected.y * 0.5 + 0.5) * viewportHeight;
          const labelWidth = Math.min(152, Math.max(104, viewportWidth * 0.3));
          const labelHeight = 30;
          const left = Math.min(viewportWidth - labelWidth - 8, Math.max(8, anchorX + 18));
          const top = Math.min(viewportHeight - labelHeight - 8, Math.max(56, anchorY - labelHeight / 2));
          const rect = { left, top, right: left + labelWidth, bottom: top + labelHeight };
          const overlaps = occupiedRects.some(
            (placed) => rect.left < placed.right + 6 && rect.right + 6 > placed.left && rect.top < placed.bottom + 4 && rect.bottom + 4 > placed.top
          );

          if (overlaps) {
            element.style.opacity = '0';
            continue;
          }

          occupiedRects.push(rect);
          element.style.width = `${labelWidth}px`;
          element.style.opacity = '1';
          element.style.transform = `translate3d(${left}px, ${top}px, 0)`;

          const leader = element.querySelector<HTMLElement>('[data-equipment-leader]');
          if (leader) {
            const deltaX = anchorX - left;
            const deltaY = anchorY - (top + labelHeight / 2);
            leader.style.width = `${Math.hypot(deltaX, deltaY)}px`;
            leader.style.transform = `rotate(${Math.atan2(deltaY, deltaX)}rad)`;
          }
        }
      } else {
        for (const element of labelElements.values()) {
          element.style.opacity = '0';
        }
      }

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container || !renderer || !camera) return;
      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight;
      if (!newWidth || !newHeight) return;
      frameRoom(newWidth, newHeight);
      renderer.setSize(newWidth, newHeight);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('click', handleClick);
      releaseDrag();
      container.removeEventListener('pointerdown', handlePointerDown);
      container.removeEventListener('pointerup', handlePointerEnd);
      container.removeEventListener('pointercancel', handlePointerEnd);
      container.removeEventListener('lostpointercapture', handlePointerEnd);
      container.removeEventListener('pointermove', handlePointerDrag);
      container.removeEventListener('wheel', handleWheel);
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleWindowBlur);
      releasePointerLock();
      setIsPointerLocked(false);

      for (const glowMesh of diagnosticGlowMeshesRef.current) {
        glowMesh.geometry.dispose();
        if (Array.isArray(glowMesh.material)) {
          glowMesh.material.forEach((m) => m.dispose());
        } else {
          glowMesh.material.dispose();
        }
      }
      diagnosticGlowMeshesRef.current = [];
      diagnosticHaloMaterialsRef.current = [];

      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      for (const material of towerBadges) {
        material.map?.dispose();
        material.dispose();
      }
      for (const plate of rackPlates) {
        plate.geometry.dispose();
        plate.material.map?.dispose();
        plate.material.dispose();
      }
      for (const { geometry, material } of frameTrims) {
        geometry.dispose();
        material.dispose();
      }
      technicianRig.dispose();
      camera.removeFromParent();
      roomProps.dispose();
      setHoveredProp(null);
      setActivePropModal(null);
      envTarget.dispose();
      scene.environment = null;
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      terminalBackdrop.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onUnavailable);
      renderer.dispose();
      renderer.forceContextLoss();
    };
  }, [active, sim, scenarioId, primaryWorkstationId, hasSecondWorkstation, onUnavailable, releasePointerLock]);

  const handlePortClick = (marker: PortMarker) => {
    sounds.playKeyClick();
    const action = activateRackPort(sim, selectedPort, marker.portId);
    onSelectPort(action.selectedPort);
    showToast(action.message);

    if (action.kind === 'blocked') sounds.playErrorBeep();
    if (action.kind === 'connected') {
      const activeColorHex = CABLE_COLORS.find((c) => c.css === activeCableColor)?.hex ?? 0x2563eb;
      const linkKey = linkKeyOf(action.from, action.to);
      setCustomCableColors((prev) => ({ ...prev, [linkKey]: activeColorHex }));
      setSelectedCableKey(linkKey);
    } else if (action.kind === 'disconnected') {
      setSelectedCableKey(null);
    }
    if (action.kind === 'connected' || action.kind === 'disconnected') {
      sounds.playCableSnap();
      updateCablesAndLeds();
    }
  };

  liveRef.current = {
    cameraStyle,
    cameraPreset,
    focusedEquipmentId,
    slidOutUnitIds,
    ejectedDrives,
    ejectedPsus,
    lidOpenUnits,
    powerOffUnits,
    isTurboFan,
    isKvmFoldedUp,
    explodedSeparation,
    selectedUnitId,
    isSignalPulseActive,
    isDiagnosticMode,
    selectedRack,
    selectedPort,
    handlePortClick,
    toggleDriveEject,
    togglePsuEject,
    toggleChassisPower,
    onOpenTerminal,
    onOpenThreatMap,
    updateCablesAndLeds,
  };

  const selectedUnitSpec = useMemo(() => {
    return ALL_RACK_UNITS.find((u) => u.id === selectedUnitId) || ALL_RACK_UNITS[2];
  }, [selectedUnitId]);

  const diagnosticStats = useMemo(() => {
    let activeCount = 0;
    let downCount = 0;
    const peers = new Set<string>();

    const getRack = (devId: string): 'Rack A' | 'Rack B' | null => {
      const simDev = sim.devices.get(devId);
      if (simDev?.rack === 'Rack A' || simDev?.rack === 'Rack B') return simDev.rack;
      const spec = ALL_RACK_UNITS.find((u) => u.id === devId);
      return spec ? spec.rack : null;
    };

    for (const link of sim.links) {
      const [devAId, ifAName] = link.a.split(':');
      const [devBId, ifBName] = link.b.split(':');
      const rackA = getRack(devAId);
      const rackB = getRack(devBId);
      if (rackA !== selectedRack && rackB !== selectedRack) continue;

      const ifA = sim.devices.get(devAId)?.getInterface(ifAName);
      const ifB = sim.devices.get(devBId)?.getInterface(ifBName);
      if (ifA?.operUp && ifB?.operUp) {
        activeCount++;
      } else {
        downCount++;
      }
      peers.add(devAId);
      peers.add(devBId);
    }

    return {
      activeCount,
      downCount,
      peerList: Array.from(peers),
    };
  }, [sim, simRevision, sim.links, selectedRack]);

  const equipmentLabels = useMemo(() => [
    ...ALL_RACK_UNITS.map((unit) => ({ id: unit.id, name: unit.name })),
    { id: primaryWorkstationId, name: `Workstation ${primaryWorkstationId}` },
    ...(hasSecondWorkstation ? [{ id: 'PC-B', name: 'Sales Workstation PC-B' }] : []),
  ], [primaryWorkstationId, hasSecondWorkstation]);

  const toggleEquipmentLabels = () => {
    sounds.playKeyClick();
    setAreEquipmentLabelsVisible((current) => {
      const next = !current;
      equipmentLabelsVisibleRef.current = next;
      return next;
    });
  };

  if (!active) return null;

  return (
    <div className="relative w-full h-full select-none overflow-hidden bg-slate-950 font-sans" data-walking={cameraStyle !== 'orbit'}>
      {/* 3D WebGL Canvas */}
      <div ref={mountRef} className="room-canvas w-full h-full" />
      {cameraStyle !== 'orbit' && (
        <>
          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 z-[9] -translate-x-1/2 -translate-y-1/2 transition-transform duration-100 ${
              isPointerLocked || hoveredPort || hoveredDevice || hoveredProp ? 'h-3.5 w-3.5' : 'h-4 w-4 opacity-75'
            }`}
            aria-hidden="true"
          >
            <span className="absolute left-1/2 top-0 h-1.5 w-px -translate-x-1/2 bg-cyan-200/90" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-px -translate-x-1/2 bg-cyan-200/90" />
            <span className="absolute left-0 top-1/2 h-px w-1.5 -translate-y-1/2 bg-cyan-200/90" />
            <span className="absolute right-0 top-1/2 h-px w-1.5 -translate-y-1/2 bg-cyan-200/90" />
          </div>
          <div className="room-dpad" role="group" aria-label="Touch movement">
            {([
              ['arrowup', 'Move forward', ''],
              ['arrowleft', 'Move left', '-rotate-90'],
              ['arrowdown', 'Move back', 'rotate-180'],
              ['arrowright', 'Move right', 'rotate-90'],
            ] as const).map(([direction, label, rotation]) => (
              <button key={direction} type="button" className="ops-panel ops-button ops-icon" data-direction={direction} aria-label={label}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  touchDirections.current.set(event.pointerId, direction);
                }}
                onPointerUp={stopTouchMovement} onPointerCancel={stopTouchMovement} onLostPointerCapture={stopTouchMovement}>
                <ChevronUp className={rotation} aria-hidden="true" />
              </button>
            ))}
          </div>
        </>
      )}

      <div className="pointer-events-none absolute inset-0 z-[8] overflow-hidden" aria-hidden={!areEquipmentLabelsVisible}>
        {equipmentLabels.map((label) => (
          <div
            key={label.id}
            ref={(element) => {
              if (element) equipmentLabelElementsRef.current.set(label.id, element);
              else equipmentLabelElementsRef.current.delete(label.id);
            }}
            className="absolute left-0 top-0 h-[30px] opacity-0 transition-opacity duration-150 will-change-transform"
          >
            <span
              data-equipment-leader
              className="absolute left-0 top-1/2 h-px origin-left bg-cyan-300 shadow-[0_0_5px_rgba(103,232,249,0.95)] after:absolute after:-right-0.5 after:-top-[3px] after:h-2 after:w-2 after:rotate-45 after:border-r after:border-t after:border-cyan-200"
            />
            <span className="relative z-10 flex h-[30px] items-center gap-1.5 rounded-md border border-cyan-300/70 bg-slate-950/95 px-2 text-[10px] font-semibold text-cyan-50 shadow-[0_4px_16px_rgba(0,0,0,0.5)]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300 shadow-[0_0_6px_rgba(103,232,249,0.9)]" />
              <span className="font-mono text-cyan-300">{label.id}</span>
              <span className="truncate text-slate-300">{label.name}</span>
            </span>
          </div>
        ))}
      </div>

      {/* Room camera and display controls */}
      <div className="ops-panel room-camera" aria-label="Room camera tools" role="group">
        <div className="room-camera-tools">
          <label className="room-camera-select">
            <Camera aria-hidden="true" />
            <span className="sr-only">Room camera</span>
            <select value={cameraPreset === 'desk_2' && !hasSecondWorkstation ? 'firstPerson' : cameraPreset} onChange={(event) => {
              const view = event.currentTarget.value;
              if (view === 'firstPerson' || view === 'thirdPerson') setViewingStyle(view);
              else setCameraPreset(view as LabStationPreset);
            }}>
              <option value="firstPerson">First person</option>
              <option value="thirdPerson">Third person</option>
              <option value="overview">Room overview</option>
              <option value="rack_a">Rack A</option>
              <option value="rack_b">Rack B</option>
              <option value="rear">Rear servicing</option>
              <option value="kvm">KVM drawer</option>
              <option value="desk_1">{primaryWorkstationId} · Desk 1</option>
              {hasSecondWorkstation && <option value="desk_2">PC-B · Desk 2</option>}
              <option value="soc">Wall monitor</option>
            </select>
          </label>
          {cameraStyle !== 'orbit' && (
            <button
              type="button"
              className="ops-button ops-icon"
              onClick={togglePointerLock}
              aria-pressed={isPointerLocked}
              aria-label="Free-look mouse lock"
              title={isPointerLocked ? 'Unlock free-look mouse (Esc)' : 'Lock mouse for free-look'}
            >
              <Crosshair aria-hidden="true" />
            </button>
          )}
          {focusedWorkstationId && (
            <button
              type="button"
              className="ops-button ops-icon room-port-shortcut"
              aria-label={`${focusedWorkstationId} Ethernet port`}
              title={`${focusedWorkstationId} Ethernet port — attach or disconnect cable`}
              onClick={() => {
                const port = portMarkersRef.current.find((marker) => marker.portId === `${focusedWorkstationId}:Ethernet0`);
                if (port) handlePortClick(port);
              }}
            >
              <Cable aria-hidden="true" />
            </button>
          )}
          <button type="button" className="ops-button ops-icon" onClick={toggleEquipmentLabels} aria-pressed={areEquipmentLabelsVisible} aria-label="Equipment labels" title="Equipment labels">
            <Info aria-hidden="true" />
          </button>
          <button type="button" className="ops-button ops-icon" onClick={() => {
            sounds.playKeyClick();
            setIsDiagnosticMode(!isDiagnosticMode);
          }} aria-pressed={isDiagnosticMode} aria-label="Diagnostic cable view" title="Diagnostic cable view">
            <Activity aria-hidden="true" />
          </button>
        </div>
        {inspectedRack && (
          <label className="room-camera-select room-equipment-select">
            <Server aria-hidden="true" />
            <span className="sr-only">{inspectedRack} equipment</span>
            <select value={focusedEquipmentId} onChange={(event) => focusRackEquipment(inspectedRack, event.currentTarget.value)}>
              <option value="">{focusedEquipmentId ? 'Back to full rack' : 'Inspect equipment…'}</option>
              {ALL_RACK_UNITS.filter((unit) => unit.rack === inspectedRack).map((unit) => (
                <option key={unit.id} value={unit.id}>{`Slot ${unit.slot} · ${unit.id} — ${unit.name}`}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Diagnostic Mode HUD Bar (Rack Selector + Live Path Summary) */}
      {isDiagnosticMode && (
        <div className="ops-panel room-diagnostics flex flex-wrap items-center gap-2.5 border-emerald-500/50 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-cyan-300">
            <Activity className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span>DIAGNOSTIC TRACE</span>
          </div>

          <div className="flex items-center gap-1 pl-2 border-l border-slate-800">
            {(['Rack A', 'Rack B'] as const).map((rack) => (
              <button
                key={rack}
                type="button"
                onClick={() => {
                  sounds.playKeyClick();
                  setSelectedRack(rack);
                  showToast(`Diagnostic trace switched to ${rack}.`);
                }}
                className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold transition ${
                  selectedRack === rack
                    ? 'bg-cyan-400 text-slate-950 shadow-[0_0_10px_rgba(34,211,238,0.6)]'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {rack}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5 pl-2 border-l border-slate-800 text-[11px]">
            <span className="flex items-center gap-1 text-emerald-300 font-mono font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#00ff9d] shadow-[0_0_8px_#00ff9d]" />
              {diagnosticStats.activeCount} Active
            </span>
            {diagnosticStats.downCount > 0 && (
              <span className="flex items-center gap-1 text-amber-300 font-mono font-semibold">
                <span className="w-2 h-2 rounded-full bg-amber-500 shadow-[0_0_8px_#ff7b00]" />
                {diagnosticStats.downCount} Down
              </span>
            )}
          </div>
        </div>
      )}

      {/* Cable telemetry */}
      <div className="ops-panel room-cables flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
          <span className="text-slate-300">
            Spare Cables: <strong className="text-cyan-300 font-mono text-sm">{sim.spareCablesCount}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700">
          <span className="text-slate-400 text-[11px]">Active Color:</span>
          <span
            className="w-3.5 h-3.5 rounded-full border border-white/40 shadow-sm"
            style={{ backgroundColor: activeCableColor }}
            title={activeCableColor}
          />
        </div>

        {selectedCableKey && (
          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-700">
            <span className="text-cyan-300 font-mono text-[11px] truncate max-w-[140px]" title={selectedCableKey}>
              {selectedCableKey}
            </span>
            <button
              onClick={() => setSelectedCableKey(null)}
              className="text-slate-400 hover:text-white px-1"
            >
              ×
            </button>
          </div>
        )}

        {selectedPort && (
          <div className="flex items-center gap-2 pl-3 border-l border-slate-700">
            <span className="text-amber-300">Holding cable from:</span>
            <span className="font-mono bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/40 font-semibold">
              {selectedPort}
            </span>
            <button
              onClick={() => onSelectPort(null)}
              className="text-slate-400 hover:text-red-400 ml-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-red-950/60 transition"
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Hover Info Tooltip */}
      {hoveredPort && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-slate-900/95 border border-cyan-500/40 text-xs shadow-2xl pointer-events-none flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-cyan-400" />
          <div>
            <div className="text-cyan-300 font-mono font-semibold">{hoveredPort}</div>
            <div className="text-slate-400 text-[11px]">
              {sim.reservedPorts.has(hoveredPort)
                ? '⚠️ Reserved Port (Dust Cap Attached)'
                : 'Click to attach / disconnect cable'}
            </div>
          </div>
        </div>
      )}

      {hoveredDevice && !hoveredPort && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-slate-900/95 border border-indigo-500/40 text-xs shadow-2xl pointer-events-none flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-indigo-400" />
          <div>
            <div className="text-indigo-300 font-semibold">{hoveredDevice}</div>
            <div className="text-slate-400 text-[11px]">Click to inspect unit, slide rails, or eject drive</div>
          </div>
        </div>
      )}

      {hoveredProp && !hoveredPort && !hoveredDevice && (
        <div
          className="ops-panel absolute bottom-24 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 text-xs pointer-events-none whitespace-nowrap"
          role="status"
          aria-live="polite"
        >
          <span className="font-semibold text-slate-100">{hoveredProp.label}</span>
          <span className="mx-2 text-slate-500" aria-hidden="true">·</span>
          <span className="text-cyan-300">{hoveredProp.hint}</span>
        </div>
      )}

      {/* CONSOLIDATED BOTTOM INTERACTION DOCK */}
      <div className="room-dock" data-expanded={!isDockCollapsed}>
        {/* Collapse / Expand Toggle Tab */}
        <button
          onClick={() => {
            sounds.playKeyClick();
            setIsDockCollapsed(!isDockCollapsed);
          }}
          type="button"
          aria-expanded={!isDockCollapsed}
          aria-controls={isDockCollapsed ? undefined : 'room-tools'}
          className="ops-panel ops-button room-dock-toggle"
        >
          <Cpu aria-hidden="true" />
          <span>{isDockCollapsed ? 'Room tools' : 'Hide room tools'}</span>
          {isDockCollapsed ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        </button>

        {!isDockCollapsed && (
          <div id="room-tools" className="ops-panel room-dock-panel w-full">
            {/* Dock Navigation Tabs */}
            <div className="flex items-center justify-between px-4 py-2 bg-slate-950 border-b border-slate-800 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setActiveDockTab('chassis')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                    activeDockTab === 'chassis'
                      ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Chassis Mechanics & Rails</span>
                </button>

                <button
                  onClick={() => setActiveDockTab('cables')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                    activeDockTab === 'cables'
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Cable Studio & Palette</span>
                </button>

                <button
                  onClick={() => setActiveDockTab('catalog')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                    activeDockTab === 'catalog'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Server className="w-3.5 h-3.5" />
                  <span>Rack Equipment Catalog</span>
                </button>

                <button
                  onClick={() => setActiveDockTab('cameras')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg font-medium transition ${
                    activeDockTab === 'cameras'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Camera Angles</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-500 font-mono hidden md:block">
                {cameraStyle === 'orbit'
                  ? 'Click objects to interact · Drag to orbit · Scroll to zoom'
                  : 'WASD move · Drag/Lock look · Q/E sway · Alt head twist · F reach'}
              </div>
            </div>

            {/* TAB CONTENT 1: CHASSIS MECHANICS & RAILS */}
            {activeDockTab === 'chassis' && (
              <div className="p-4 flex flex-col gap-3 text-xs">
                {/* Unit Details Header */}
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/40">
                      <Cpu className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-white text-sm flex items-center gap-2">
                        <span>{selectedUnitSpec.name}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono border border-slate-700">
                          {selectedUnitSpec.rack} • Slot {selectedUnitSpec.slot} ({selectedUnitSpec.uHeight}U)
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-mono border ${
                            powerOffUnits.includes(selectedUnitSpec.id)
                              ? 'bg-amber-950 text-amber-300 border-amber-800'
                              : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                          }`}
                        >
                          {powerOffUnits.includes(selectedUnitSpec.id) ? 'STANDBY' : 'RUNNING'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{selectedUnitSpec.specs}</p>
                    </div>
                  </div>

                  {/* Unit Selector Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-slate-400 text-[11px] mr-1">Select Unit:</span>
                    {ALL_RACK_UNITS.filter((u) => u.canSlide || u.driveCount || u.isKvm).map((u) => (
                      <button
                        key={u.id}
                        onClick={() => {
                          sounds.playKeyClick();
                          setSelectedUnitId(u.id);
                          setSelectedRack(u.rack);
                        }}
                        className={`px-2 py-0.8 rounded text-[11px] font-mono transition ${
                          selectedUnitId === u.id
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {u.id}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Interactive Mechanical Controls Row */}
                <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Telescopic Slide Rails Button */}
                    {selectedUnitSpec.canSlide && (
                      <button
                        onClick={() => toggleSlideChassis(selectedUnitSpec.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-lg transition ${
                          slidOutUnitIds.includes(selectedUnitSpec.id)
                            ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-500/30'
                        }`}
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>{slidOutUnitIds.includes(selectedUnitSpec.id) ? 'Retract Rails' : 'Extend Rails (Slide Out)'}</span>
                      </button>
                    )}

                    {/* Top Cover / Lid Toggle */}
                    {selectedUnitSpec.canSlide && !selectedUnitSpec.isKvm && (
                      <button
                        onClick={() => toggleLid(selectedUnitSpec.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                          lidOpenUnits.includes(selectedUnitSpec.id)
                            ? 'bg-amber-600/30 border border-amber-500/50 text-amber-300'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                        }`}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{lidOpenUnits.includes(selectedUnitSpec.id) ? 'Replace Top Lid' : 'Remove Top Lid (Inspect Board)'}</span>
                      </button>
                    )}

                    {/* KVM Screen Fold Up Toggle */}
                    {selectedUnitSpec.isKvm && (
                      <button
                        onClick={() => {
                          sounds.playKeyClick();
                          setIsKvmFoldedUp(!isKvmFoldedUp);
                          showToast(isKvmFoldedUp ? 'Folded LCD display down.' : 'Flipped LCD display up 75° to view status.');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                          isKvmFoldedUp
                            ? 'bg-purple-600 text-white shadow-lg'
                            : 'bg-slate-800 text-purple-300 hover:bg-slate-700'
                        }`}
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>{isKvmFoldedUp ? 'Fold LCD Down' : 'Flip LCD Monitor Up'}</span>
                      </button>
                    )}

                    {/* Power Cycle Button */}
                    <button
                      onClick={() => toggleChassisPower(selectedUnitSpec.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                        powerOffUnits.includes(selectedUnitSpec.id)
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-red-400 border border-red-500/30'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{powerOffUnits.includes(selectedUnitSpec.id) ? 'Boot / Power Up' : 'Power Down'}</span>
                    </button>

                    {/* Fan Turbo Speed Toggle */}
                    <button
                      onClick={() => {
                        sounds.playFanSpool();
                        setIsTurboFan(!isTurboFan);
                        showToast(!isTurboFan ? '🌪️ Turbo Fan Mode Enabled: 14,500 RPM full blast.' : 'Fan speed returned to normal (4,500 RPM).');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                        isTurboFan
                          ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/30'
                          : 'bg-slate-800 hover:bg-slate-700 text-cyan-300'
                      }`}
                    >
                      <Wind className="w-3.5 h-3.5" />
                      <span>{isTurboFan ? 'Turbo Fan 14,500 RPM' : 'Normal Fan Speed'}</span>
                    </button>

                    {/* Open Console if device */}
                    {sim.devices.has(selectedUnitSpec.id) && (
                      <button
                        onClick={() => {
                          sounds.playKeyClick();
                          onOpenTerminal(selectedUnitSpec.id);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-mono text-xs flex items-center gap-1.5 transition border border-cyan-500/30"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>Open Console</span>
                      </button>
                    )}
                  </div>

                  {/* Exploded View Slider */}
                  <div className="flex items-center gap-2 pl-3 border-l border-slate-800">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-slate-400 text-[11px]">Exploded View:</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={explodedSeparation}
                      onChange={(e) => setExplodedSeparation(parseFloat(e.target.value))}
                      className="w-24 accent-indigo-500 h-1 bg-slate-800 rounded-lg cursor-pointer"
                    />
                    <span className="font-mono text-[10px] text-indigo-300 w-8">{Math.round(explodedSeparation * 100)}%</span>
                  </div>
                </div>

                {/* Hot-Swap Drive Bays Sub-Panel */}
                {selectedUnitSpec.driveCount && (
                  <div className="mt-1 p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-emerald-400" />
                      <span className="text-slate-300 font-medium text-[11px]">
                        Hot-Swap SAS Drive Trays ({selectedUnitSpec.driveCount} Bays):
                      </span>
                      <span className="text-[10px] text-slate-500">Click tray number to eject or latch back:</span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {Array.from({ length: selectedUnitSpec.driveCount }).map((_, dIdx) => {
                        const isEjected = (ejectedDrives[selectedUnitSpec.id] || []).includes(dIdx);
                        return (
                          <button
                            key={dIdx}
                            onClick={() => toggleDriveEject(selectedUnitSpec.id, dIdx)}
                            className={`px-2 py-0.5 rounded font-mono text-[10px] flex items-center gap-1 transition ${
                              isEjected
                                ? 'bg-amber-500 text-slate-950 font-bold border border-amber-400'
                                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                            }`}
                            title={`Drive #${dIdx + 1}: ${isEjected ? 'Ejected' : 'Latched in backplane'}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${isEjected ? 'bg-amber-950' : 'bg-emerald-400'}`} />
                            <span>#{dIdx + 1}</span>
                            {isEjected && <span className="text-[9px] uppercase">OUT</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Hot-Swap Dual Power Supplies (PSUs) Sub-Panel */}
                {selectedUnitSpec.hasDualPsu && (
                  <div className="mt-1 p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-400" />
                      <span className="text-slate-300 font-medium text-[11px]">
                        Dual Hot-Swap Power Supplies (PSU 1 & PSU 2):
                      </span>
                      {(() => {
                        const ejected = ejectedPsus[selectedUnitSpec.id] || [];
                        if (ejected.length === 0) {
                          return (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                              ● Dual AC Redundant (Online)
                            </span>
                          );
                        } else if (ejected.length === 1) {
                          return (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                              ▲ Degraded Redundancy (N+0 Active)
                            </span>
                          );
                        } else {
                          return (
                            <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] font-semibold">
                              ✕ Total Power Loss (Offline)
                            </span>
                          );
                        }
                      })()}
                    </div>

                    <div className="flex items-center gap-2">
                      {[0, 1].map((pIdx) => {
                        const isEjected = (ejectedPsus[selectedUnitSpec.id] || []).includes(pIdx);
                        return (
                          <button
                            key={pIdx}
                            onClick={() => togglePsuEject(selectedUnitSpec.id, pIdx)}
                            className={`px-2.5 py-1 rounded-lg font-mono text-[11px] flex items-center gap-1.5 transition ${
                              isEjected
                                ? 'bg-amber-600/30 border border-amber-500/50 text-amber-300'
                                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700'
                            }`}
                            title={`PSU #${pIdx + 1}: ${isEjected ? 'Ejected / Unlatched' : 'Latched in Rear Bay'}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${isEjected ? 'bg-amber-500' : 'bg-emerald-400 shadow-sm shadow-emerald-400/50'}`} />
                            <span>PSU #{pIdx + 1}</span>
                            <span className="text-[10px] text-slate-400 font-sans">
                              {isEjected ? '(Unlatched)' : '(Online)'}
                            </span>
                          </button>
                        );
                      })}
                      <button
                        onClick={() => setCameraPreset('rear')}
                        className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-800/60 text-[10px] font-medium transition"
                        title="Focus camera on rear I/O and power supplies"
                      >
                        Inspect Rear Bay
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 2: CABLE STUDIO & PALETTE */}
            {activeDockTab === 'cables' && (
              <div className="p-4 flex flex-col gap-3 text-xs">
                {/* Top Controls Row */}
                <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-slate-400 text-xs font-semibold flex items-center gap-1.5">
                      <Cable className="w-4 h-4 text-cyan-400" /> Palette:
                    </span>
                    {CABLE_COLORS.map((c) => {
                      const isSelected = activeCableColor === c.css;
                      return (
                        <button
                          key={c.id}
                          onClick={() => {
                            sounds.playKeyClick();
                            setActiveCableColor(c.css);
                            if (selectedCableKey) {
                              handleColorSelectedCable(c.hex);
                            } else {
                              showToast(`Selected ${c.label} (${c.role}) for next cables.`);
                            }
                          }}
                          className={`group relative flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition ${
                            isSelected
                              ? 'bg-slate-800 border-white text-white font-bold shadow-md'
                              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                            style={{ backgroundColor: c.css }}
                          />
                          <span className="text-[11px]">{c.label}</span>
                          {isSelected && <Check className="w-3 h-3 text-white ml-0.5" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Hex Color Picker */}
                  <div className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
                    <input
                      type="color"
                      value={customHexInput}
                      onChange={(e) => {
                        setCustomHexInput(e.target.value);
                        setActiveCableColor(e.target.value);
                        if (selectedCableKey) {
                          handleColorSelectedCable(parseInt(e.target.value.replace('#', '0x'), 16));
                        }
                      }}
                      className="w-7 h-7 rounded border border-slate-700 cursor-pointer bg-transparent"
                      title="Custom Color Picker"
                    />
                    <input
                      type="text"
                      value={customHexInput}
                      onChange={(e) => {
                        setCustomHexInput(e.target.value);
                        if (/^#[0-9A-Fa-f]{6}$/.test(e.target.value)) {
                          setActiveCableColor(e.target.value);
                          if (selectedCableKey) {
                            handleColorSelectedCable(parseInt(e.target.value.replace('#', '0x'), 16));
                          }
                        }
                      }}
                      className="w-16 px-1.5 py-0.5 bg-slate-950 border border-slate-800 rounded text-cyan-300 font-mono text-[11px]"
                    />
                  </div>
                </div>

                {/* Cable Options, Batch Tools & Inspector */}
                <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
                  {/* Selected Cable Inspector Card */}
                  {selectedCableKey ? (
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-cyan-950/40 border border-cyan-500/40 text-xs">
                      <span className="text-cyan-300 font-semibold flex items-center gap-1">
                        <Cable className="w-3.5 h-3.5" /> Selected Cable:
                      </span>
                      <span className="font-mono bg-cyan-950 text-cyan-300 px-2 py-0.5 rounded border border-cyan-800 font-semibold">
                        {selectedCableKey}
                      </span>
                      <button
                        onClick={() => {
                          const hex = CABLE_COLORS.find((c) => c.css === activeCableColor)?.hex || 0x2563eb;
                          handleColorSelectedCable(hex);
                        }}
                        className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-medium text-[11px]"
                      >
                        Apply Active Color
                      </button>
                      <button
                        onClick={() => {
                          const [pA] = selectedCableKey.split('|');
                          const res = sim.disconnectLink(pA);
                          if (res.ok) {
                            sounds.playCableSnap();
                            setSelectedCableKey(null);
                            updateCablesAndLeds();
                            showToast(`Unplugged cable ${selectedCableKey}`);
                          } else {
                            sounds.playErrorBeep();
                            showToast(`⚠️ ${res.reason || 'Cannot unplug cable'}`);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-red-950 hover:bg-red-900 text-red-300 border border-red-800 text-[11px]"
                      >
                        Unplug
                      </button>
                      <button
                        onClick={() => setSelectedCableKey(null)}
                        className="text-slate-400 hover:text-white px-1 ml-1"
                      >
                        Close
                      </button>
                    </div>
                  ) : (
                    <div className="text-slate-400 text-[11px] flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Click any cable directly in the 3D server room to customize its jacket color & tension.</span>
                    </div>
                  )}

                  {/* Batch Tools & Controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Cable Styling Presets */}
                    <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-950 border border-slate-800">
                      <span className="text-slate-400 text-[11px] font-semibold px-1">Presets:</span>
                      <button
                        onClick={() => handleApplyCablePreset('vlan_standard')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-medium transition"
                        title="VLAN Standards (Trunk: Aqua, Sales: Amber, Tech: Blue, Web: Emerald)"
                      >
                        VLAN Standard
                      </button>
                      <button
                        onClick={() => handleApplyCablePreset('datacenter_fabric')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 text-[11px] font-medium transition"
                        title="DC Fabric (Cyan Core, Deep Blue Host, Orange Storage)"
                      >
                        DC Fabric
                      </button>
                      <button
                        onClick={() => handleApplyCablePreset('san_storage')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-medium transition"
                        title="SAN Storage (Fiber Orange SAN, Aqua Uplink, Amber LAN)"
                      >
                        SAN Storage
                      </button>
                      <button
                        onClick={() => handleApplyCablePreset('high_contrast')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-rose-300 text-[11px] font-medium transition"
                        title="High-Contrast Audit (Polar White, Vivid Yellow, Cyan, Crimson)"
                      >
                        High-Contrast
                      </button>
                    </div>

                    {/* 3D Velcro Cable Combs Toggle */}
                    <button
                      onClick={() => {
                        sounds.playLatchClick();
                        setShowCableCombs(!showCableCombs);
                        showToast(!showCableCombs ? 'Added 3D velcro cable management combs along cable runs.' : 'Removed velcro cable combs.');
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition ${
                        showCableCombs
                          ? 'bg-cyan-950/80 text-cyan-300 border-cyan-600 shadow-sm shadow-cyan-600/30'
                          : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                      }`}
                      title="Toggle 3D velcro cable management grouping combs along spans"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>{showCableCombs ? 'Velcro Combs: On' : 'Velcro Combs: Off'}</span>
                    </button>

                    {/* TIA-606-C Standards Auto-Color */}
                    <button
                      onClick={handleApplyTiaStandards}
                      className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-lg shadow-cyan-600/20 transition"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>TIA-606-C</span>
                    </button>

                    {/* Apply Active Color to All Cables */}
                    <button
                      onClick={() => {
                        const hex = CABLE_COLORS.find((c) => c.css === activeCableColor)?.hex || 0x2563eb;
                        handleRecolorAllCables(hex);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition"
                    >
                      <Sparkles className="w-3 h-3 text-amber-400" />
                      <span>Color All</span>
                    </button>

                    {/* Cable Sag / Droop Slider */}
                    <div className="flex items-center gap-1.5 pl-2 border-l border-slate-800">
                      <span className="text-slate-400 text-[11px]">Sag:</span>
                      <input
                        type="range"
                        min="0.10"
                        max="0.55"
                        step="0.02"
                        value={customCableTension}
                        onChange={(e) => setCustomCableTension(parseFloat(e.target.value))}
                        className="w-16 accent-cyan-400 h-1 bg-slate-800 rounded-lg cursor-pointer"
                        title="Cable Slack / Catenary Curve"
                      />
                    </div>

                    {/* Diagnostic Neon Path Mode Toggle */}
                    <button
                      onClick={() => {
                        sounds.playKeyClick();
                        const next = !isDiagnosticMode;
                        setIsDiagnosticMode(next);
                        showToast(
                          next
                            ? `Diagnostic View enabled: tracing neon cable paths for ${selectedRack}.`
                            : 'Diagnostic View disabled.'
                        );
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition ${
                        isDiagnosticMode
                          ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500 shadow-sm shadow-emerald-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-emerald-300'
                      }`}
                      title="Toggle Diagnostic Neon Path Highlighting for the selected rack"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      <span>{isDiagnosticMode ? `Diagnostic: ${selectedRack}` : 'Diagnostic View'}</span>
                    </button>

                    {/* Signal Pulse Toggle */}
                    <button
                      onClick={() => {
                        sounds.playKeyClick();
                        setIsSignalPulseActive(!isSignalPulseActive);
                        showToast(!isSignalPulseActive ? 'Active packet light pulses enabled.' : 'Packet pulses paused.');
                      }}
                      className={`p-1.5 rounded-lg border transition ${
                        isSignalPulseActive
                          ? 'bg-cyan-950 text-cyan-300 border-cyan-800'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                      title="Toggle animated packet pulses"
                    >
                      <Zap className="w-3.5 h-3.5" />
                    </button>

                    {/* Reset to Defaults */}
                    <button
                      onClick={() => {
                        sounds.playKeyClick();
                        setCustomCableColors({});
                        setSelectedCableKey(null);
                        showToast('Reset all cables to enterprise role standards.');
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition"
                      title="Reset all colors to default standards"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 3: RACK EQUIPMENT CATALOG */}
            {activeDockTab === 'catalog' && (
              <div className="p-4 flex flex-col gap-3 text-xs max-h-56 overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Rack A Column */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col gap-2">
                    <div className="font-bold text-cyan-300 flex items-center justify-between border-b border-slate-800 pb-1.5">
                      <span>Rack A (Production Infrastructure)</span>
                      <span className="text-[10px] text-slate-500 font-mono">19" 42U Standard Cage</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {ALL_RACK_UNITS.filter((u) => u.rack === 'Rack A').map((u) => (
                        <div
                          key={u.id}
                          onClick={() => {
                            sounds.playKeyClick();
                            setSelectedUnitId(u.id);
                            setSelectedRack(u.rack);
                            setActiveDockTab('chassis');
                          }}
                          className={`p-2 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                            selectedUnitId === u.id
                              ? 'bg-indigo-950/60 border-indigo-500/60 text-white'
                              : 'bg-slate-900/60 border-slate-800/80 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-xs flex items-center gap-1.5">
                              <span className="font-mono text-cyan-400 text-[11px]">{u.id}</span>
                              <span>{u.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate max-w-sm">{u.specs}</div>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono shrink-0">
                            Slot {u.slot} • {u.uHeight}U
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Rack B Column */}
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col gap-2">
                    <div className="font-bold text-cyan-300 flex items-center justify-between border-b border-slate-800 pb-1.5">
                      <span>Rack B (SAN Storage & Redundant Core)</span>
                      <span className="text-[10px] text-slate-500 font-mono">19" 42U Standard Cage</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {ALL_RACK_UNITS.filter((u) => u.rack === 'Rack B').map((u) => (
                        <div
                          key={u.id}
                          onClick={() => {
                            sounds.playKeyClick();
                            setSelectedUnitId(u.id);
                            setSelectedRack(u.rack);
                            setActiveDockTab('chassis');
                          }}
                          className={`p-2 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                            selectedUnitId === u.id
                              ? 'bg-indigo-950/60 border-indigo-500/60 text-white'
                              : 'bg-slate-900/60 border-slate-800/80 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-xs flex items-center gap-1.5">
                              <span className="font-mono text-cyan-400 text-[11px]">{u.id}</span>
                              <span>{u.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate max-w-sm">{u.specs}</div>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono shrink-0">
                            Slot {u.slot} • {u.uHeight}U
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 4: CAMERA ANGLES */}
            {activeDockTab === 'cameras' && (
              <div className="flex flex-col gap-3 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <div className="font-bold text-white">Viewing style</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">Choose a studio camera or walk through the server room.</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Viewing style">
                    {([
                      ['firstPerson', 'First Person'],
                      ['thirdPerson', 'Third Person'],
                      ['orbit', 'Orbit / Studio'],
                    ] as const).map(([style, label]) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => setViewingStyle(style)}
                        aria-pressed={cameraStyle === style}
                        className={`min-h-9 whitespace-nowrap rounded-lg border px-3 py-1.5 font-semibold transition ${
                          cameraStyle === style
                            ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {cameraStyle !== 'orbit' && (
                  <div className="rounded-lg border border-cyan-900/70 bg-cyan-950/30 px-3 py-2 font-mono text-[11px] text-cyan-200">
                    WASD / Arrows: walk · Drag or Crosshair Lock: look · Q / E: side-to-side sway · Alt: head-only twist · F: outstretch arms · Shift: brisk walk
                    {cameraStyle === 'thirdPerson' ? ' · Scroll: camera distance' : ''}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-400">Snap into station view:</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setCameraPreset('overview')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-emerald-600/30 hover:text-emerald-300"
                    >
                      Full Room Overview
                    </button>
                    <button
                      onClick={() => setCameraPreset('rack_a')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-cyan-600/30 hover:text-cyan-300"
                    >
                      Rack A
                    </button>
                    <button
                      onClick={() => setCameraPreset('rack_b')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-cyan-600/30 hover:text-cyan-300"
                    >
                      Rack B
                    </button>
                    <button
                      onClick={() => setCameraPreset('rear')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-amber-600/30 hover:text-amber-300"
                    >
                      Rear Servicing
                    </button>
                    <button
                      onClick={() => setCameraPreset('kvm')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-purple-600/30 hover:text-purple-300"
                    >
                      KVM Console
                    </button>
                    <button
                      onClick={() => setCameraPreset('desk_1')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-emerald-600/30 hover:text-emerald-300"
                    >
                      {primaryWorkstationId} · Desk 1
                    </button>
                    {hasSecondWorkstation && (
                      <button
                        onClick={() => setCameraPreset('desk_2')}
                        className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-amber-600/30 hover:text-amber-300"
                      >
                        PC-B · Desk 2
                      </button>
                    )}
                    <button
                      onClick={() => setCameraPreset('soc')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-slate-300 transition hover:bg-sky-600/30 hover:text-sky-300"
                    >
                      Wall SOC Monitor
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle Controls Legend */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-10 hidden md:flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-[11px] text-slate-300">
        <span>
          {cameraStyle === 'orbit'
            ? 'Drag to orbit · Scroll to zoom'
            : isPointerLocked
              ? 'WASD move · Mouse look · Click interact · Q/E sway · Alt head twist · F reach · Esc unlock'
              : 'WASD move · Drag or lock to look · Q/E sway · Alt head twist · F reach'}
        </span>
      </div>

      {/* Interactive Toast Notifications */}
      {toastMessage && (
        <div className="ops-panel room-toast" role="status"><span>{toastMessage}</span></div>
      )}

      {/* Interactive Room Prop Close-Up Inspector Dialogs */}
      {activePropModal && (
        <RoomPropInspectorDialog
          kind={activePropModal}
          sim={sim}
          isDiagnosticMode={isDiagnosticMode}
          onToggleDiagnosticMode={() => setIsDiagnosticMode((prev) => !prev)}
          onOpenTerminal={onOpenTerminal}
          onClose={() => setActivePropModal(null)}
        />
      )}
    </div>
  );
};
