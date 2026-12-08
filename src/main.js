import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const MODEL_URL = `${import.meta.env.BASE_URL}models/KMUTNB_Stadium_94.glb`;
const CAT_MODEL_URL = `${import.meta.env.BASE_URL}models/oiiaioooooiai_cat.glb`;
const TARGET_EXTENT_METERS = 2.0;
const CAT_TARGET_EXTENT_METERS = 0.24;
const CAT_SPIN_RAD_PER_SEC = Math.PI * 1.5;
const DRAG_THRESHOLD_PX = 5;
const ORTHO_FRUSTUM_SIZE = 2.4;
const DEFAULT_CAMERA_POS = new THREE.Vector3(1.85, 1.35, 1.95);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

const FLAT_RECEIVE_ONLY_PATTERNS = [
  'Line',
  'Lines',
  'Circle',
  'Arc',
  'Spot',
  'Mowing',
  'Stripes',
  'Apron',
  'Paving',
  'Rubber',
  'Concourse',
  'Boundaries',
  'Chevrons',
  'Joints',
];

const canvas = document.getElementById('viewport');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');
const telemetryLabel = document.getElementById('telemetry-label');
const telemetryAngle = document.getElementById('telemetry-angle');
const telemetryStatus = document.getElementById('telemetry-status');
const inspectorBody = document.getElementById('inspector-body');
const statExtent = document.getElementById('stat-extent');
const statCamera = document.getElementById('stat-camera');
const btnCameraToggle = document.getElementById('btn-camera-toggle');
const btnArticulationToggle = document.getElementById('btn-articulation-toggle');
const btnResetView = document.getElementById('btn-reset-view');
const povButtonsContainer = document.getElementById('pov-buttons');
const povActiveLabel = document.getElementById('pov-active-label');
const timeSlider = document.getElementById('time-slider');
const timeDisplay = document.getElementById('time-display');
const timePresetButtons = document.querySelectorAll('.btn-time');
const standLightStatus = document.getElementById('stand-light-status');

// ---------------------------------------------------------------------------
// 01. Renderer, Scene, RoomEnvironment IBL & Lighting
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  logarithmicDepthBuffer: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0f172a');

const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
const envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRenderTarget.texture;
scene.environmentIntensity = 0.65;
pmremGenerator.dispose();

const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.45);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7ed, 2.2);
sunLight.position.set(2.4, 3.2, 1.8);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 10;
sunLight.shadow.camera.left = -1.4;
sunLight.shadow.camera.right = 1.4;
sunLight.shadow.camera.top = 1.4;
sunLight.shadow.camera.bottom = -1.4;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.015;
scene.add(sunLight);

// ---------------------------------------------------------------------------
// 03. Dual Cameras (Perspective Orbit + Isometric Orthographic) & Controls
// ---------------------------------------------------------------------------
function getAspect() {
  const rect = canvas.getBoundingClientRect();
  return rect.height > 0 ? rect.width / rect.height : window.innerWidth / window.innerHeight;
}

const initialAspect = getAspect();
const perspCamera = new THREE.PerspectiveCamera(45, initialAspect, 0.025, 12);
perspCamera.position.copy(DEFAULT_CAMERA_POS);

const orthoCamera = new THREE.OrthographicCamera(
  (-ORTHO_FRUSTUM_SIZE * initialAspect) / 2,
  (ORTHO_FRUSTUM_SIZE * initialAspect) / 2,
  ORTHO_FRUSTUM_SIZE / 2,
  -ORTHO_FRUSTUM_SIZE / 2,
  0.025,
  12
);
orthoCamera.position.copy(DEFAULT_CAMERA_POS);

let activeCamera = perspCamera;
let isOrtho = false;

const controls = new OrbitControls(activeCamera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.04;
controls.maxDistance = 12;
controls.target.copy(DEFAULT_TARGET);
controls.update();

let focusGoal = null;
controls.addEventListener('start', () => {
  // Never fight user input during a lerp focus transition
  focusGoal = null;
});

function updateOrthoFrustum(aspect) {
  const halfH = ORTHO_FRUSTUM_SIZE / 2;
  const halfW = halfH * aspect;
  orthoCamera.left = -halfW;
  orthoCamera.right = halfW;
  orthoCamera.top = halfH;
  orthoCamera.bottom = -halfH;
  orthoCamera.updateProjectionMatrix();
}

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = height > 0 ? width / height : 1;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);

  perspCamera.aspect = aspect;
  perspCamera.updateProjectionMatrix();
  updateOrthoFrustum(aspect);
}
window.addEventListener('resize', handleResize);

