import * as THREE from 'three';
import { createRackPlate } from './rackPresentation';

type Vec3 = [number, number, number];

export type RoomPropId =
  | 'whiteboard'
  | 'pinboard'
  | 'desk_lamp'
  | 'coffee_maker'
  | 'chair_1'
  | 'chair_2'
  | 'crash_laptop'
  | 'cable_tester_cart'
  | 'cable_tester_desk2';

export type RoomPropModalKind = 'whiteboard' | 'pinboard' | 'cable_tester';

export interface RoomPropsState {
  lampOn: boolean;
  isBrewing: boolean;
  brewProgress: number;
  coffeeLevel: number;
  brewCount: number;
  chairSpins: Record<'chair_1' | 'chair_2', number>;
}

export interface RoomPropInteractive {
  id: RoomPropId;
  kind: 'inspect' | 'tactile' | 'tool';
  label: string;
  getHint: (state: RoomPropsState) => string;
  hitMesh: THREE.Mesh;
}

export interface RoomPropTriggerResult {
  action: 'tactile' | 'inspect' | 'console';
  message?: string;
  modal?: RoomPropModalKind;
}

export interface RoomPropsUpdateOptions {
  deskLampLight?: THREE.PointLight | null;
  diagActive?: boolean;
  reducedMotion?: boolean;
}

export interface RoomPropsOptions {
  hasSecondWorkstation?: boolean;
  maxAnisotropy?: number;
}

const BREW_DURATION_SEC = 5.0;

export function createRoomProps(options: RoomPropsOptions = {}) {
  const { hasSecondWorkstation = true, maxAnisotropy = 4 } = options;

  const roomProps = new THREE.Group();
  roomProps.name = 'Server room fixtures';

  // Shared primitive geometries (all disposed on teardown)
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cylinderGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
  const sphereGeometry = new THREE.SphereGeometry(0.5, 14, 12);
  const coneGeometry = new THREE.CylinderGeometry(0.24, 0.5, 1, 16);
  const shoulderGeometry = new THREE.CylinderGeometry(0.29, 0.5, 1, 16);
  const customGeometries: THREE.BufferGeometry[] = [
    boxGeometry,
    cylinderGeometry,
    sphereGeometry,
    coneGeometry,
    shoulderGeometry,
  ];

  // Shared invisible hit-proxy material (visible stays true so Raycaster picks it up)
  const hitProxyMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });

  // Shared PBR material palette with varied roughness & metalness
  const steel = new THREE.MeshStandardMaterial({ color: 0x576477, metalness: 0.48, roughness: 0.55 });
  const brushedAluminum = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.28 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.18 });
  const sheet = new THREE.MeshStandardMaterial({ color: 0x364456, metalness: 0.25, roughness: 0.72 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x1a2433, metalness: 0.35, roughness: 0.75 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0b111b, roughness: 0.92, metalness: 0.04 });
  const fabricDark = new THREE.MeshStandardMaterial({ color: 0x202938, roughness: 0.94, metalness: 0.02 });
  const meshBack = new THREE.MeshStandardMaterial({ color: 0x151d2b, roughness: 0.88, metalness: 0.08 });
  const warmWood = new THREE.MeshStandardMaterial({ color: 0x6b4b34, roughness: 0.64, metalness: 0.04 });
  const oakFrame = new THREE.MeshStandardMaterial({ color: 0x8a6142, roughness: 0.74, metalness: 0.02 });
  const cardboard = new THREE.MeshStandardMaterial({ color: 0x9e7b56, roughness: 0.94, metalness: 0.0 });
  const cardboardDark = new THREE.MeshStandardMaterial({ color: 0x826343, roughness: 0.95, metalness: 0.0 });
  const packingTape = new THREE.MeshStandardMaterial({ color: 0xc9b18a, roughness: 0.42, metalness: 0.04 });
  const ceramicWhite = new THREE.MeshStandardMaterial({ color: 0xe7e2d8, roughness: 0.26, metalness: 0.04 });
  const ceramicTerracotta = new THREE.MeshStandardMaterial({ color: 0xb85d43, roughness: 0.72, metalness: 0.02 });
  const ceramicTeal = new THREE.MeshStandardMaterial({ color: 0x2b7a78, roughness: 0.24, metalness: 0.05 });
  const coffeeLiquid = new THREE.MeshStandardMaterial({ color: 0x22130b, roughness: 0.14, metalness: 0.08 });
  const glassCarafe = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
  });
  const soil = new THREE.MeshStandardMaterial({ color: 0x2b2019, roughness: 0.98, metalness: 0.0 });
  const leafDark = new THREE.MeshStandardMaterial({ color: 0x2a5a3a, roughness: 0.56, metalness: 0.04 });
  const leafLight = new THREE.MeshStandardMaterial({ color: 0x457b4e, roughness: 0.52, metalness: 0.04 });
  const paperWhite = new THREE.MeshStandardMaterial({ color: 0xebe8df, roughness: 0.88, metalness: 0.0 });
  const cartBlue = new THREE.MeshStandardMaterial({ color: 0x2b4560, metalness: 0.42, roughness: 0.52 });
  const binBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.48, metalness: 0.08 });
  const binSlate = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.54, metalness: 0.12 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd99b26, metalness: 0.3, roughness: 0.54 });
  const safetyYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.18, roughness: 0.46 });
  const red = new THREE.MeshStandardMaterial({
    color: 0xc62828,
    emissive: 0x661010,
    emissiveIntensity: 0.22,
    roughness: 0.38,
  });
  const binderRed = new THREE.MeshStandardMaterial({ color: 0x992b2b, roughness: 0.72, metalness: 0.04 });
  const binderTeal = new THREE.MeshStandardMaterial({ color: 0x1f6b70, roughness: 0.72, metalness: 0.04 });
  const binderNavy = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.74, metalness: 0.04 });
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.92, metalness: 0.0 });
  const lampShade = new THREE.MeshStandardMaterial({ color: 0x1b2432, metalness: 0.55, roughness: 0.36 });
  const lampGlow = new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false });
  const coffeeLedMat = new THREE.MeshBasicMaterial({ color: 0xf87171, toneMapped: false });
  const green = new THREE.MeshBasicMaterial({ color: 0x7ce2aa });
  const cyanLed = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  const display = new THREE.MeshBasicMaterial({ color: 0x183f3b });
  const testerDisplayMat = new THREE.MeshBasicMaterial({ color: 0x1f5c52, toneMapped: false });
  const stickyYellow = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.84, metalness: 0.0 });
  const stickyCoral = new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.84, metalness: 0.0 });
  const stickyMint = new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.84, metalness: 0.0 });

  const cableColors = [
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.48, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.48, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.48, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.48, metalness: 0.1 }),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.52, metalness: 0.08 }),
  ];

  const materials: THREE.Material[] = [
    hitProxyMaterial,
    steel,
    brushedAluminum,
    chrome,
    sheet,
    trim,
    rubber,
    fabricDark,
    meshBack,
    warmWood,
    oakFrame,
    cardboard,
    cardboardDark,
    packingTape,
    ceramicWhite,
    ceramicTerracotta,
    ceramicTeal,
    coffeeLiquid,
    glassCarafe,
    soil,
    leafDark,
    leafLight,
    paperWhite,
    cartBlue,
    binBlue,
    binSlate,
    yellow,
    safetyYellow,
    red,
    binderRed,
    binderTeal,
    binderNavy,
    corkMat,
    lampShade,
    lampGlow,
    coffeeLedMat,
    green,
    cyanLed,
    display,
    testerDisplayMat,
    stickyYellow,
    stickyCoral,
    stickyMint,
    ...cableColors,
  ];
  const textures: THREE.Texture[] = [];
  const plates: NonNullable<ReturnType<typeof createRackPlate>>[] = [];
  const batches: THREE.InstancedMesh[] = [];
  const interactives: RoomPropInteractive[] = [];

  // Interactive runtime state
  const state: RoomPropsState = {
    lampOn: true,
    isBrewing: false,
    brewProgress: 0,
    coffeeLevel: 0.48,
    brewCount: 0,
    chairSpins: { chair_1: 0, chair_2: 0 },
  };
  const chairSpinDir: Record<'chair_1' | 'chair_2', number> = { chair_1: 1, chair_2: -1 };
  const chairPivots = new Map<'chair_1' | 'chair_2', THREE.Group>();
  let brewElapsed = 0;
  let warmSteamResidual = 0;
  let laptopWakeTimer = 0;
  let testerFlashTimer = 0;

  const trackGeometry = <T extends THREE.BufferGeometry>(geo: T): T => {
    customGeometries.push(geo);
    return geo;
  };

  const trackMaterial = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const registerInteractive = (
    parent: THREE.Group,
    id: RoomPropId,
    kind: RoomPropInteractive['kind'],
    label: string,
    getHint: RoomPropInteractive['getHint'],
    position: Vec3,
    size: Vec3,
  ) => {
    const hitMesh = new THREE.Mesh(boxGeometry, hitProxyMaterial);
    hitMesh.name = `Interactive hitbox: ${id}`;
    hitMesh.position.set(...position);
    hitMesh.scale.set(...size);
    hitMesh.userData.roomPropId = id;
    parent.add(hitMesh);
    interactives.push({ id, kind, label, getHint, hitMesh });
    return hitMesh;
  };

  const createCanvasPanel = (
    widthPx: number,
    heightPx: number,
    widthM: number,
    heightM: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    panelOptions?: { emissive?: boolean; roughness?: number; metalness?: number },
  ) => {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (!canvas) return null;
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    draw(ctx, widthPx, heightPx);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    textures.push(texture);

    const material = panelOptions?.emissive
      ? trackMaterial(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }))
      : trackMaterial(
          new THREE.MeshStandardMaterial({
            map: texture,
            roughness: panelOptions?.roughness ?? 0.65,
            metalness: panelOptions?.metalness ?? 0.04,
          }),
        );
    const geometry = trackGeometry(new THREE.PlaneGeometry(widthM, heightM));
    return new THREE.Mesh(geometry, material);
  };

  const fixture = (name: string, position: Vec3, rotationY = 0) => {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(...position);
    group.rotation.y = rotationY;
    roomProps.add(group);
    return group;
  };

  const part = (
    group: THREE.Group,
    material: THREE.Material,
    position: Vec3,
    size: Vec3,
    geometry: THREE.BufferGeometry = boxGeometry,
    rotation?: Vec3,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.scale.set(...size);
    if (rotation) mesh.rotation.set(...rotation);
    group.add(mesh);
    return mesh;
  };

  const repeat = (
    group: THREE.Group,
    material: THREE.Material,
    size: Vec3,
    positions: Vec3[],
    tilt = 0,
    geometry: THREE.BufferGeometry = boxGeometry,
  ) => {
    const mesh = new THREE.InstancedMesh(geometry, material, positions.length);
    const transform = new THREE.Object3D();
    transform.scale.set(...size);
    transform.rotation.x = tilt;
    positions.forEach((position, index) => {
      transform.position.set(...position);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    batches.push(mesh);
    return mesh;
  };

  const label = (group: THREE.Group, text: string, accent: string, position: Vec3, width: number, height: number) => {
    if (typeof document === 'undefined') return;
    const plate = createRackPlate(text, accent, width, height);
    if (!plate) return;
    plate.position.set(...position);
    group.add(plate);
    plates.push(plate);
  };

  // =========================================================================
  // 1. CORE SERVER ROOM INFRASTRUCTURE FIXTURES
  // =========================================================================

  const cooling = fixture('CRAC cooling cabinet', [3.42, 0, -2.96]);
  part(cooling, trim, [0, 0.065, 0], [1.12, 0.13, 0.32]);
  part(cooling, sheet, [0, 1.09, 0], [1.24, 1.96, 0.35]);
  part(cooling, steel, [0, 2.08, 0], [1.27, 0.055, 0.37]);
  part(cooling, steel, [0, 1.85, 0.181], [1.15, 0.26, 0.022]);
  label(cooling, 'CRAC 01', '#7dd3fc', [-0.26, 1.85, 0.196], 0.5, 0.12);
  part(cooling, rubber, [0.35, 1.86, 0.195], [0.22, 0.1, 0.018]);
  part(cooling, display, [0.33, 1.86, 0.207], [0.135, 0.045, 0.005]);
  part(cooling, green, [0.41, 1.86, 0.208], [0.015, 0.015, 0.006]);
  part(cooling, rubber, [0, 1.1, 0.183], [1.08, 1.12, 0.025]);
  repeat(
    cooling,
    steel,
    [1.035, 0.035, 0.035],
    Array.from({ length: 18 }, (_, i) => [0, 0.59 + i * 0.059, 0.202]),
    -0.35,
  );
  part(cooling, trim, [0, 0.33, 0.183], [1.08, 0.31, 0.018]);
  part(cooling, steel, [0.38, 0.34, 0.199], [0.19, 0.03, 0.021]);

  const panel = fixture('Electrical distribution and conduit', [-3.57, 0, -3.09]);
  for (const x of [-0.15, 0.15]) {
    part(panel, steel, [x, 2.83, 0.055], [0.046, 1.4, 0.046], cylinderGeometry);
    repeat(
      panel,
      trim,
      [0.09, 0.045, 0.088],
      [2.45, 3.02, 3.45].map((y) => [x, y, 0.047]),
    );
  }
  part(panel, trim, [0, 1.8, 0.095], [0.76, 0.86, 0.19]);
  part(panel, sheet, [0, 1.8, 0.2], [0.71, 0.8, 0.043]);
  label(panel, 'POWER / PDU', '#fbbf24', [0, 2.01, 0.224], 0.59, 0.11);
  part(panel, yellow, [-0.22, 1.65, 0.227], [0.115, 0.09, 0.012]);
  part(panel, steel, [0.24, 1.72, 0.233], [0.034, 0.14, 0.038]);

  const extinguisher = fixture('Wall-mounted fire extinguisher', [-4.34, 0, -3.09]);
  label(extinguisher, 'FIRE', '#f87171', [0, 1.84, 0.02], 0.32, 0.12);
  part(extinguisher, trim, [0, 1.05, 0.028], [0.25, 0.63, 0.045]);
  part(extinguisher, red, [0, 1.01, 0.18], [0.23, 0.4, 0.23], cylinderGeometry);
  part(extinguisher, red, [0, 1.23, 0.18], [0.22, 0.07, 0.22], shoulderGeometry);
  part(extinguisher, steel, [0, 1.3, 0.18], [0.085, 0.1, 0.085], cylinderGeometry);
  part(extinguisher, rubber, [-0.042, 1.365, 0.18], [0.18, 0.028, 0.06]);
  label(extinguisher, 'CO₂', '#f8fafc', [0, 1.04, 0.297], 0.14, 0.067);
  const hose = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.032, 1.31, 0.18),
    new THREE.Vector3(0.15, 1.28, 0.18),
    new THREE.Vector3(0.16, 1.11, 0.186),
    new THREE.Vector3(0.115, 0.94, 0.2),
  ]);
  const hoseGeometry = trackGeometry(new THREE.TubeGeometry(hose, 12, 0.016, 6, false));
  extinguisher.add(new THREE.Mesh(hoseGeometry, rubber));

  const ladder = fixture('Overhead ladder tray', [-1.8, 3.16, -0.6]);
  for (const x of [-0.28, 0.28]) {
    part(ladder, yellow, [x, 0, 0], [0.055, 0.1, 5]);
    repeat(
      ladder,
      steel,
      [0.045, 1, 0.045],
      [-1.92, 1.35].map((z) => [x, 0.54, z]),
    );
  }
  repeat(
    ladder,
    yellow,
    [0.55, 0.035, 0.047],
    Array.from({ length: 21 }, (_, i) => [0, -0.022, (i - 10) * 0.238]),
  );
  for (const x of [-0.165, -0.11, -0.055]) {
    part(ladder, trim, [x, 0.018, 0], [0.044, 4.94, 0.044], cylinderGeometry).rotation.x = Math.PI / 2;
  }
  repeat(
    ladder,
    steel,
    [0.21, 0.018, 0.045],
    [-2.1, -1.05, 0, 1.05, 2.1].map((z) => [-0.11, 0.043, z]),
  );

  for (const [x, z] of [
    [-1.8, 0.92],
    [-0.3, -0.56],
    [-3.27, 0.92],
  ]) {
    const grille = fixture('Raised-floor airflow tile', [x, 0, z]);
    part(grille, trim, [0, 0.006, 0], [0.67, 0.014, 0.4]);
    part(grille, rubber, [0, 0.014, 0], [0.607, 0.006, 0.34]);
    repeat(
      grille,
      steel,
      [0.568, 0.007, 0.011],
      Array.from({ length: 13 }, (_, i) => [0, 0.02, (i - 6) * 0.025]),
    );
  }

  // =========================================================================
  // 2. ERGONOMIC TASK CHAIRS (SPLIT BASE + SPINNING SEAT PIVOT) & DESK CLUTTER
  // =========================================================================

  const buildTaskChair = (
    name: string,
    id: 'chair_1' | 'chair_2',
    chairLabel: string,
    position: Vec3,
    rotationY: number,
  ) => {
    const chair = fixture(name, position, 0);

    // Stationary 5-spoke rolling star base grounded at y = 0
    for (let i = 0; i < 5; i++) {
      const angle = (i * Math.PI * 2) / 5;
      const dx = Math.sin(angle);
      const dz = Math.cos(angle);
      part(chair, chrome, [dx * 0.14, 0.068, dz * 0.14], [0.034, 0.024, 0.28], boxGeometry, [0, angle, 0]);
      part(chair, rubber, [dx * 0.27, 0.028, dz * 0.27], [0.052, 0.052, 0.052], cylinderGeometry, [0, 0, Math.PI / 2]);
      part(chair, trim, [dx * 0.27, 0.052, dz * 0.27], [0.04, 0.028, 0.04], cylinderGeometry);
    }
    // Pneumatic gas lift cylinder & base hub
    part(chair, chrome, [0, 0.26, 0], [0.052, 0.36, 0.052], cylinderGeometry);
    part(chair, trim, [0, 0.14, 0], [0.072, 0.16, 0.072], cylinderGeometry);

    // Upper rotating seat/backrest/armrest assembly
    const seatPivot = new THREE.Group();
    seatPivot.name = `${name} seat pivot`;
    seatPivot.rotation.y = rotationY;
    chair.add(seatPivot);
    chairPivots.set(id, seatPivot);

    // Under-seat mechanism & adjustment lever
    part(seatPivot, trim, [0, 0.44, 0.01], [0.22, 0.05, 0.24]);
    part(seatPivot, chrome, [0.16, 0.43, 0.02], [0.12, 0.012, 0.012], boxGeometry, [0, 0, -0.15]);
    part(seatPivot, rubber, [0.22, 0.42, 0.02], [0.05, 0.018, 0.028]);
    // Contoured seat pan & fabric cushion
    part(seatPivot, trim, [0, 0.47, 0], [0.48, 0.032, 0.46]);
    part(seatPivot, fabricDark, [0, 0.505, 0.005], [0.47, 0.055, 0.45]);
    // Backrest spine + curved lumbar mesh back
    part(seatPivot, trim, [0, 0.54, 0.22], [0.07, 0.18, 0.05], boxGeometry, [-0.24, 0, 0]);
    part(seatPivot, trim, [0, 0.78, 0.25], [0.44, 0.46, 0.038], boxGeometry, [-0.1, 0, 0]);
    part(seatPivot, meshBack, [0, 0.78, 0.238], [0.38, 0.39, 0.026], boxGeometry, [-0.1, 0, 0]);
    // Lumbar support band
    part(seatPivot, steel, [0, 0.67, 0.258], [0.4, 0.05, 0.024], boxGeometry, [-0.1, 0, 0]);
    // T-shaped armrests
    for (const side of [-1, 1]) {
      part(seatPivot, chrome, [side * 0.245, 0.57, 0.02], [0.028, 0.2, 0.034]);
      part(seatPivot, rubber, [side * 0.255, 0.675, 0.0], [0.068, 0.026, 0.25]);
    }

    registerInteractive(
      chair,
      id,
      'tactile',
      chairLabel,
      (s) => (Math.abs(s.chairSpins[id]) > 0.6 ? 'Click to spin faster' : 'Click to spin chair'),
      [0, 0.62, 0.04],
      [0.6, 0.88, 0.58],
    );

    return chair;
  };

  const mugHandleGeo = trackGeometry(new THREE.TorusGeometry(0.026, 0.007, 8, 14, Math.PI));
  const headsetBandGeo = trackGeometry(new THREE.TorusGeometry(0.082, 0.011, 8, 18, Math.PI));
  const consoleCoilGeo = trackGeometry(new THREE.TorusGeometry(0.055, 0.006, 8, 22));

  const addMug = (group: THREE.Group, pos: Vec3, bodyMat: THREE.Material, rotY = 0) => {
    const mug = new THREE.Group();
    mug.position.set(...pos);
    mug.rotation.y = rotY;
    group.add(mug);
    part(mug, corkMat, [0, 0.004, 0], [0.105, 0.008, 0.105], cylinderGeometry);
    part(mug, bodyMat, [0, 0.058, 0], [0.078, 0.1, 0.078], cylinderGeometry);
    part(mug, coffeeLiquid, [0, 0.102, 0], [0.066, 0.014, 0.066], cylinderGeometry);
    const handle = new THREE.Mesh(mugHandleGeo, bodyMat);
    handle.position.set(0.036, 0.058, 0);
    handle.rotation.z = -Math.PI / 2;
    mug.add(handle);
    return mug;
  };

  const addTrashBin = (name: string, pos: Vec3) => {
    const bin = fixture(name, pos);
    const binBodyGeo = trackGeometry(new THREE.CylinderGeometry(0.145, 0.11, 0.31, 16, 1, false));
    part(bin, trim, [0, 0.155, 0], [1, 1, 1], binBodyGeo);
    part(bin, rubber, [0, 0.298, 0], [0.27, 0.02, 0.27], cylinderGeometry);
    const rimGeo = trackGeometry(new THREE.TorusGeometry(0.146, 0.008, 8, 20));
    const rim = new THREE.Mesh(rimGeo, steel);
    rim.position.set(0, 0.31, 0);
    rim.rotation.x = Math.PI / 2;
    bin.add(rim);
    part(bin, paperWhite, [-0.035, 0.26, 0.02], [0.065, 0.055, 0.06], sphereGeometry);
    part(bin, paperWhite, [0.042, 0.24, -0.025], [0.058, 0.052, 0.062], sphereGeometry);
  };

  // Desk 1 Chair & Under-Desk Fixtures
  buildTaskChair('Workstation 1 ergonomic chair', 'chair_1', 'Desk 1 ergonomic chair', [0.62, 0, 1.48], -0.34);
  addTrashBin('Desk 1 waste bin', [0.96, 0, 0.62]);

  // Anti-fatigue rubber workstation mat under Desk 1 chair
  const desk1Mat = fixture('Anti-fatigue floor mat', [0.55, 0, 1.38]);
  part(desk1Mat, rubber, [0, 0.007, 0], [1.04, 0.014, 0.78]);
  part(desk1Mat, trim, [0, 0.012, 0], [0.98, 0.006, 0.72]);

  // Desk 1 Tabletop Clutter (surface y = 0.83, Desk 1 centered at [0.5, 0, 0.65])
  const desk1Clutter = fixture('Desk 1 personal workspace props', [0.5, 0, 0.65]);
  part(desk1Clutter, fabricDark, [0.05, 0.832, 0.14], [0.76, 0.004, 0.34]);
  part(desk1Clutter, trim, [0.29, 0.844, 0.155], [0.062, 0.026, 0.106]);
  part(desk1Clutter, brushedAluminum, [0.29, 0.858, 0.122], [0.012, 0.012, 0.022]);
  part(desk1Clutter, cyanLed, [0.29, 0.848, 0.205], [0.036, 0.005, 0.005]);

  // Articulated Warm Desk Lamp (back-left corner — interactive toggle!)
  const lamp = new THREE.Group();
  lamp.position.set(-0.54, 0.83, -0.27);
  lamp.rotation.y = 0.62;
  desk1Clutter.add(lamp);
  part(lamp, lampShade, [0, 0.014, 0], [0.16, 0.028, 0.16], cylinderGeometry);
  part(lamp, brushedAluminum, [0, 0.145, -0.02], [0.018, 0.26, 0.018], cylinderGeometry, [-0.18, 0, 0]);
  part(lamp, chrome, [0, 0.27, -0.045], [0.034, 0.034, 0.034], sphereGeometry);
  part(lamp, brushedAluminum, [0, 0.36, 0.045], [0.016, 0.24, 0.016], cylinderGeometry, [0.75, 0, 0]);
  part(lamp, lampShade, [0, 0.41, 0.145], [0.14, 0.11, 0.14], coneGeometry, [0.42, 0, 0]);
  part(lamp, lampGlow, [0, 0.365, 0.162], [0.105, 0.018, 0.105], cylinderGeometry, [0.42, 0, 0]);
  registerInteractive(
    lamp,
    'desk_lamp',
    'tactile',
    'Articulated desk lamp',
    (s) => (s.lampOn ? 'Click to switch lamp off' : 'Click to switch lamp on'),
    [0, 0.24, 0.05],
    [0.26, 0.48, 0.32],
  );

  // Ceramic Coffee Mug on coaster
  addMug(desk1Clutter, [0.48, 0.83, 0.09], ceramicTeal, -0.5);

  // Open Engineering Notebook with handwritten-style canvas pages + pen
  const notebook = new THREE.Group();
  notebook.position.set(-0.43, 0.83, 0.16);
  notebook.rotation.y = 0.22;
  desk1Clutter.add(notebook);
  part(notebook, binderNavy, [0, 0.008, 0], [0.24, 0.016, 0.18]);
  const notebookPage = createCanvasPanel(
    256,
    192,
    0.225,
    0.165,
    (ctx, w, h) => {
      ctx.fillStyle = '#f4f0e4';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      for (let y = 24; y < h; y += 14) {
        ctx.beginPath();
        ctx.moveTo(8, y);
        ctx.lineTo(w - 8, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('SHIFT NOTES', 14, 22);
      ctx.fillStyle = '#1d4ed8';
      ctx.font = '10px monospace';
      ctx.fillText('VLAN 10: .10.0/24', 14, 42);
      ctx.fillText('VLAN 20: .20.0/24', 14, 58);
      ctx.fillText('Gi0/1 -> TRUNK', 14, 74);
      ctx.fillStyle = '#b91c1c';
      ctx.fillText('! Check R1 NAT', 14, 102);
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 2;
      ctx.strokeRect(142, 34, 42, 24);
      ctx.strokeRect(198, 74, 42, 24);
      ctx.beginPath();
      ctx.moveTo(184, 46);
      ctx.lineTo(219, 46);
      ctx.lineTo(219, 74);
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.fillText('R1', 156, 50);
      ctx.fillText('S1', 212, 90);
    },
    { roughness: 0.88 },
  );
  if (notebookPage) {
    notebookPage.rotation.x = -Math.PI / 2;
    notebookPage.position.set(0, 0.0175, 0);
    notebook.add(notebookPage);
  }
  part(notebook, binBlue, [0.02, 0.023, 0.01], [0.011, 0.145, 0.011], cylinderGeometry, [0, 0.35, Math.PI / 2]);
  part(notebook, chrome, [0.09, 0.023, -0.015], [0.009, 0.022, 0.009], coneGeometry, [0, 0.35, -Math.PI / 2]);

  // Over-ear Noise-Canceling Headset resting on desk
  const headset = new THREE.Group();
  headset.position.set(0.45, 0.83, -0.22);
  headset.rotation.y = -0.55;
  desk1Clutter.add(headset);
  const band = new THREE.Mesh(headsetBandGeo, trim);
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 0.036, 0);
  headset.add(band);
  for (const side of [-1, 1]) {
    part(headset, fabricDark, [side * 0.078, 0.034, 0.02], [0.044, 0.068, 0.078], cylinderGeometry, [0, 0, Math.PI / 2]);
    part(headset, rubber, [side * 0.058, 0.034, 0.02], [0.018, 0.064, 0.074], cylinderGeometry, [0, 0, Math.PI / 2]);
  }

  // Coiled Console Rollover Cable on front-left edge
  const coil = new THREE.Mesh(consoleCoilGeo, cableColors[1]);
  coil.rotation.x = Math.PI / 2;
  coil.position.set(-0.56, 0.838, 0.32);
  desk1Clutter.add(coil);
  const coil2 = new THREE.Mesh(consoleCoilGeo, cableColors[1]);
  coil2.rotation.x = Math.PI / 2;
  coil2.position.set(-0.555, 0.848, 0.315);
  coil2.scale.setScalar(0.92);
  desk1Clutter.add(coil2);

  // Small Potted Desk Succulent
  const deskPlant = new THREE.Group();
  deskPlant.position.set(-0.32, 0.83, -0.29);
  desk1Clutter.add(deskPlant);
  part(deskPlant, ceramicTerracotta, [0, 0.04, 0], [0.088, 0.08, 0.088], cylinderGeometry);
  part(deskPlant, soil, [0, 0.078, 0], [0.076, 0.012, 0.076], cylinderGeometry);
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7;
    part(
      deskPlant,
      i % 2 === 0 ? leafDark : leafLight,
      [Math.cos(a) * 0.022, 0.105, Math.sin(a) * 0.022],
      [0.022, 0.065, 0.01],
      boxGeometry,
      [Math.sin(a) * 0.45, -a, -Math.cos(a) * 0.45],
    );
  }

  // Sticky notes stuck to Desk 1 monitor bezel
  part(desk1Clutter, stickyYellow, [-0.33, 1.01, -0.118], [0.065, 0.065, 0.003], boxGeometry, [0, 0, 0.09]);
  part(desk1Clutter, stickyCoral, [0.335, 1.24, -0.118], [0.062, 0.062, 0.003], boxGeometry, [0, 0, -0.07]);
  part(desk1Clutter, stickyMint, [0.34, 1.155, -0.118], [0.06, 0.06, 0.003], boxGeometry, [0, 0, 0.05]);

  // Desk 2 Chair & Distinct Clutter (only when Desk 2 / PC-B exists in the scenario)
  if (hasSecondWorkstation) {
    buildTaskChair('Workstation 2 ergonomic chair', 'chair_2', 'Desk 2 ergonomic chair', [2.04, 0, -0.02], 0.28);
    addTrashBin('Desk 2 waste bin', [1.66, 0, -0.85]);

    const desk2Clutter = fixture('Desk 2 personal workspace props', [2.16, 0, -0.82]);
    part(desk2Clutter, fabricDark, [0.04, 0.832, 0.14], [0.74, 0.004, 0.34]);
    part(desk2Clutter, trim, [0.29, 0.844, 0.15], [0.062, 0.026, 0.104]);
    part(desk2Clutter, brushedAluminum, [-0.52, 0.935, 0.08], [0.074, 0.21, 0.074], cylinderGeometry);
    part(desk2Clutter, trim, [-0.52, 1.05, 0.08], [0.064, 0.036, 0.064], cylinderGeometry);
    addMug(desk2Clutter, [-0.41, 0.83, 0.25], ceramicWhite, 0.9);
    part(desk2Clutter, binderRed, [0.46, 0.852, -0.18], [0.26, 0.042, 0.2], boxGeometry, [0, -0.16, 0]);
    part(desk2Clutter, binderNavy, [0.45, 0.892, -0.17], [0.24, 0.036, 0.19], boxGeometry, [0, 0.08, 0]);
    part(desk2Clutter, stickyYellow, [0.46, 0.916, -0.17], [0.075, 0.012, 0.075], boxGeometry, [0, 0.24, 0]);

    // Handheld yellow cable tester on Desk 2 (interactive!)
    const tester = new THREE.Group();
    tester.position.set(0.49, 0.83, 0.21);
    tester.rotation.y = -0.42;
    desk2Clutter.add(tester);
    part(tester, safetyYellow, [0, 0.018, 0], [0.09, 0.036, 0.165]);
    part(tester, rubber, [0, 0.018, 0], [0.098, 0.028, 0.172]);
    part(tester, testerDisplayMat, [0, 0.038, -0.032], [0.064, 0.006, 0.056]);
    part(tester, trim, [0, 0.038, 0.038], [0.064, 0.008, 0.048]);
    registerInteractive(
      tester,
      'cable_tester_desk2',
      'tool',
      'Handheld cable tester',
      () => 'Click to run live cable continuity test',
      [0, 0.04, 0],
      [0.18, 0.1, 0.24],
    );

    part(desk2Clutter, stickyYellow, [-0.335, 1.22, -0.118], [0.064, 0.064, 0.003], boxGeometry, [0, 0, -0.08]);
    part(desk2Clutter, stickyMint, [0.335, 1.03, -0.118], [0.06, 0.06, 0.003], boxGeometry, [0, 0, 0.06]);
  }

  // =========================================================================
  // 3. FLOOR CABLE PROTECTOR RAMP (AISLE BETWEEN RACK A AND DESK 1)
  // =========================================================================

  const ramp = fixture('Floor cable protector ramp', [-0.98, 0, 0.92]);
  part(ramp, rubber, [0, 0.013, 0], [0.22, 0.026, 0.74]);
  part(ramp, safetyYellow, [0, 0.027, 0], [0.095, 0.006, 0.72]);
  repeat(
    ramp,
    rubber,
    [0.082, 0.005, 0.032],
    Array.from({ length: 8 }, (_, i) => [0, 0.031, -0.28 + i * 0.08]),
  );

  // =========================================================================
  // 4. LEFT WALL: TOPOLOGY WHITEBOARD, CORK PINBOARD, SPARE CABLE HANGER
  // =========================================================================

  const whiteboard = fixture('Network topology whiteboard', [-4.88, 1.68, -0.35], Math.PI / 2);
  part(whiteboard, brushedAluminum, [0, 0, 0.012], [1.9, 1.12, 0.024]);
  const wbFace = createCanvasPanel(
    1024,
    592,
    1.82,
    1.04,
    (ctx, w, h) => {
      ctx.fillStyle = '#eceff3';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(140, 120, 260, 140);
      ctx.fillRect(580, 280, 280, 150);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 34px monospace';
      ctx.fillText('CORE TOPOLOGY & SHIFT HANDOFF', 38, 56);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(36, 72);
      ctx.lineTo(w - 36, 72);
      ctx.stroke();

      const drawNode = (x: number, y: number, bw: number, bh: number, title: string, sub: string, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 5;
        ctx.strokeRect(x, y, bw, bh);
        ctx.fillStyle = color;
        ctx.font = 'bold 26px monospace';
        ctx.fillText(title, x + 16, y + 36);
        ctx.fillStyle = '#334155';
        ctx.font = '19px monospace';
        ctx.fillText(sub, x + 16, y + 66);
      };

      drawNode(76, 114, 210, 86, 'R1 · ISR', '192.168.10.1', '#0369a1');
      drawNode(76, 268, 210, 86, 'S1 · 2960', 'VLAN 10 / 20', '#0f766e');
      drawNode(380, 124, 190, 82, 'WEB1', 'DMZ / Apache', '#1d4ed8');
      drawNode(380, 268, 190, 82, 'PC-A / PC-B', 'Fa0/1 · Fa0/2', '#b45309');

      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(180, 200);
      ctx.lineTo(180, 268);
      ctx.moveTo(286, 156);
      ctx.lineTo(380, 156);
      ctx.moveTo(286, 310);
      ctx.lineTo(380, 310);
      ctx.stroke();

      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('802.1Q TRUNK (Gi0/1)', 194, 240);

      ctx.fillStyle = '#b91c1c';
      ctx.font = 'bold 26px monospace';
      ctx.fillText('MAINTENANCE WINDOW 02:00 UTC', 610, 126);
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 3;
      ctx.strokeRect(600, 96, 386, 44);

      ctx.fillStyle = '#1e293b';
      ctx.font = '22px monospace';
      const items = [
        '[x] Verify S1 Gi0/1 trunk',
        '[x] Label Rack A / B units',
        '[ ] Replace WEB1 Bay 3 SSD',
        '[ ] Audit auth.log brute force',
        '[ ] Patch SQLi on /login.php',
      ];
      items.forEach((line, idx) => {
        ctx.fillStyle = line.startsWith('[x]') ? '#15803d' : '#1e293b';
        ctx.fillText(line, 612, 196 + idx * 44);
      });

      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('CALL NOC ON-CALL x4412 BEFORE REBOOTING R1!', 56, 476);
      ctx.fillStyle = '#475569';
      ctx.font = '18px monospace';
      ctx.fillText('Spare Cat6 on wall rack ->  |  Fluke tester on crash cart', 56, 524);

      ctx.fillStyle = '#fde047';
      ctx.fillRect(790, 444, 86, 86);
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('COFFEE', 804, 474);
      ctx.fillText('FILTER', 804, 496);
      ctx.fillText('LOW!!', 804, 518);

      ctx.fillStyle = '#fda4af';
      ctx.fillRect(894, 456, 82, 82);
      ctx.fillStyle = '#1e293b';
      ctx.fillText('RACK B', 906, 488);
      ctx.fillText('KEY #4', 906, 510);
    },
    { roughness: 0.28, metalness: 0.05 },
  );
  if (wbFace) {
    wbFace.position.set(0, 0, 0.026);
    whiteboard.add(wbFace);
  }
  part(whiteboard, brushedAluminum, [0, -0.57, 0.052], [1.4, 0.022, 0.076]);
  part(whiteboard, binBlue, [-0.36, -0.548, 0.054], [0.13, 0.018, 0.018], cylinderGeometry, [0, 0, Math.PI / 2]);
  part(whiteboard, red, [-0.18, -0.548, 0.054], [0.13, 0.018, 0.018], cylinderGeometry, [0, 0, Math.PI / 2]);
  part(whiteboard, rubber, [0.0, -0.548, 0.054], [0.13, 0.018, 0.018], cylinderGeometry, [0, 0, Math.PI / 2]);
  part(whiteboard, fabricDark, [0.34, -0.536, 0.052], [0.14, 0.044, 0.048]);
  part(whiteboard, red, [-0.84, 0.45, 0.032], [0.034, 0.034, 0.014], cylinderGeometry, [Math.PI / 2, 0, 0]);
  part(whiteboard, binBlue, [0.84, 0.45, 0.032], [0.034, 0.034, 0.014], cylinderGeometry, [Math.PI / 2, 0, 0]);
  registerInteractive(
    whiteboard,
    'whiteboard',
    'inspect',
    'Network topology whiteboard',
    () => 'Click for close-up topology and live mission board',
    [0, -0.01, 0.05],
    [1.92, 1.18, 0.14],
  );

  // Cork Bulletin Board & Shift Roster
  const pinboard = fixture('Cork bulletin board and shift roster', [-4.88, 1.66, 1.38], Math.PI / 2);
  part(pinboard, oakFrame, [0, 0, 0.014], [1.08, 0.84, 0.028]);
  const corkFace = createCanvasPanel(
    512,
    400,
    1.0,
    0.76,
    (ctx, w, h) => {
      ctx.fillStyle = '#9c734b';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const px = (i * 73) % w;
        const py = (i * 131) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(120, 82, 46, 0.45)' : 'rgba(186, 146, 102, 0.35)';
        ctx.fillRect(px, py, 4, 3);
      }
      const drawSheet = (x: number, y: number, sw: number, sh: number, header: string, color: string, lines: string[]) => {
        ctx.fillStyle = '#f8f6f0';
        ctx.fillRect(x, y, sw, sh);
        ctx.fillStyle = color;
        ctx.fillRect(x, y, sw, 26);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(header, x + 8, y + 18);
        ctx.fillStyle = '#334155';
        ctx.font = '11px monospace';
        lines.forEach((l, i) => ctx.fillText(l, x + 8, y + 44 + i * 16));
      };
      drawSheet(24, 26, 210, 174, 'ON-CALL ROSTER', '#0369a1', [
        'MON-TUE: A. CHEN',
        'WED-THU: M. PATEL',
        'FRI-SUN: J. SCOTT',
        'BACKUP:  K. OKAFOR',
        '----------------',
        'PAGER:   #884-NOC',
      ]);
      drawSheet(258, 22, 224, 152, 'EMERGENCY CONTACTS', '#b91c1c', [
        'FACILITIES:  x2100',
        'POWER/UPS:   x2144',
        'SOC LEAD:    x4410',
        'FIRE / EHS:  911',
      ]);
      drawSheet(34, 218, 226, 154, 'RACK ELEVATION MAP', '#0f766e', [
        'RACK A: R1 / S1 / WEB1',
        '        DB1 / FW1 / UPS',
        'RACK B: R2 / S2 / SAN1',
        '        IDS1 / APP2',
      ]);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(290, 206, 180, 146);
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 14px monospace';
      ctx.fillText('REMINDER:', 304, 234);
      ctx.font = '12px monospace';
      ctx.fillText('Label both ends of', 304, 260);
      ctx.fillText('every new patch', 304, 278);
      ctx.fillText('cable before', 304, 296);
      ctx.fillText('closing the rack!', 304, 314);
    },
    { roughness: 0.92 },
  );
  if (corkFace) {
    corkFace.position.set(0, 0, 0.03);
    pinboard.add(corkFace);
  }
  for (const [px, py, mat] of [
    [-0.25, 0.31, red],
    [0.24, 0.32, binBlue],
    [-0.22, -0.05, safetyYellow],
    [0.26, -0.03, red],
  ] as [number, number, THREE.Material][]) {
    part(pinboard, mat, [px, py, 0.038], [0.02, 0.02, 0.02], sphereGeometry);
  }
  registerInteractive(
    pinboard,
    'pinboard',
    'inspect',
    'Shift roster and rack pinboard',
    () => 'Click to view rack directory and shift reference',
    [0, 0, 0.045],
    [1.12, 0.88, 0.12],
  );

  // Wall-Mounted Spare Patch Cable Hanger (Comb Bracket with Hanging Loops)
  const cableRack = fixture('Wall-mounted spare patch cable organizer', [-4.88, 1.72, -2.02], Math.PI / 2);
  part(cableRack, trim, [0, 0, 0.022], [0.74, 0.08, 0.044]);
  part(cableRack, steel, [0, 0, 0.085], [0.72, 0.018, 0.14]);
  label(cableRack, 'SPARE PATCH', '#67e8f9', [0, 0.095, 0.016], 0.44, 0.075);
  const cableHangX = [-0.28, -0.17, -0.06, 0.06, 0.17, 0.28];
  cableHangX.forEach((hx, idx) => {
    const drop = 0.56 + (idx % 3) * 0.11;
    const loopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hx - 0.014, 0.01, 0.11),
      new THREE.Vector3(hx - 0.026, -drop * 0.55, 0.095),
      new THREE.Vector3(hx, -drop, 0.075),
      new THREE.Vector3(hx + 0.026, -drop * 0.55, 0.095),
      new THREE.Vector3(hx + 0.014, 0.01, 0.11),
    ]);
    const loopGeo = trackGeometry(new THREE.TubeGeometry(loopCurve, 18, 0.01, 6, false));
    cableRack.add(new THREE.Mesh(loopGeo, cableColors[idx % cableColors.length]));
  });

  // =========================================================================
  // 5. ROLLING CRASH CART (INTERACTIVE FIELD LAPTOP + FLUKE CABLE TESTER)
  // =========================================================================

  const cart = fixture('Mobile technician crash cart', [-3.72, 0, -0.22], 0.26);
  for (const [cx, cz] of [
    [-0.31, -0.2],
    [0.31, -0.2],
    [-0.31, 0.2],
    [0.31, 0.2],
  ]) {
    part(cart, rubber, [cx, 0.036, cz], [0.068, 0.068, 0.032], cylinderGeometry, [0, 0, Math.PI / 2]);
    part(cart, chrome, [cx, 0.076, cz], [0.036, 0.036, 0.036]);
    part(cart, brushedAluminum, [cx, 0.46, cz], [0.032, 0.78, 0.032], cylinderGeometry);
  }
  for (const sy of [0.22, 0.84]) {
    part(cart, cartBlue, [0, sy, 0], [0.72, 0.032, 0.48]);
    part(cart, cartBlue, [0, sy + 0.026, -0.232], [0.72, 0.032, 0.016]);
    part(cart, cartBlue, [0, sy + 0.026, 0.232], [0.72, 0.032, 0.016]);
    part(cart, cartBlue, [-0.352, sy + 0.026, 0], [0.016, 0.032, 0.48]);
    part(cart, cartBlue, [0.352, sy + 0.026, 0], [0.016, 0.032, 0.48]);
  }
  part(cart, chrome, [0.39, 0.91, -0.19], [0.022, 0.14, 0.022], cylinderGeometry, [0, 0, -0.35]);
  part(cart, chrome, [0.39, 0.91, 0.19], [0.022, 0.14, 0.022], cylinderGeometry, [0, 0, -0.35]);
  part(cart, rubber, [0.425, 0.965, 0], [0.028, 0.44, 0.028], cylinderGeometry, [Math.PI / 2, 0, 0]);

  // Open Rugged Field Laptop on top shelf (interactive console shortcut!)
  const laptop = new THREE.Group();
  laptop.position.set(-0.08, 0.858, -0.02);
  laptop.rotation.y = 0.14;
  cart.add(laptop);
  part(laptop, trim, [0, 0.012, 0], [0.34, 0.024, 0.24]);
  part(laptop, rubber, [0, 0.025, 0.01], [0.28, 0.004, 0.11]);
  const laptopLid = new THREE.Group();
  laptopLid.position.set(0, 0.022, -0.115);
  laptopLid.rotation.x = -0.32;
  laptop.add(laptopLid);
  part(laptopLid, trim, [0, 0.115, 0], [0.34, 0.23, 0.014]);
  const laptopScreen = createCanvasPanel(
    320,
    210,
    0.305,
    0.195,
    (ctx, w, h) => {
      ctx.fillStyle = '#07131e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f293d';
      ctx.fillRect(0, 0, w, 24);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('ttyUSB0 · 9600 8N1 · CISCO IOS', 10, 16);
      ctx.fillStyle = '#4ade80';
      ctx.font = '11px monospace';
      const rows = [
        'S1# show interfaces status',
        'Port   Name       Status    Vlan',
        'Fa0/1  PC-A       connected 10',
        'Fa0/2  PC-B       connected 20',
        'Gi0/1  R1-UPLINK  connected trunk',
        '',
        'S1# ping 192.168.10.1',
        '!!!!! Success rate 100% (5/5)',
        'S1# _',
      ];
      rows.forEach((r, i) => ctx.fillText(r, 10, 44 + i * 17));
    },
    { emissive: true },
  );
  if (laptopScreen) {
    laptopScreen.position.set(0, 0.115, 0.009);
    laptopLid.add(laptopScreen);
  }
  registerInteractive(
    laptop,
    'crash_laptop',
    'tool',
    'Crash cart field laptop',
    () => 'Click to open serial console for active network device',
    [0, 0.12, -0.02],
    [0.38, 0.26, 0.3],
  );

  // Yellow Fluke-style Cable Tester on top shelf (interactive!)
  const cartTester = new THREE.Group();
  cartTester.position.set(0.22, 0.858, 0.04);
  cartTester.rotation.y = -0.25;
  cart.add(cartTester);
  part(cartTester, safetyYellow, [0, 0.016, 0], [0.095, 0.036, 0.17]);
  part(cartTester, testerDisplayMat, [0, 0.037, -0.03], [0.068, 0.005, 0.056]);
  part(cartTester, trim, [0, 0.037, 0.035], [0.066, 0.007, 0.046]);
  registerInteractive(
    cartTester,
    'cable_tester_cart',
    'tool',
    'Fluke network cable tester',
    () => 'Click to run live cable continuity test',
    [0, 0.04, 0],
    [0.18, 0.1, 0.24],
  );

  // Clipboard on front-left of top shelf
  part(cart, warmWood, [-0.24, 0.864, 0.13], [0.16, 0.008, 0.21], boxGeometry, [0, 0.42, 0]);
  part(cart, paperWhite, [-0.24, 0.87, 0.13], [0.14, 0.004, 0.185], boxGeometry, [0, 0.42, 0]);
  part(cart, chrome, [-0.275, 0.876, 0.055], [0.06, 0.012, 0.022], boxGeometry, [0, 0.42, 0]);

  // Bottom shelf: Cat6 Cable Spool + Hardware Parts Organizer Box
  const spool = new THREE.Group();
  spool.position.set(-0.15, 0.236, 0.01);
  cart.add(spool);
  part(spool, warmWood, [0, 0.012, 0], [0.28, 0.024, 0.28], cylinderGeometry);
  part(spool, cableColors[0], [0, 0.115, 0], [0.22, 0.18, 0.22], cylinderGeometry);
  part(spool, warmWood, [0, 0.215, 0], [0.28, 0.024, 0.28], cylinderGeometry);
  part(spool, rubber, [0, 0.229, 0], [0.07, 0.01, 0.07], cylinderGeometry);

  part(cart, binSlate, [0.17, 0.315, 0.0], [0.28, 0.15, 0.34]);
  part(cart, trim, [0.17, 0.398, 0.0], [0.295, 0.022, 0.355]);
  part(cart, safetyYellow, [0.17, 0.382, 0.176], [0.07, 0.024, 0.012]);

  // =========================================================================
  // 6. 2-STEP INDUSTRIAL RACK STEP STOOL (NEAR RACK A)
  // =========================================================================

  const stepStool = fixture('2-step rack access stool', [-3.12, 0, 1.52], 0.58);
  for (const sx of [-0.2, 0.2]) {
    part(stepStool, safetyYellow, [sx, 0.25, 0.2], [0.026, 0.52, 0.026], cylinderGeometry, [-0.14, 0, 0]);
    part(stepStool, safetyYellow, [sx, 0.44, -0.18], [0.026, 0.9, 0.026], cylinderGeometry, [0.08, 0, 0]);
    part(stepStool, rubber, [sx, 0.016, 0.236], [0.04, 0.032, 0.04], cylinderGeometry);
    part(stepStool, rubber, [sx, 0.016, -0.215], [0.04, 0.032, 0.04], cylinderGeometry);
  }
  part(stepStool, rubber, [0, 0.89, -0.145], [0.43, 0.032, 0.032], cylinderGeometry, [0, 0, Math.PI / 2]);
  part(stepStool, steel, [0, 0.24, 0.12], [0.42, 0.028, 0.21]);
  part(stepStool, rubber, [0, 0.258, 0.12], [0.38, 0.008, 0.17]);
  part(stepStool, steel, [0, 0.48, -0.05], [0.42, 0.03, 0.26]);
  part(stepStool, rubber, [0, 0.499, -0.05], [0.38, 0.008, 0.22]);

  // =========================================================================
  // 7. STACKED SERVER SHIPPING BOXES & ESD TOTE (BACK-LEFT CORNER)
  // =========================================================================

  const deliveryStack = fixture('Server delivery boxes and ESD tote', [-3.68, 0, -2.42]);
  const box1 = new THREE.Group();
  box1.position.set(0, 0.19, 0);
  box1.rotation.y = 0.09;
  deliveryStack.add(box1);
  part(box1, cardboard, [0, 0, 0], [0.76, 0.38, 0.54]);
  part(box1, packingTape, [0, 0.192, 0], [0.765, 0.005, 0.062]);
  part(box1, packingTape, [0, 0.05, 0.272], [0.062, 0.28, 0.004]);
  const shipLabel = createCanvasPanel(
    256,
    144,
    0.24,
    0.135,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('DELIVERY: RACK A/B', 12, 28);
      ctx.font = '13px monospace';
      ctx.fillText('2U SAS CHASSIS + RAILS', 12, 52);
      ctx.fillText('WT: 24.6 KG · FRAGILE', 12, 72);
      for (let x = 14; x < 165; x += 6) {
        ctx.fillRect(x, 88, x % 12 === 0 ? 4 : 2, 40);
      }
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.moveTo(212, 86);
      ctx.lineTo(242, 130);
      ctx.lineTo(182, 130);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('ESD', 200, 123);
    },
    { roughness: 0.82 },
  );
  if (shipLabel) {
    shipLabel.position.set(-0.18, 0.04, 0.273);
    box1.add(shipLabel);
  }

  const box2 = new THREE.Group();
  box2.position.set(-0.04, 0.51, -0.02);
  box2.rotation.y = -0.16;
  deliveryStack.add(box2);
  part(box2, cardboardDark, [0, 0, 0], [0.52, 0.26, 0.4]);
  part(box2, packingTape, [0, 0.132, 0], [0.524, 0.005, 0.056]);
  part(box2, safetyYellow, [0.14, 0.02, 0.203], [0.09, 0.075, 0.004]);

  const tote = new THREE.Group();
  tote.position.set(0.68, 0, 0.08);
  tote.rotation.y = -0.12;
  deliveryStack.add(tote);
  part(tote, binBlue, [0, 0.16, 0], [0.46, 0.32, 0.34]);
  part(tote, trim, [0, 0.33, 0], [0.49, 0.032, 0.37]);
  part(tote, paperWhite, [0, 0.2, 0.173], [0.16, 0.08, 0.004]);

  // =========================================================================
  // 8. BACK WALL OPERATIONS DETAILS (UTC CLOCK, KEY BOX, PPE & SIGN)
  // =========================================================================

  const nocClock = fixture('Digital UTC wall clock', [-2.54, 2.58, -3.08]);
  part(nocClock, trim, [0, 0, 0.028], [0.68, 0.3, 0.056]);
  const clockFace = createCanvasPanel(
    512,
    220,
    0.62,
    0.25,
    (ctx, w, h) => {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 24px monospace';
      ctx.fillText('UTC · NOC MASTER CLOCK', 24, 38);
      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 88px monospace';
      ctx.fillText('03:42:18', 24, 134);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('21.2°C   42% RH   NOMINAL', 24, 192);
    },
    { emissive: true },
  );
  if (clockFace) {
    clockFace.position.set(0, 0, 0.058);
    nocClock.add(clockFace);
  }

  const keyBox = fixture('Rack key cabinet and ESD ground point', [-2.54, 1.48, -3.08]);
  part(keyBox, sheet, [0, 0.05, 0.045], [0.3, 0.36, 0.09]);
  part(keyBox, brushedAluminum, [0.1, 0.05, 0.094], [0.026, 0.026, 0.016], cylinderGeometry, [Math.PI / 2, 0, 0]);
  label(keyBox, 'RACK KEYS', '#cbd5e1', [0, 0.16, 0.094], 0.24, 0.055);
  part(keyBox, safetyYellow, [0, -0.24, 0.024], [0.16, 0.09, 0.04]);
  const esdLoop = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, -0.26, 0.044),
    new THREE.Vector3(-0.04, -0.46, 0.056),
    new THREE.Vector3(0.01, -0.58, 0.05),
    new THREE.Vector3(0.05, -0.44, 0.056),
    new THREE.Vector3(0.02, -0.26, 0.044),
  ]);
  keyBox.add(new THREE.Mesh(trackGeometry(new THREE.TubeGeometry(esdLoop, 18, 0.009, 6, false)), cableColors[0]));

  const ppeStation = fixture('Hearing protection and safety placard', [2.34, 0, -3.08]);
  const safetySign = createCanvasPanel(
    320,
    240,
    0.46,
    0.34,
    (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(10, 10, w - 20, 64);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 38px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CAUTION', w / 2, 55);
      ctx.font = 'bold 24px monospace';
      ctx.fillText('HIGH NOISE AREA', w / 2, 118);
      ctx.font = '19px monospace';
      ctx.fillText('HEARING PROTECTION', w / 2, 158);
      ctx.fillText('AND ESD STRAP', w / 2, 186);
      ctx.fillText('RECOMMENDED', w / 2, 214);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    },
    { roughness: 0.45 },
  );
  if (safetySign) {
    safetySign.position.set(0, 2.26, 0.018);
    ppeStation.add(safetySign);
  }
  part(ppeStation, steel, [0, 1.72, 0.018], [0.36, 0.08, 0.022]);
  part(ppeStation, chrome, [-0.08, 1.72, 0.056], [0.022, 0.022, 0.07], cylinderGeometry, [Math.PI / 2, 0, 0]);
  part(ppeStation, chrome, [0.1, 1.72, 0.056], [0.022, 0.022, 0.07], cylinderGeometry, [Math.PI / 2, 0, 0]);
  const muffBand = new THREE.Mesh(headsetBandGeo, rubber);
  muffBand.position.set(-0.08, 1.65, 0.068);
  ppeStation.add(muffBand);
  for (const side of [-1, 1]) {
    part(ppeStation, safetyYellow, [-0.08 + side * 0.084, 1.62, 0.068], [0.044, 0.095, 0.076]);
    part(ppeStation, rubber, [-0.08 + side * 0.058, 1.62, 0.068], [0.016, 0.088, 0.07]);
  }
  const lanyardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.085, 1.72, 0.068),
    new THREE.Vector3(0.06, 1.54, 0.052),
    new THREE.Vector3(0.1, 1.44, 0.048),
    new THREE.Vector3(0.14, 1.54, 0.052),
    new THREE.Vector3(0.115, 1.72, 0.068),
  ]);
  ppeStation.add(new THREE.Mesh(trackGeometry(new THREE.TubeGeometry(lanyardCurve, 14, 0.007, 6, false)), cableColors[0]));
  part(ppeStation, paperWhite, [0.1, 1.385, 0.048], [0.072, 0.1, 0.006]);
  part(ppeStation, binBlue, [0.1, 1.418, 0.052], [0.072, 0.024, 0.003]);

  // =========================================================================
  // 9. HEAVY-DUTY STEEL SUPPLY SHELVING UNIT (RIGHT-BACK FLANK)
  // =========================================================================

  const shelving = fixture('IT supplies and spares shelving rack', [4.28, 0, -1.55], -Math.PI / 2);
  for (const [px, pz] of [
    [-0.65, -0.22],
    [0.65, -0.22],
    [-0.65, 0.22],
    [0.65, 0.22],
  ]) {
    part(shelving, steel, [px, 0.99, pz], [0.042, 1.98, 0.042]);
  }
  for (const sy of [0.14, 0.7, 1.26, 1.82]) {
    part(shelving, sheet, [0, sy, 0], [1.34, 0.032, 0.48]);
  }

  part(shelving, cardboard, [-0.34, 0.34, 0.0], [0.4, 0.36, 0.38]);
  part(shelving, binBlue, [-0.34, 0.44, 0.193], [0.3, 0.08, 0.004]);
  const pullTail = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.26, 0.36, 0.19),
    new THREE.Vector3(-0.2, 0.32, 0.26),
    new THREE.Vector3(-0.18, 0.18, 0.24),
  ]);
  shelving.add(new THREE.Mesh(trackGeometry(new THREE.TubeGeometry(pullTail, 10, 0.011, 6, false)), cableColors[0]));
  part(shelving, cardboardDark, [0.28, 0.32, -0.01], [0.56, 0.32, 0.4]);
  part(shelving, packingTape, [0.28, 0.482, -0.01], [0.565, 0.005, 0.05]);
  part(shelving, paperWhite, [0.16, 0.34, 0.193], [0.16, 0.1, 0.004]);

  const binSpecs: Array<[number, THREE.Material]> = [
    [-0.46, binBlue],
    [-0.16, binSlate],
    [0.16, binBlue],
    [0.46, binSlate],
  ];
  binSpecs.forEach(([bx, mat]) => {
    part(shelving, mat, [bx, 0.825, 0.01], [0.25, 0.21, 0.38]);
    part(shelving, rubber, [bx, 0.905, 0.16], [0.21, 0.05, 0.09]);
    part(shelving, paperWhite, [bx, 0.8, 0.203], [0.14, 0.055, 0.004]);
  });

  const binderMats = [binderNavy, binderRed, binderTeal, binderNavy, yellow, binderRed, binderTeal];
  binderMats.forEach((mat, i) => {
    const tilt = i === binderMats.length - 1 ? -0.18 : 0;
    const bx = -0.54 + i * 0.078 + (tilt ? 0.03 : 0);
    part(shelving, mat, [bx, 1.43, 0.02], [0.058, 0.3, 0.28], boxGeometry, [0, 0, tilt]);
    part(shelving, paperWhite, [bx, 1.48, 0.162], [0.034, 0.08, 0.004], boxGeometry, [0, 0, tilt]);
  });
  part(shelving, trim, [0.34, 1.38, 0.01], [0.46, 0.2, 0.34]);
  part(shelving, safetyYellow, [0.2, 1.38, 0.183], [0.04, 0.06, 0.012]);
  part(shelving, safetyYellow, [0.48, 1.38, 0.183], [0.04, 0.06, 0.012]);
  part(shelving, rubber, [0.34, 1.38, 0.195], [0.14, 0.026, 0.024]);

  for (const cx of [-0.46, -0.35]) {
    part(shelving, brushedAluminum, [cx, 1.94, 0.05], [0.072, 0.2, 0.072], cylinderGeometry);
    part(shelving, trim, [cx, 2.05, 0.05], [0.056, 0.036, 0.056], cylinderGeometry);
    part(shelving, red, [cx + 0.055, 2.055, 0.05], [0.12, 0.006, 0.006]);
  }
  part(shelving, ceramicTeal, [0.0, 1.9, 0.02], [0.28, 0.12, 0.18]);
  part(shelving, paperWhite, [0.0, 1.963, 0.02], [0.14, 0.004, 0.06]);
  for (let i = 0; i < 3; i++) {
    const spareCoil = new THREE.Mesh(consoleCoilGeo, cableColors[(i + 1) % cableColors.length]);
    spareCoil.rotation.x = Math.PI / 2;
    spareCoil.position.set(0.38, 1.855 + i * 0.024, 0.02);
    spareCoil.scale.setScalar(1.9);
    shelving.add(spareCoil);
  }

  // =========================================================================
  // 10. COFFEE & BREAK CREDENZA (INTERACTIVE BREWER + STEAM) + PLANT + BINS
  // =========================================================================

  const coffeeStation = fixture('Coffee and hydration break credenza', [3.68, 0, 0.92], -Math.PI / 2 - 0.16);
  part(coffeeStation, trim, [0, 0.39, 0], [0.96, 0.78, 0.48]);
  part(coffeeStation, warmWood, [0, 0.8, 0], [1.02, 0.044, 0.52]);
  for (const dx of [-0.23, 0.23]) {
    part(coffeeStation, sheet, [dx, 0.4, 0.244], [0.43, 0.68, 0.016]);
    part(coffeeStation, brushedAluminum, [dx > 0 ? dx - 0.15 : dx + 0.15, 0.48, 0.26], [0.018, 0.14, 0.024]);
  }

  // Drip Coffee Maker on left half of credenza (surface y = 0.822 — interactive brew cycle!)
  const coffeeMaker = new THREE.Group();
  coffeeMaker.position.set(-0.24, 0.822, -0.02);
  coffeeStation.add(coffeeMaker);
  part(coffeeMaker, trim, [0, 0.018, 0], [0.24, 0.036, 0.26]);
  part(coffeeMaker, trim, [0, 0.19, -0.08], [0.22, 0.34, 0.11]);
  part(coffeeMaker, brushedAluminum, [0, 0.21, -0.022], [0.18, 0.26, 0.01]);
  part(coffeeMaker, trim, [0, 0.33, 0.03], [0.22, 0.07, 0.22]);
  part(coffeeMaker, coffeeLedMat, [0.075, 0.038, 0.11], [0.018, 0.014, 0.014]);
  part(coffeeMaker, glassCarafe, [0, 0.115, 0.05], [0.15, 0.16, 0.15], cylinderGeometry);
  const carafeCoffeeMesh = part(coffeeMaker, coffeeLiquid, [0, 0.078, 0.05], [0.136, 0.078, 0.136], cylinderGeometry);
  part(coffeeMaker, rubber, [0, 0.198, 0.05], [0.14, 0.022, 0.14], cylinderGeometry);
  part(coffeeMaker, rubber, [0.095, 0.12, 0.05], [0.022, 0.12, 0.024]);

  // Rising soft steam wisps (animated while brewing and right after)
  const steamPuffs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; xOff: number; zOff: number }> = [];
  for (let i = 0; i < 4; i++) {
    const puffMat = trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const puffMesh = new THREE.Mesh(sphereGeometry, puffMat);
    puffMesh.position.set(0, 0.23, 0.05);
    puffMesh.scale.setScalar(0.035);
    puffMesh.visible = false;
    coffeeMaker.add(puffMesh);
    steamPuffs.push({
      mesh: puffMesh,
      mat: puffMat,
      phase: i * 0.25,
      xOff: (i % 2 === 0 ? -1 : 1) * 0.018,
      zOff: (i < 2 ? 0.04 : 0.06),
    });
  }

  registerInteractive(
    coffeeMaker,
    'coffee_maker',
    'tactile',
    'Break-room coffee maker',
    (s) => (s.isBrewing ? 'Brewing fresh pot…' : 'Click to brew a fresh pot of coffee'),
    [0, 0.19, 0.02],
    [0.3, 0.4, 0.32],
  );

  for (let i = 0; i < 4; i++) {
    part(coffeeStation, paperWhite, [0.1, 0.87 + i * 0.022, -0.06], [0.076, 0.095, 0.076], coneGeometry, [Math.PI, 0, 0]);
  }
  part(coffeeStation, warmWood, [0.31, 0.865, -0.08], [0.2, 0.085, 0.14]);
  part(coffeeStation, ceramicWhite, [0.27, 0.915, -0.08], [0.045, 0.06, 0.045]);
  part(coffeeStation, ceramicTerracotta, [0.35, 0.915, -0.08], [0.045, 0.06, 0.045]);
  addMug(coffeeStation, [0.22, 0.822, 0.12], ceramicWhite, 0.4);

  const floorPlant = fixture('Potted snake plant', [3.08, 0, 1.68]);
  const planterGeo = trackGeometry(new THREE.CylinderGeometry(0.185, 0.135, 0.36, 18));
  part(floorPlant, ceramicTerracotta, [0, 0.18, 0], [1, 1, 1], planterGeo);
  const planterRimGeo = trackGeometry(new THREE.TorusGeometry(0.185, 0.016, 8, 20));
  const planterRim = new THREE.Mesh(planterRimGeo, ceramicTerracotta);
  planterRim.position.set(0, 0.356, 0);
  planterRim.rotation.x = Math.PI / 2;
  floorPlant.add(planterRim);
  part(floorPlant, soil, [0, 0.338, 0], [0.33, 0.024, 0.33], cylinderGeometry);
  const leafSpecs: Array<[number, number, number, number, number, number]> = [
    [0.0, 0.0, 0.62, 0.06, 0.04, 0.0],
    [0.055, 0.035, 0.56, 0.058, 0.12, 0.6],
    [-0.06, 0.025, 0.58, 0.06, -0.11, 1.3],
    [0.02, -0.065, 0.52, 0.055, 0.14, 2.1],
    [-0.045, -0.055, 0.49, 0.056, -0.14, 2.8],
    [0.085, -0.02, 0.44, 0.05, 0.18, 3.6],
    [-0.088, -0.01, 0.46, 0.052, -0.18, 4.3],
    [0.015, 0.082, 0.42, 0.048, 0.19, 5.1],
    [-0.03, 0.076, 0.45, 0.05, -0.16, 5.8],
    [0.072, 0.065, 0.38, 0.046, 0.22, 0.9],
    [-0.075, -0.068, 0.36, 0.045, -0.22, 3.3],
  ];
  leafSpecs.forEach(([lx, lz, h, w, tilt, ry], idx) => {
    const bladeGeo = trackGeometry(new THREE.CylinderGeometry(0.006, w * 0.55, h, 4));
    bladeGeo.scale(1.0, 1.0, 0.24);
    part(
      floorPlant,
      idx % 2 === 0 ? leafDark : leafLight,
      [lx, 0.34 + h * 0.46, lz],
      [1, 1, 1],
      bladeGeo,
      [tilt, ry, tilt * 0.5],
    );
  });

  const recycling = fixture('Recycling and waste station', [3.84, 0, 1.66], -Math.PI / 2 - 0.16);
  part(recycling, binBlue, [-0.17, 0.26, 0], [0.3, 0.52, 0.28]);
  part(recycling, trim, [-0.17, 0.53, 0], [0.32, 0.036, 0.3]);
  part(recycling, paperWhite, [-0.17, 0.36, 0.143], [0.13, 0.09, 0.004]);
  part(recycling, trim, [0.17, 0.26, 0], [0.3, 0.52, 0.28]);
  part(recycling, rubber, [0.17, 0.53, 0], [0.32, 0.036, 0.3]);
  part(recycling, steel, [0.17, 0.36, 0.143], [0.13, 0.09, 0.004]);

  // Helper to sync coffee liquid mesh height to [0.18..0.92]
  const syncCarafeCoffeeMesh = () => {
    const height = 0.032 + state.coffeeLevel * 0.108;
    carafeCoffeeMesh.scale.set(0.136, height, 0.136);
    carafeCoffeeMesh.position.y = 0.038 + height / 2;
  };
  syncCarafeCoffeeMesh();

  const trigger = (id: RoomPropId, opts?: { reducedMotion?: boolean }): RoomPropTriggerResult => {
    const reducedMotion = Boolean(opts?.reducedMotion);

    if (id === 'desk_lamp') {
      state.lampOn = !state.lampOn;
      lampGlow.color.setHex(state.lampOn ? 0xffe2a8 : 0x334155);
      return {
        action: 'tactile',
        message: state.lampOn ? 'Switched on Desk 1 warm task lamp.' : 'Switched off Desk 1 task lamp.',
      };
    }

    if (id === 'coffee_maker') {
      if (state.isBrewing) {
        const pct = Math.round(state.brewProgress * 100);
        return {
          action: 'tactile',
          message: `Coffee maker is brewing (${pct}% complete)…`,
        };
      }
      if (reducedMotion) {
        state.coffeeLevel = 0.92;
        state.brewCount += 1;
        syncCarafeCoffeeMesh();
        coffeeLedMat.color.setHex(0x4ade80);
        return {
          action: 'tactile',
          message: 'Fresh pot of coffee brewed and ready on the warming plate.',
        };
      }
      state.isBrewing = true;
      brewElapsed = 0;
      state.brewProgress = 0;
      state.coffeeLevel = 0.18;
      syncCarafeCoffeeMesh();
      coffeeLedMat.color.setHex(0xfbbf24);
      return {
        action: 'tactile',
        message: 'Started brewing a fresh pot of NOC shift coffee…',
      };
    }

    if (id === 'chair_1' || id === 'chair_2') {
      const pivot = chairPivots.get(id);
      if (reducedMotion) {
        if (pivot) pivot.rotation.y += 0.45 * chairSpinDir[id];
        chairSpinDir[id] *= -1;
        return { action: 'tactile' };
      }
      const impulse = 9.2 * chairSpinDir[id];
      chairSpinDir[id] *= -1;
      state.chairSpins[id] = THREE.MathUtils.clamp(state.chairSpins[id] + impulse, -16, 16);
      return { action: 'tactile' };
    }

    if (id === 'whiteboard') {
      return { action: 'inspect', modal: 'whiteboard' };
    }

    if (id === 'pinboard') {
      return { action: 'inspect', modal: 'pinboard' };
    }

    if (id === 'cable_tester_cart' || id === 'cable_tester_desk2') {
      testerFlashTimer = 0.65;
      testerDisplayMat.color.setHex(0x38bdf8);
      return { action: 'inspect', modal: 'cable_tester' };
    }

    if (id === 'crash_laptop') {
      laptopWakeTimer = 0.55;
      return { action: 'console' };
    }

    return { action: 'tactile' };
  };

  const update = (delta: number, elapsed: number, opts?: RoomPropsUpdateOptions): { brewJustFinished: boolean } => {
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const reducedMotion = Boolean(opts?.reducedMotion);
    let brewJustFinished = false;

    // 1. Smoothly damp Desk 1 warm lamp intensity
    if (opts?.deskLampLight) {
      const targetIntensity = state.lampOn ? (opts.diagActive ? 0.5 : 1.9) : 0;
      opts.deskLampLight.intensity = reducedMotion
        ? targetIntensity
        : THREE.MathUtils.damp(opts.deskLampLight.intensity, targetIntensity, 10, dt);
    }

    // 2. Ergonomic chair spin kinematics with exponential friction damping
    for (const chairId of ['chair_1', 'chair_2'] as const) {
      const velocity = state.chairSpins[chairId];
      if (Math.abs(velocity) > 0.02) {
        const pivot = chairPivots.get(chairId);
        if (pivot) {
          pivot.rotation.y += velocity * dt;
        }
        state.chairSpins[chairId] = velocity * Math.exp(-2.8 * dt);
      } else if (velocity !== 0) {
        state.chairSpins[chairId] = 0;
      }
    }

    // 3. Coffee maker brew cycle & rising steam wisps
    if (state.isBrewing) {
      brewElapsed += dt;
      state.brewProgress = Math.min(1, brewElapsed / BREW_DURATION_SEC);
      state.coffeeLevel = 0.18 + state.brewProgress * 0.74;
      syncCarafeCoffeeMesh();

      // Blink amber LED while brewing
      const pulse = Math.sin(elapsed * 8) > 0;
      coffeeLedMat.color.setHex(pulse ? 0xfbbf24 : 0x92400e);

      if (state.brewProgress >= 1) {
        state.isBrewing = false;
        state.brewCount += 1;
        warmSteamResidual = 6.0;
        coffeeLedMat.color.setHex(0x4ade80);
        brewJustFinished = true;
      }
    } else if (warmSteamResidual > 0) {
      warmSteamResidual = Math.max(0, warmSteamResidual - dt);
    }

    const steamStrength = reducedMotion ? 0 : state.isBrewing ? 1 : Math.min(1, warmSteamResidual / 6.0);
    for (const puff of steamPuffs) {
      if (steamStrength <= 0.01) {
        puff.mesh.visible = false;
        puff.mat.opacity = 0;
        continue;
      }
      puff.mesh.visible = true;
      const cycle = (elapsed * 0.55 + puff.phase) % 1;
      const y = 0.215 + cycle * 0.26;
      const sway = Math.sin(elapsed * 2.4 + puff.phase * Math.PI * 2) * 0.016;
      puff.mesh.position.set(puff.xOff + sway, y, puff.zOff);
      const scale = 0.026 + cycle * 0.045;
      puff.mesh.scale.setScalar(scale);
      const fade = Math.sin(cycle * Math.PI);
      puff.mat.opacity = fade * 0.34 * steamStrength;
    }

    // 4. Subtle crash-cart laptop lid wake pulse
    if (laptopWakeTimer > 0) {
      laptopWakeTimer = Math.max(0, laptopWakeTimer - dt);
      const bump = reducedMotion ? 0 : Math.sin((laptopWakeTimer / 0.55) * Math.PI) * 0.07;
      laptopLid.rotation.x = -0.32 - bump;
    } else if (laptopLid.rotation.x !== -0.32) {
      laptopLid.rotation.x = -0.32;
    }

    // 5. Handheld cable tester LCD flash settle
    if (testerFlashTimer > 0) {
      testerFlashTimer = Math.max(0, testerFlashTimer - dt);
      if (testerFlashTimer === 0) {
        testerDisplayMat.color.setHex(0x1f5c52);
      }
    }

    return { brewJustFinished };
  };

  return {
    group: roomProps,
    interactives,
    getState: (): RoomPropsState => ({
      ...state,
      chairSpins: { ...state.chairSpins },
    }),
    trigger,
    update,
    dispose() {
      roomProps.removeFromParent();
      for (const mesh of batches) mesh.dispose();
      for (const plate of plates) {
        plate.material.map?.dispose();
        plate.material.dispose();
        plate.geometry.dispose();
      }
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
      for (const geometry of customGeometries) geometry.dispose();
    },
  };
}