function toggleCameraMode() {
  const prevPos = activeCamera.position.clone();
  const target = controls.target.clone();
  const distance = prevPos.distanceTo(target);

  isOrtho = !isOrtho;
  focusGoal = null;

  if (isOrtho) {
    // Snap smoothly onto an isometric direction around the current target
    const isoDir = new THREE.Vector3(1, 0.82, 1).normalize();
    orthoCamera.position.copy(target).addScaledVector(isoDir, Math.max(distance, 1.5));
    const desiredVisibleHeight = 2 * Math.tan(THREE.MathUtils.degToRad(perspCamera.fov / 2)) * distance;
    orthoCamera.zoom = THREE.MathUtils.clamp(ORTHO_FRUSTUM_SIZE / Math.max(desiredVisibleHeight, 0.1), 0.35, 10);
    orthoCamera.updateProjectionMatrix();
    activeCamera = orthoCamera;
  } else {
    const dir = prevPos.clone().sub(target);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0.82, 1);
    dir.normalize();
    const visibleHeight = ORTHO_FRUSTUM_SIZE / Math.max(orthoCamera.zoom, 0.1);
    const equivDistance = visibleHeight / (2 * Math.tan(THREE.MathUtils.degToRad(perspCamera.fov / 2)));
    perspCamera.position.copy(target).addScaledVector(dir, THREE.MathUtils.clamp(equivDistance, 0.2, 10));
    perspCamera.updateProjectionMatrix();
    activeCamera = perspCamera;
  }

  controls.object = activeCamera;
  controls.target.copy(target);
  controls.update();

  btnCameraToggle.textContent = isOrtho ? 'Camera: Isometric Ortho' : 'Camera: Perspective';
  statCamera.textContent = isOrtho ? 'Isometric Orthographic' : 'Perspective Orbit';
}
btnCameraToggle.addEventListener('click', toggleCameraMode);

function startLerpFocus(targetPoint, viewOffset, targetOrthoZoom = null) {
  const goalPos = targetPoint.clone().add(viewOffset);
  focusGoal = {
    position: goalPos,
    target: targetPoint.clone(),
    orthoZoom: targetOrthoZoom,
  };
}

function focusObject(object) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.08);
  const currentDir = activeCamera.position.clone().sub(controls.target);
  if (currentDir.lengthSq() < 1e-6) {
    currentDir.set(1, 0.7, 1);
  }
  currentDir.normalize();

  const dist = Math.max(radius * 2.8, 0.32);
  const targetZoom = THREE.MathUtils.clamp(ORTHO_FRUSTUM_SIZE / (radius * 2.8), 0.35, 10);
  startLerpFocus(center, currentDir.multiplyScalar(dist), targetZoom);
}

let povPresets = {};
let activePovId = 'overview';

function setActivePovUI(povId, label) {
  activePovId = povId;
  povActiveLabel.textContent = label;
  povButtonsContainer.querySelectorAll('.btn-pov').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.pov === povId);
  });
}

function buildCameraPOVs() {
  modelRoot.updateMatrixWorld(true);

  const getBox = (name) => {
    const obj = modelRoot.getObjectByName(name);
    return obj ? new THREE.Box3().setFromObject(obj) : null;
  };

  const catBox = catJoint ? new THREE.Box3().setFromObject(catJoint) : null;
  const catCenter = catBox ? catBox.getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 0.08, 0);
  const pitchGroundY = catBox ? catBox.min.y : 0;

  const stairBox = getBox('Southwest_Entry_Stair');
  const standBox = getBox('Green_Terrace_Benches') || getBox('Stepped_Concrete_Terraces');
  const benchBox = getBox('Team_Bench_Seats');
  const goalBox = getBox('East_Goal_Frame') || getBox('West_Goal_Frame');

  const onFieldPos = new THREE.Vector3(
    catCenter.x - 0.3,
    pitchGroundY + 0.036,
    catCenter.z + 0.22
  );

  let onStairPos = new THREE.Vector3(-0.58, 0.06, 0.66);
  if (stairBox) {
    const stairCenter = stairBox.getCenter(new THREE.Vector3());
    onStairPos = new THREE.Vector3(
      stairCenter.x + 0.01,
      stairBox.max.y + 0.032,
      stairCenter.z - 0.01
    );
  }

  let onStandPos = new THREE.Vector3(0.04, 0.11, -0.66);
  if (standBox) {
    const standCenter = standBox.getCenter(new THREE.Vector3());
    onStandPos = new THREE.Vector3(
      standCenter.x + 0.05,
      standBox.max.y + 0.03,
      standCenter.z
    );
  }

  let teamBenchPos = new THREE.Vector3(0, 0.075, 0.58);
  if (benchBox) {
    const benchCenter = benchBox.getCenter(new THREE.Vector3());
    teamBenchPos = new THREE.Vector3(
      benchCenter.x,
      benchBox.max.y + 0.03,
      benchCenter.z - 0.015
    );
  }

  let behindGoalPos = new THREE.Vector3(0.8, 0.055, 0);
  if (goalBox) {
    const goalCenter = goalBox.getCenter(new THREE.Vector3());
    behindGoalPos = new THREE.Vector3(
      goalBox.max.x + 0.075,
      goalBox.max.y + 0.025,
      goalCenter.z
    );
  }

  const catCloseupPos = catCenter.clone().add(new THREE.Vector3(0.28, 0.16, 0.3));

  povPresets = {
    overview: {
      label: 'Overview',
      position: DEFAULT_CAMERA_POS.clone(),
      target: DEFAULT_TARGET.clone(),
      allowOrtho: true,
    },
    'on-field': {
      label: 'On Field',
      position: onFieldPos,
      target: catCenter.clone().add(new THREE.Vector3(0, 0.02, 0)),
      allowOrtho: false,
    },
    'on-stair': {
      label: 'On Stair',
      position: onStairPos,
      target: catCenter.clone().add(new THREE.Vector3(0, 0.03, 0)),
      allowOrtho: false,
    },
    'on-stand': {
      label: 'On Stand',
      position: onStandPos,
      target: catCenter.clone().add(new THREE.Vector3(0, 0.01, 0)),
      allowOrtho: false,
    },
    'team-bench': {
      label: 'Team Bench',
      position: teamBenchPos,
      target: catCenter.clone().add(new THREE.Vector3(0, 0.02, 0)),
      allowOrtho: false,
    },
    'behind-goal': {
      label: 'Behind Goal',
      position: behindGoalPos,
      target: catCenter.clone().add(new THREE.Vector3(0, 0.02, 0)),
      allowOrtho: false,
    },
    'cat-closeup': {
      label: 'Cat Close-Up',
      position: catCloseupPos,
      target: catCenter.clone(),
      allowOrtho: false,
    },
  };
}

function applyCameraPOV(povId) {
  const pov = povPresets[povId];
  if (!pov) return;

  if (isOrtho && !pov.allowOrtho) {
    toggleCameraMode();
  }

  setActivePovUI(povId, pov.label);
  startLerpFocus(pov.target, pov.position.clone().sub(pov.target), 1);
}

povButtonsContainer.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-pov]');
  if (!btn) return;
  applyCameraPOV(btn.dataset.pov);
});

btnResetView.addEventListener('click', () => {
  applyCameraPOV('overview');
});

// ---------------------------------------------------------------------------
// 02. Load, Calibrate to 2.0m via Box3, and Rig THREE.Group Joint
// ---------------------------------------------------------------------------
const modelRoot = new THREE.Group();
modelRoot.name = 'KMUTNB_Stadium_Calibrated_Root';
scene.add(modelRoot);

let calibrationScale = 1;
let catJoint = null;
let telemetryAnchor = null;
let isArticulating = true;
let articulationTime = 0;

function isFlatSurfaceMesh(name) {
  return FLAT_RECEIVE_ONLY_PATTERNS.some((pattern) => name.includes(pattern));
}

const DECAL_TOP_PATTERNS = [
  'Line',
  'Lines',
  'Circle',
  'Arc',
  'Spot',
  'Boundaries',
  'Chevrons',
  'Scoreboard_Display',
];

const layeredMaterialCache = new Map();

function getDecalLayer(name) {
  if (name === 'Scoreboard_Digits') return 3;
  if (DECAL_TOP_PATTERNS.some((pattern) => name.includes(pattern))) return 2;
  if (name.includes('Mowing_Stripes')) return 1;
  return 0;
}

function applyDepthBiasToCoplanarMesh(mesh) {
  const layer = getDecalLayer(mesh.name || '');
  if (layer === 0 || !mesh.material || Array.isArray(mesh.material)) return;

  const cacheKey = `${mesh.material.uuid}:${layer}`;
  let layeredMat = layeredMaterialCache.get(cacheKey);
  if (!layeredMat) {
    layeredMat = mesh.material.clone();
    layeredMat.polygonOffset = true;
    layeredMat.polygonOffsetFactor = -layer * 1.5;
    layeredMat.polygonOffsetUnits = -layer * 1.5;
    layeredMaterialCache.set(cacheKey, layeredMat);
  }
  mesh.material = layeredMat;
}

function setupCatActuator(catScene) {
  modelRoot.updateMatrixWorld(true);

  const pitchCenterObj =
    modelRoot.getObjectByName('Kickoff_Spot') ||
    modelRoot.getObjectByName('Center_Circle');

  const fieldCenter = new THREE.Vector3(0, 0, 0);
  if (pitchCenterObj) {
    const pitchBox = new THREE.Box3().setFromObject(pitchCenterObj);
    pitchBox.getCenter(fieldCenter);
    fieldCenter.y = pitchBox.max.y;
  }

  catScene.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (!child.name || child.name === '0') {
      child.name = 'OIIA_Cat_Actuator';
    }
  });

  const rawCatBox = new THREE.Box3().setFromObject(catScene);
  const rawCatSize = rawCatBox.getSize(new THREE.Vector3());
  const rawCatCenter = rawCatBox.getCenter(new THREE.Vector3());
  const catMaxDim = Math.max(rawCatSize.x, rawCatSize.y, rawCatSize.z) || 1;
  const catScale = CAT_TARGET_EXTENT_METERS / catMaxDim;

  catScene.scale.setScalar(catScale);
  catScene.position.set(
    -rawCatCenter.x * catScale,
    -rawCatBox.min.y * catScale,
    -rawCatCenter.z * catScale
  );

  catJoint = new THREE.Group();
  catJoint.name = 'Cat_Articulation_Joint';
  catJoint.position.copy(fieldCenter);
  catJoint.add(catScene);
  modelRoot.add(catJoint);
  catJoint.updateMatrixWorld(true);

  const catJointBox = new THREE.Box3().setFromObject(catJoint);
  const catHeight = catJointBox.getSize(new THREE.Vector3()).y;

  // Anchor slightly above the rotating cat for the 3D-projected HTML telemetry label
  telemetryAnchor = new THREE.Object3D();
  telemetryAnchor.name = 'Cat_Telemetry_Anchor';
  telemetryAnchor.position.set(0, catHeight + 0.05, 0);
  catJoint.add(telemetryAnchor);
  telemetryLabel.classList.remove('hidden');
}

btnArticulationToggle.addEventListener('click', () => {
  isArticulating = !isArticulating;
  btnArticulationToggle.textContent = isArticulating ? 'Pause Joint' : 'Resume Joint';
  telemetryLabel.classList.toggle('paused', !isArticulating);
  telemetryStatus.textContent = isArticulating ? 'ONLINE • SPINNING' : 'HOLD • MANUAL INSPECT';
});

// ---------------------------------------------------------------------------
// Time-of-Day Sky & Stand / Floodlight Illumination
// ---------------------------------------------------------------------------
let currentHour = 12;
const floodSpotLights = [];
const standCanopyLights = [];
const standFixtureMaterials = [];
let floodLensMaterial = null;
let scoreboardDigitsMaterial = null;

const SKY_NIGHT = new THREE.Color('#050a18');
const SKY_TWILIGHT = new THREE.Color('#4c2a4f');
const SKY_DAY = new THREE.Color('#60a5fa');
const SUN_WARM = new THREE.Color('#fb923c');
const SUN_DAY = new THREE.Color('#fff7ed');
const HEMI_SKY_NIGHT = new THREE.Color('#1e293b');
const HEMI_SKY_DAY = new THREE.Color('#dbeafe');
const HEMI_GND_NIGHT = new THREE.Color('#090d16');
const HEMI_GND_DAY = new THREE.Color('#334155');
const WORKING_COLOR = new THREE.Color();

function formatHour(hour) {
  const wrapped = ((hour % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.round((wrapped - h) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getTimePhaseLabel(hour) {
  if (hour >= 5.25 && hour < 7.5) return 'Dawn';
  if (hour >= 7.5 && hour < 16.5) return 'Daylight';
  if (hour >= 16.5 && hour < 19) return 'Sunset';
  return 'Night';
}

function setupStadiumLights() {
  modelRoot.updateMatrixWorld(true);

  const pitchCenter = catJoint ? catJoint.position.clone() : new THREE.Vector3(0, 0, 0);

  // Clone emissive-eligible materials so shared materials (like Ivory Paint) stay unaffected
  const lensMesh = modelRoot.getObjectByName('Floodlight_Lenses');
  if (lensMesh && lensMesh.isMesh && !Array.isArray(lensMesh.material)) {
    lensMesh.material = lensMesh.material.clone();
    floodLensMaterial = lensMesh.material;
  }

  const digitsMesh = modelRoot.getObjectByName('Scoreboard_Digits');
  if (digitsMesh && digitsMesh.isMesh && !Array.isArray(digitsMesh.material)) {
    digitsMesh.material = digitsMesh.material.clone();
    scoreboardDigitsMaterial = digitsMesh.material;
  }

  // 4 corner floodlight tower SpotLights aimed at the field & stand
  const mastNames = [
    'Floodlight_Mast_01',
    'Floodlight_Mast_02',
    'Floodlight_Mast_03',
    'Floodlight_Mast_04',
  ];
  mastNames.forEach((name) => {
    const mast = modelRoot.getObjectByName(name);
    if (!mast) return;
    const mastBox = new THREE.Box3().setFromObject(mast);
    const mastCenter = mastBox.getCenter(new THREE.Vector3());

    const spot = new THREE.SpotLight(0xfffbeb, 0, 5.5, Math.PI / 3.2, 0.55, 1.2);
    spot.position.set(mastCenter.x, mastBox.max.y - 0.01, mastCenter.z);
    spot.target.position.set(pitchCenter.x * 0.5, pitchCenter.y, pitchCenter.z);
    modelRoot.add(spot);
    modelRoot.add(spot.target);
    floodSpotLights.push(spot);
  });

  // Grandstand canopy lights + visible under-roof light strips above Green_Terrace_Benches
  const roof = modelRoot.getObjectByName('Covered_Stand_Roof');
  const benches = modelRoot.getObjectByName('Green_Terrace_Benches') || modelRoot.getObjectByName('Stepped_Concrete_Terraces');
  if (roof && benches) {
    const roofBox = new THREE.Box3().setFromObject(roof);
    const benchesBox = new THREE.Box3().setFromObject(benches);
    const roofSize = roofBox.getSize(new THREE.Vector3());
    const benchesCenter = benchesBox.getCenter(new THREE.Vector3());
    const fixtureY = roofBox.min.y - 0.012;
    const fixtureZ = benchesCenter.z + 0.015;

    [-0.28, 0, 0.28].forEach((offsetRatio) => {
      const xPos = benchesCenter.x + roofSize.x * offsetRatio;

      const canopyLight = new THREE.PointLight(0xfef3c7, 0, 0.9, 1.6);
      canopyLight.position.set(xPos, fixtureY - 0.015, fixtureZ);
      modelRoot.add(canopyLight);
      standCanopyLights.push(canopyLight);

      const fixtureMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0xfef3c7,
        emissiveIntensity: 0,
        roughness: 0.3,
      });
      const fixtureMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.006, 0.012), fixtureMat);
      fixtureMesh.name = 'Stand_Canopy_Light_Bar';
      fixtureMesh.position.set(xPos, fixtureY, fixtureZ);
      modelRoot.add(fixtureMesh);
      standFixtureMaterials.push(fixtureMat);
    });
  }
}

function updateTimeOfDay(hour) {
  currentHour = THREE.MathUtils.clamp(hour, 0, 24);
  const sunAngle = ((currentHour - 6) / 12) * Math.PI;
  const sunElevation = Math.sin(sunAngle);

  const dayFactor = THREE.MathUtils.smoothstep(sunElevation, -0.15, 0.35);
  const goldenFactor = Math.exp(-Math.pow((sunElevation - 0.08) / 0.2, 2));
  const darknessFactor = 1 - THREE.MathUtils.smoothstep(sunElevation, -0.1, 0.18);

  // Position and color the directional sun
  sunLight.position.set(
    -Math.cos(sunAngle) * 3.2,
    Math.max(sunElevation, 0.06) * 3.4,
    1.6
  );
  sunLight.intensity = dayFactor * 2.4;
  sunLight.color.copy(SUN_DAY).lerp(SUN_WARM, goldenFactor * 0.85);

  // Ambient hemisphere & IBL environment intensity
  hemiLight.color.copy(HEMI_SKY_NIGHT).lerp(HEMI_SKY_DAY, dayFactor);
  hemiLight.groundColor.copy(HEMI_GND_NIGHT).lerp(HEMI_GND_DAY, dayFactor);
  hemiLight.intensity = THREE.MathUtils.lerp(0.16, 0.55, dayFactor);
  scene.environmentIntensity = THREE.MathUtils.lerp(0.14, 0.65, dayFactor);

  // Sky background blend: Night -> Twilight -> Daylight
  WORKING_COLOR.copy(SKY_NIGHT).lerp(SKY_DAY, dayFactor);
  WORKING_COLOR.lerp(SKY_TWILIGHT, goldenFactor * 0.55);
  scene.background.copy(WORKING_COLOR);

  // Stadium floodlights & grandstand canopy lights illuminate when dark
  floodSpotLights.forEach((spot) => {
    spot.intensity = darknessFactor * 4.5;
  });
  standCanopyLights.forEach((light) => {
    light.intensity = darknessFactor * 0.85;
  });
  standFixtureMaterials.forEach((mat) => {
    mat.emissiveIntensity = darknessFactor * 3.2;
  });

  if (floodLensMaterial && 'emissive' in floodLensMaterial) {
    floodLensMaterial.emissive.set('#fffbeb');
    floodLensMaterial.emissiveIntensity = darknessFactor * 3.5;
  }
  if (scoreboardDigitsMaterial && 'emissive' in scoreboardDigitsMaterial) {
    scoreboardDigitsMaterial.emissive.set('#f59e0b');
    scoreboardDigitsMaterial.emissiveIntensity = 0.25 + darknessFactor * 2.2;
  }

  // Update Time & Lighting HUD
  const phaseLabel = getTimePhaseLabel(currentHour);
  timeSlider.value = String(currentHour);
  timeDisplay.textContent = `${formatHour(currentHour)} • ${phaseLabel}`;

  timePresetButtons.forEach((btn) => {
    const presetTime = Number(btn.dataset.time);
    btn.classList.toggle('active', Math.abs(presetTime - currentHour) < 0.35);
  });

  const standLit = darknessFactor >= 0.2;
  standLightStatus.textContent = standLit
    ? `LIT (${Math.round(darknessFactor * 100)}%)`
    : 'Standby (Daylight)';
  standLightStatus.classList.toggle('lit', standLit);
}

timeSlider.addEventListener('input', () => {
  updateTimeOfDay(Number(timeSlider.value));
});

timePresetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    updateTimeOfDay(Number(btn.dataset.time));
  });
});

const gltfLoader = new GLTFLoader();

function loadGLTFWithProgress(url, label) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      resolve,
      (progress) => {
        if (progress.total > 0) {
          const pct = Math.round((progress.loaded / progress.total) * 100);
          loadingText.textContent = `Loading ${label} (${pct}%)…`;
        }
      },
      reject
    );
  });
}

Promise.all([
  loadGLTFWithProgress(MODEL_URL, 'KMUTNB_Stadium_94.glb'),
  loadGLTFWithProgress(CAT_MODEL_URL, 'oiiaioooooiai_cat.glb'),
])
  .then(([stadiumGltf, catGltf]) => {
    const rawModel = stadiumGltf.scene;
    rawModel.traverse((child) => {
      if (!child.isMesh) return;
      child.receiveShadow = true;
      child.castShadow = !isFlatSurfaceMesh(child.name);
      applyDepthBiasToCoplanarMesh(child);
    });

    // Calibrate stadium to 2.0m maximum dimension and center at world origin via Box3
    const rawBox = new THREE.Box3().setFromObject(rawModel);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawCenter = rawBox.getCenter(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);

    calibrationScale = TARGET_EXTENT_METERS / maxDim;
    rawModel.scale.setScalar(calibrationScale);
    rawModel.position.copy(rawCenter).multiplyScalar(-calibrationScale);

    modelRoot.add(rawModel);
    modelRoot.updateMatrixWorld(true);

    const calibratedBox = new THREE.Box3().setFromObject(modelRoot);
    const calibratedSize = calibratedBox.getSize(new THREE.Vector3());
    statExtent.textContent = `${calibratedSize.x.toFixed(2)} × ${calibratedSize.y.toFixed(2)} × ${calibratedSize.z.toFixed(2)} m`;

    setupCatActuator(catGltf.scene);
    setupStadiumLights();
    buildCameraPOVs();
    updateTimeOfDay(currentHour);
    loadingOverlay.classList.add('hidden');
  })
  .catch((error) => {
    console.error('Failed to load GLB:', error);
    loadingText.textContent = 'Error loading 3D models. Check console for details.';
  });

// ---------------------------------------------------------------------------
// 04. <5px Drag-Guarded Raycast Picking & Part Inspector
// ---------------------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let selectedMesh = null;
let pointerDownInfo = null;

function clearSelection() {
  if (!selectedMesh) return;
  if (selectedMesh.userData.originalMaterial) {
    selectedMesh.material.dispose();
    selectedMesh.material = selectedMesh.userData.originalMaterial;
    delete selectedMesh.userData.originalMaterial;
    updateTimeOfDay(currentHour);
  }
  selectedMesh = null;
}

function highlightMesh(mesh) {
  clearSelection();
  selectedMesh = mesh;

  // Clone material so shared stadium materials do not highlight unrelated meshes
  if (mesh.material && !Array.isArray(mesh.material)) {
    mesh.userData.originalMaterial = mesh.material;
    const cloned = mesh.material.clone();
    if ('emissive' in cloned) {
      cloned.emissive.set('#0ea5e9');
      cloned.emissiveIntensity = 0.45;
    }
    mesh.material = cloned;
  }
}

function getTriangleCount(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return Math.round(geometry.index.count / 3);
  const pos = geometry.getAttribute('position');
  return pos ? Math.round(pos.count / 3) : 0;
}

function renderInspector(mesh) {
  const box = new THREE.Box3().setFromObject(mesh);
  const size = box.getSize(new THREE.Vector3());
  const realSize = size.clone().divideScalar(calibrationScale || 1);
  const matName = mesh.userData.originalMaterial?.name || mesh.material?.name || 'Default';
  const parentName = mesh.parent?.name || 'Root';
  const tris = getTriangleCount(mesh.geometry);

  inspectorBody.innerHTML = `
    <div class="kv-grid">
      <span class="kv-label">Mesh</span>
      <span class="kv-value">${mesh.name || 'Unnamed'}</span>
      <span class="kv-label">Group</span>
      <span class="kv-value">${parentName}</span>
      <span class="kv-label">Material</span>
      <span class="kv-value">${matName}</span>
      <span class="kv-label">Calibrated Size</span>
      <span class="kv-value">${size.x.toFixed(3)} × ${size.y.toFixed(3)} × ${size.z.toFixed(3)} m</span>
      <span class="kv-label">Real Scale</span>
      <span class="kv-value">${realSize.x.toFixed(1)} × ${realSize.y.toFixed(1)} × ${realSize.z.toFixed(1)} m</span>
      <span class="kv-label">Triangles</span>
      <span class="kv-value">${tris.toLocaleString()}</span>
    </div>
  `;
}

function renderEmptyInspector() {
  inspectorBody.innerHTML = `
    <p class="empty-state">
      Click any stadium structure (pitch, floodlights, grandstand, goals, scoreboard, or center-field cat) to inspect telemetry and lerp-focus camera.
    </p>
  `;
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  pointerDownInfo = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
});

canvas.addEventListener('pointerup', (event) => {
  if (!pointerDownInfo || event.pointerId !== pointerDownInfo.pointerId) return;
  const dragDist = Math.hypot(event.clientX - pointerDownInfo.x, event.clientY - pointerDownInfo.y);
  pointerDownInfo = null;

  if (dragDist >= DRAG_THRESHOLD_PX) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointerNDC, activeCamera);
  const hits = raycaster.intersectObjects(modelRoot.children, true);
  const meshHit = hits.find((hit) => hit.object.isMesh);

  if (!meshHit) {
    clearSelection();
    renderEmptyInspector();
    return;
  }

  highlightMesh(meshHit.object);
  renderInspector(meshHit.object);
  focusObject(meshHit.object);
});

// ---------------------------------------------------------------------------
// Animation Loop: Articulation, Lerp Focus & 3D-Projected Telemetry Overlay
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
const projectedVec = new THREE.Vector3();

function updateTelemetryOverlay() {
  if (!telemetryAnchor || !catJoint) return;

  telemetryAnchor.getWorldPosition(projectedVec);
  projectedVec.project(activeCamera);

  // Guard against mirroring when anchor is behind camera clip plane
  if (projectedVec.z > 1 || projectedVec.z < -1) {
    telemetryLabel.classList.add('hidden');
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const screenX = (projectedVec.x * 0.5 + 0.5) * rect.width + rect.left;
  const screenY = (-projectedVec.y * 0.5 + 0.5) * rect.height + rect.top;

  telemetryLabel.classList.remove('hidden');
  telemetryLabel.style.left = `${screenX.toFixed(1)}px`;
  telemetryLabel.style.top = `${screenY.toFixed(1)}px`;

  const yawDeg = THREE.MathUtils.radToDeg(catJoint.rotation.y) % 360;
  const rpm = isArticulating ? (CAT_SPIN_RAD_PER_SEC * 60) / (Math.PI * 2) : 0;
  telemetryAngle.textContent = `Yaw: ${yawDeg.toFixed(1)}° | Speed: ${rpm.toFixed(0)} RPM`;
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1);

  if (catJoint && isArticulating) {
    articulationTime += delta;
    catJoint.rotation.y = (articulationTime * CAT_SPIN_RAD_PER_SEC) % (Math.PI * 2);
  }

  if (focusGoal) {
    const alpha = 1 - Math.exp(-5.5 * delta);
    activeCamera.position.lerp(focusGoal.position, alpha);
    controls.target.lerp(focusGoal.target, alpha);

    if (isOrtho && focusGoal.orthoZoom !== null) {
      orthoCamera.zoom = THREE.MathUtils.lerp(orthoCamera.zoom, focusGoal.orthoZoom, alpha);
      orthoCamera.updateProjectionMatrix();
    }

    const zoomSettled =
      !isOrtho ||
      focusGoal.orthoZoom === null ||
      Math.abs(orthoCamera.zoom - focusGoal.orthoZoom) < 0.01;

    if (
      activeCamera.position.distanceTo(focusGoal.position) < 0.002 &&
      controls.target.distanceTo(focusGoal.target) < 0.002 &&
      zoomSettled
    ) {
      activeCamera.position.copy(focusGoal.position);
      controls.target.copy(focusGoal.target);
      if (isOrtho && focusGoal.orthoZoom !== null) {
        orthoCamera.zoom = focusGoal.orthoZoom;
        orthoCamera.updateProjectionMatrix();
      }
      focusGoal = null;
    }
  }

  controls.update();
  updateTelemetryOverlay();
  renderer.render(scene, activeCamera);
}

animate();
