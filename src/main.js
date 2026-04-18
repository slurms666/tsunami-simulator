import "./style.css";
import { inject } from "@vercel/analytics";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

inject();

const WORLD_SIZE = 900;
const HALF_WORLD = WORLD_SIZE / 2;
const SEA_LEVEL = 0;
const LAND_BUFFER = 100;
const CITY_CENTER = new THREE.Vector2(-20, 40);
const AVERAGE_COAST_X = 138;
const INITIAL_TSUNAMI_FRONT_X = HALF_WORLD + 250;

const app = document.querySelector("#app");

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9eb8c4, 0.0007);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 4000);
camera.position.set(210, 180, 240);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 35, 0);
controls.maxDistance = 900;
controls.minDistance = 20;
controls.maxPolarAngle = Math.PI * 0.495;

const clock = new THREE.Clock();

const hemi = new THREE.HemisphereLight(0xb9dbff, 0x335166, 1.8);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d6, 2.4);
sun.position.set(220, 280, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 900;
sun.shadow.camera.left = -450;
sun.shadow.camera.right = 450;
sun.shadow.camera.top = 450;
sun.shadow.camera.bottom = -450;
scene.add(sun);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(2200, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(0xa5cdee) },
      horizonColor: { value: new THREE.Color(0xe9f5ff) },
      bottomColor: { value: new THREE.Color(0x0b1b29) }
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPosition;
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      void main() {
        float h = normalize(vWorldPosition).y * 0.5 + 0.5;
        vec3 color = mix(bottomColor, horizonColor, smoothstep(0.0, 0.42, h));
        color = mix(color, topColor, smoothstep(0.48, 1.0, h));
        gl_FragColor = vec4(color, 1.0);
      }
    `
  })
);
scene.add(sky);

const overlay = document.createElement("div");
overlay.className = "hud";
overlay.innerHTML = `
  <button class="hud-toggle" id="hudToggle" type="button" aria-expanded="false" aria-label="Open controls">
    <span></span>
    <span></span>
    <span></span>
  </button>
  <section class="panel">
    <h1>Procedural Tsunami Simulator</h1>
    <p>Explore a procedurally generated coastal city with a denser center, suburban housing, farmland, waterfront infrastructure, live traffic, and a tsunami event that arrives after the warning window.</p>
    <div class="field">
      <label for="magnitude">Wave height <output id="magnitudeOut">35 m</output></label>
      <input id="magnitude" type="range" min="8" max="250" value="35" step="1">
    </div>
    <div class="field">
      <label for="speed">Wave speed <output id="speedOut">285 km/h</output></label>
      <input id="speed" type="range" min="80" max="700" value="285" step="5">
    </div>
    <div class="field">
      <label for="duration">Drawback strength <output id="durationOut">0.55</output></label>
      <input id="duration" type="range" min="0.2" max="1.0" value="0.55" step="0.01">
    </div>
    <div class="field">
      <label for="arrivalDelay">Time to tsunami <output id="arrivalDelayOut">30 s</output></label>
      <input id="arrivalDelay" type="range" min="10" max="60" value="30" step="1">
    </div>
    <div class="buttons">
      <button class="primary" id="triggerBtn">Generate Tsunami</button>
      <button class="secondary" id="resetBtn">Rebuild City</button>
    </div>
    <div class="badge"><span class="dot"></span> Interactive Warning System</div>
  </section>
  <section class="status">
    <strong>System State</strong>
    <div id="statusText">City initialized. Move around and inspect downtown, the suburbs, farmland, and the waterfront before triggering an event.</div>
  </section>
  <section class="legend">
    Left drag orbit, right drag pan, wheel zoom.
  </section>
  <section class="controls">
    <strong>Keyboard</strong><br>
    W/A/S/D: glide camera<br>
    Q/E: move vertically<br>
    R: reset view
  </section>
`;
document.body.appendChild(overlay);

const hudToggle = overlay.querySelector("#hudToggle");
const magnitudeInput = overlay.querySelector("#magnitude");
const speedInput = overlay.querySelector("#speed");
const durationInput = overlay.querySelector("#duration");
const arrivalDelayInput = overlay.querySelector("#arrivalDelay");
const magnitudeOut = overlay.querySelector("#magnitudeOut");
const speedOut = overlay.querySelector("#speedOut");
const durationOut = overlay.querySelector("#durationOut");
const arrivalDelayOut = overlay.querySelector("#arrivalDelayOut");
const triggerBtn = overlay.querySelector("#triggerBtn");
const resetBtn = overlay.querySelector("#resetBtn");
const statusText = overlay.querySelector("#statusText");
const mobileHudQuery = window.matchMedia("(max-width: 1100px), (pointer: coarse)");
let mobileHudOpen = !mobileHudQuery.matches;

function syncHudState() {
  const collapsed = mobileHudQuery.matches && !mobileHudOpen;
  overlay.classList.toggle("panel-collapsed", collapsed);
  hudToggle.setAttribute("aria-expanded", String(!collapsed));
  hudToggle.setAttribute("aria-label", collapsed ? "Open controls" : "Close controls");
}

hudToggle.addEventListener("click", () => {
  if (!mobileHudQuery.matches) {
    return;
  }

  mobileHudOpen = !mobileHudOpen;
  syncHudState();
});

function handleHudViewportChange(event) {
  mobileHudOpen = !event.matches;
  syncHudState();
}

if (typeof mobileHudQuery.addEventListener === "function") {
  mobileHudQuery.addEventListener("change", handleHudViewportChange);
} else {
  mobileHudQuery.addListener(handleHudViewportChange);
}

function syncUi() {
  magnitudeOut.value = `${magnitudeInput.value} m`;
  speedOut.value = `${speedInput.value} km/h`;
  durationOut.value = Number(durationInput.value).toFixed(2);
  arrivalDelayOut.value = `${arrivalDelayInput.value} s`;
}

magnitudeInput.addEventListener("input", syncUi);
speedInput.addEventListener("input", syncUi);
durationInput.addEventListener("input", syncUi);
arrivalDelayInput.addEventListener("input", syncUi);
syncHudState();
syncUi();

const waterMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x2d92bc,
  metalness: 0.05,
  roughness: 0.14,
  transmission: 0.2,
  transparent: true,
  opacity: 0.92,
  clearcoat: 0.6,
  clearcoatRoughness: 0.18,
  depthWrite: false
});

const floodMaterial = waterMaterial.clone();
floodMaterial.color = new THREE.Color(0x56accf);
floodMaterial.opacity = 0.58;
floodMaterial.depthWrite = false;

const terrainMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.96,
  metalness: 0.02
});

const roadMaterial = new THREE.MeshStandardMaterial({
  color: 0x2a2d31,
  roughness: 0.95
});

const lineMaterial = new THREE.MeshStandardMaterial({
  color: 0xd9d4bd,
  roughness: 0.9
});

const concreteMaterial = new THREE.MeshStandardMaterial({
  color: 0x84898f,
  roughness: 0.96
});

let worldGroup;
let terrainMesh;
let seaMesh;
let seaGeometry;
let floodMesh;
let floodGeometry;
let roadsGroup;
let dynamicGroup;
let waterfrontGroup;

const roads = [];
const buildings = [];
const floaters = [];
const traffic = [];
const pedestrians = [];
const occupiedAreas = [];

const moveKeys = new Set();
let audioContext;
let sirenTimeout;
let tsunamiState = createTsunamiState();

function createTsunamiState() {
  return {
    active: false,
    warning: false,
    arrivalDelay: 0,
    elapsed: 0,
    strength: 0,
    speed: 0,
    drawback: 0,
    frontX: INITIAL_TSUNAMI_FRONT_X,
    tailX: INITIAL_TSUNAMI_FRONT_X + 220,
    bodyLength: 220,
    inlandReach: 240
  };
}

function seedRandom(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

const random = seedRandom(42042);

function clamp01(value) {
  return THREE.MathUtils.clamp(value, 0, 1);
}

function smooth01(value) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function hashNoise(x, z, scale = 1) {
  return (
    Math.sin((x * 0.018 + z * 0.011) * scale) * 0.6 +
    Math.sin((x * 0.041 - z * 0.024) * scale * 1.3) * 0.3 +
    Math.cos((x * 0.067 + z * 0.051) * scale * 0.7) * 0.1
  );
}

function coastlineX(z) {
  return 138 + Math.sin(z * 0.004) * 17 + Math.sin(z * 0.015) * 12 + Math.cos(z * 0.009) * 9;
}

function getTerrainHeight(x, z) {
  const coast = coastlineX(z);
  const inland = coast - x;
  let height = hashNoise(x, z, 0.85) * 4.8 + hashNoise(x, z, 2.3) * 1.8;

  if (x > coast) {
    height = -9 - (x - coast) * 0.06 + Math.sin(z * 0.032 + x * 0.014) * 1.1;
  } else {
    height += 2.4;
    height += smooth01((inland - 28) / 220) * 14;
    height += smooth01((-x - 190) / 240) * 7;
    const cityDistance = new THREE.Vector2(x, z).distanceTo(CITY_CENTER);
    height += smooth01((220 - cityDistance) / 220) * 2.8;
    height -= smooth01((42 - inland) / 42) * 2.7;
    height = Math.max(height, 0.35);
  }

  return height;
}

function classifyZone(x, z) {
  const cityDistance = new THREE.Vector2(x, z).distanceTo(CITY_CENTER);
  const coastDist = coastlineX(z) - x;

  if (coastDist < 34 && coastDist > -18) return "waterfront";
  if (cityDistance < 92) return "urban-core";
  if (cityDistance < 180) return "midtown";
  if (cityDistance < 300) return "suburb";
  return "rural";
}

function clearWorld() {
  if (worldGroup) {
    scene.remove(worldGroup);
    worldGroup.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.userData?.ownsMaterial && child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    });
  }

  roads.length = 0;
  buildings.length = 0;
  floaters.length = 0;
  traffic.length = 0;
  pedestrians.length = 0;
  occupiedAreas.length = 0;
}

function buildTerrain() {
  const segments = 220;
  const geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const colors = [];
  const pos = geometry.attributes.position;
  const color = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const coastDist = coastlineX(z) - x;
    const zone = classifyZone(x, z);
    if (y < -1 || coastDist < -2) color.set("#255f7d");
    else if (zone === "urban-core") color.set("#878d80");
    else if (zone === "midtown") color.set("#7c866b");
    else if (zone === "suburb") color.set("#68805d");
    else color.set("#5f7d4b");

    if (coastDist > 0 && coastDist < 24) color.lerp(new THREE.Color("#cdbd8d"), 0.55);
    if (zone === "rural" && Math.sin(x * 0.03) * Math.cos(z * 0.025) > 0.45) color.lerp(new THREE.Color("#8da26d"), 0.18);

    colors.push(color.r, color.g, color.b);
  }

  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);
}

function buildSea() {
  const seaOffsetX = 350;
  seaGeometry = new THREE.PlaneGeometry(1100, WORLD_SIZE, 520, 280);
  seaGeometry.rotateX(-Math.PI / 2);
  const positions = seaGeometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i) + seaOffsetX;
    const z = positions.getZ(i);
    const coast = coastlineX(z);
    if (x < coast - 6) {
      positions.setY(i, getTerrainHeight(x, z) - 18);
    } else if (x < coast + 16) {
      const t = smooth01((x - (coast - 6)) / 22);
      const hidden = getTerrainHeight(x, z) - 8;
      positions.setY(i, THREE.MathUtils.lerp(hidden, SEA_LEVEL - 1.2, t));
    } else {
      positions.setY(i, SEA_LEVEL - 1.2);
    }
  }
  positions.needsUpdate = true;
  seaGeometry.computeVertexNormals();

  seaMesh = new THREE.Mesh(seaGeometry, waterMaterial);
  seaMesh.position.x = seaOffsetX;
  seaMesh.receiveShadow = true;
  seaMesh.renderOrder = 2;
  worldGroup.add(seaMesh);

  floodGeometry = new THREE.PlaneGeometry(420, WORLD_SIZE, 220, 220);
  floodGeometry.rotateX(-Math.PI / 2);
  floodMesh = new THREE.Mesh(floodGeometry, floodMaterial);
  floodMesh.position.x = -40;
  floodMesh.visible = false;
  floodMesh.renderOrder = 3;
  worldGroup.add(floodMesh);
}

function sampleCurvePoints(curve, sampleCount) {
  const points = [];
  for (let index = 0; index <= sampleCount; index += 1) points.push(curve.getPointAt(index / sampleCount));
  return points;
}

function createRibbonGeometry(points, width, yOffset = 0.08) {
  const positions = [];
  const indices = [];
  const uvs = [];

  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const tangent = next.clone().sub(prev).setY(0).normalize();
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
    const left = current.clone().addScaledVector(normal, width * 0.5);
    const right = current.clone().addScaledVector(normal, -width * 0.5);
    left.y = getTerrainHeight(left.x, left.z) + yOffset;
    right.y = getTerrainHeight(right.x, right.z) + yOffset;

    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    const v = index / Math.max(1, points.length - 1);
    uvs.push(0, v, 1, v);
  }

  for (let index = 0; index < points.length - 1; index += 1) {
    const row = index * 2;
    indices.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addRoadMarkings(road) {
  if (road.width < 8) return;

  const dashCount = Math.max(10, Math.floor(road.samplePoints.length / 4));
  for (let index = 0; index < dashCount; index += 1) {
    const t = index / dashCount;
    const point = road.curve.getPointAt(t);
    const next = road.curve.getPointAt(Math.min(0.999, t + 0.01));
    const tangent = next.clone().sub(point).normalize();
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, road.width > 9 ? 9 : 6), lineMaterial);
    dash.position.set(point.x, getTerrainHeight(point.x, point.z) + 0.28, point.z);
    dash.rotation.y = Math.atan2(tangent.x, tangent.z);
    roadsGroup.add(dash);
  }
}

function addRoadLine(points, width = 9, kind = "local") {
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
  const sampleCount = Math.max(30, points.length * 14);
  const samplePoints = sampleCurvePoints(curve, sampleCount);
  const sidewalk = new THREE.Mesh(createRibbonGeometry(samplePoints, width + 3.2, 0.12), concreteMaterial);
  sidewalk.receiveShadow = true;
  roadsGroup.add(sidewalk);

  const mesh = new THREE.Mesh(createRibbonGeometry(samplePoints, width, 0.2), roadMaterial);
  mesh.receiveShadow = true;
  roadsGroup.add(mesh);

  roads.push({
    samplePoints: samplePoints.map((point) => new THREE.Vector3(point.x, point.y + 0.2, point.z)),
    curve,
    width,
    kind
  });
  addRoadMarkings(roads[roads.length - 1]);
}

function buildRoads() {
  roadsGroup = new THREE.Group();
  worldGroup.add(roadsGroup);

  const verticals = [-220, -180, -140, -100, -60, -20, 20, 60];
  for (const x of verticals) {
    const points = [];
    for (let z = -320; z <= 300; z += 32) {
      if (x < coastlineX(z) - 30) points.push({ x, y: getTerrainHeight(x, z), z });
    }
    addRoadLine(points, x >= -140 && x <= 20 ? 13 : 10, x >= -140 && x <= 20 ? "arterial" : "collector");
  }

  const horizontals = [-240, -190, -140, -90, -40, 10, 60, 110, 160, 220, 280];
  for (const z of horizontals) {
    const points = [];
    for (let x = -320; x <= 120; x += 26) {
      if (x < coastlineX(z) - 28) points.push({ x, y: getTerrainHeight(x, z), z });
    }
    addRoadLine(points, Math.abs(z) < 170 ? 11.5 : 9, Math.abs(z) < 170 ? "arterial" : "collector");
  }

  const suburbLoops = [
    { x0: -300, x1: -110, z0: -280, z1: -120 },
    { x0: -300, x1: -120, z0: 90, z1: 260 }
  ];
  for (const loop of suburbLoops) {
    addRoadLine(
      [
        { x: loop.x0, y: getTerrainHeight(loop.x0, loop.z0), z: loop.z0 },
        { x: loop.x1, y: getTerrainHeight(loop.x1, loop.z0), z: loop.z0 },
        { x: loop.x1, y: getTerrainHeight(loop.x1, loop.z1), z: loop.z1 },
        { x: loop.x0, y: getTerrainHeight(loop.x0, loop.z1), z: loop.z1 },
        { x: loop.x0, y: getTerrainHeight(loop.x0, loop.z0), z: loop.z0 }
      ],
      8,
      "local"
    );
  }

  const waterfront = [];
  for (let z = -320; z <= 280; z += 18) {
    const x = coastlineX(z) - 24;
    waterfront.push({ x, y: getTerrainHeight(x, z), z });
  }
  addRoadLine(waterfront, 10, "collector");
}

function nearestRoadDistance(x, z) {
  let min = Infinity;
  for (const road of roads) {
    for (const point of road.samplePoints) {
      const dist = Math.hypot(point.x - x, point.z - z);
      if (dist < min) min = dist;
    }
  }
  return min;
}

function reserveArea(x, z, radius) {
  occupiedAreas.push({ x, z, radius });
}

function isAreaFree(x, z, radius) {
  for (const area of occupiedAreas) {
    if (Math.hypot(area.x - x, area.z - z) < area.radius + radius) return false;
  }
  return true;
}

function createBuilding(width, depth, height, color) {
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0.08 })
  );
  body.userData.ownsMaterial = true;
  body.castShadow = true;
  body.receiveShadow = true;
  return body;
}

function createTree() {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.7, 4.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x6d4d33, roughness: 1 })
  );
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x456f3f, roughness: 1 })
  );
  crown.position.y = 4.2;
  const group = new THREE.Group();
  group.add(trunk, crown);
  group.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
  });
  return group;
}

function createBench() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x866647, roughness: 0.9 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.8), mat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 0.16), mat);
  back.position.set(0, 0.65, -0.3);
  const legGeo = new THREE.BoxGeometry(0.14, 0.75, 0.14);
  for (const x of [-1.3, 1.3]) {
    for (const z of [-0.25, 0.25]) {
      const leg = new THREE.Mesh(legGeo, new THREE.MeshStandardMaterial({ color: 0x44464b, roughness: 0.9 }));
      leg.position.set(x, -0.35, z);
      group.add(leg);
    }
  }
  group.add(seat, back);
  group.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
  });
  return group;
}

function createHouse(bodyColor, roofColor) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(9, 5.4, 7.5),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.92 })
  );
  body.position.y = 2.7;
  body.userData.ownsMaterial = true;
  body.castShadow = true;
  body.receiveShadow = true;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(6.6, 2.6, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.95 })
  );
  roof.position.y = 6.6;
  roof.rotation.y = Math.PI * 0.25;
  roof.userData.ownsMaterial = true;
  roof.castShadow = true;
  roof.receiveShadow = true;

  const garage = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 2.6, 4.3),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.94 })
  );
  garage.position.set(5.3, 1.3, 0.8);
  garage.userData.ownsMaterial = true;
  garage.castShadow = true;
  garage.receiveShadow = true;

  group.add(body, roof, garage);
  return group;
}

function createBarn() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(16, 8, 12),
    new THREE.MeshStandardMaterial({ color: 0xa14633, roughness: 0.94 })
  );
  body.position.y = 4;
  body.userData.ownsMaterial = true;
  body.castShadow = true;
  body.receiveShadow = true;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(10.5, 3.8, 4),
    new THREE.MeshStandardMaterial({ color: 0x6f4335, roughness: 0.95 })
  );
  roof.position.y = 10;
  roof.rotation.y = Math.PI * 0.25;
  roof.userData.ownsMaterial = true;
  roof.castShadow = true;
  roof.receiveShadow = true;

  group.add(body, roof);
  return group;
}

function createField(width, depth, color) {
  const field = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.2, depth),
    new THREE.MeshStandardMaterial({ color, roughness: 1 })
  );
  field.userData.ownsMaterial = true;
  field.receiveShadow = true;
  return field;
}

function createCar(color) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.2, 2.5), bodyMat);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.1, 2.15), bodyMat);
  base.userData.ownsMaterial = true;
  base.position.y = 0.6;
  cabin.position.set(0.3, 1.5, 0);
  group.add(base, cabin);
  group.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
  });
  return group;
}

function createPerson(color) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.2, 4, 8), bodyMat);
  torso.position.y = 1.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), new THREE.MeshStandardMaterial({ color: 0xf0c2a4 }));
  torso.userData.ownsMaterial = true;
  head.userData.ownsMaterial = true;
  head.position.y = 2.8;
  group.add(torso, head);
  group.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
  });
  return group;
}

function registerFloater(mesh, baseHeight, buoyancy = 1, resilience = 0.4) {
  floaters.push({
    mesh,
    velocity: new THREE.Vector3(),
    angularVelocity: new THREE.Vector3(),
    baseHeight,
    buoyancy,
    resilience,
    washed: false
  });
}

function buildCity() {
  dynamicGroup = new THREE.Group();
  worldGroup.add(dynamicGroup);
  waterfrontGroup = new THREE.Group();
  worldGroup.add(waterfrontGroup);

  const benchTemplate = createBench();
  const treeTemplate = createTree();
  const houseBodyColors = [0xd8d0c1, 0xc7d2da, 0xd7c7bd, 0xcbcfbf, 0xd8d9d1];
  const roofColors = [0x72493b, 0x5d4f4b, 0x6c5d56, 0x5a4036];
  const fieldColors = [0x8ca75e, 0x9eaf5b, 0xae9f56, 0x6f9257];

  for (let x = -190; x <= 90; x += 14) {
    for (let z = -210; z <= 225; z += 14) {
      const px = x + (random() - 0.5) * 5;
      const pz = z + (random() - 0.5) * 5;
      const zone = classifyZone(px, pz);
      const coastDist = coastlineX(pz) - px;
      const roadDist = nearestRoadDistance(px, pz);

      if (!["urban-core", "midtown"].includes(zone) || coastDist < 26 || roadDist < 8 || roadDist > 26) continue;
      if (!isAreaFree(px, pz, zone === "urban-core" ? 10 : 8.5)) continue;

      const foundation = getTerrainHeight(px, pz);
      const cityDistance = new THREE.Vector2(px, pz).distanceTo(CITY_CENTER);
      const width = THREE.MathUtils.lerp(10, zone === "urban-core" ? 20 : 16, random());
      const depth = THREE.MathUtils.lerp(10, zone === "urban-core" ? 20 : 15, random());
      const height =
        zone === "urban-core"
          ? THREE.MathUtils.lerp(34, 120, Math.pow(random(), 1.45)) * (1.12 - clamp01(cityDistance / 170) * 0.35)
          : THREE.MathUtils.lerp(14, 42, random());
      const color = new THREE.Color().setHSL(0.06 + random() * 0.09, 0.11, 0.42 + random() * 0.24);
      const mesh = createBuilding(width, depth, height, color);
      mesh.position.set(px, foundation + height / 2, pz);
      mesh.rotation.y = random() * Math.PI * 2;
      dynamicGroup.add(mesh);
      const coastDistance = Math.max(0, coastlineX(pz) - px);
      buildings.push({
        mesh,
        foundation,
        height,
        radius: Math.max(width, depth) * 0.52,
        footprint: width * depth,
        integrity: 1,
        strength: zone === "urban-core" ? 1.2 : 0.92,
        type: zone,
        coastDistance,
        exposure: clamp01(1 - coastDistance / 240),
        vulnerability: THREE.MathUtils.lerp(0.88, 1.16, random()),
        swept: false,
        drift: new THREE.Vector3(),
        fallen: false
      });
      reserveArea(px, pz, Math.max(width, depth) * 0.7);
    }
  }

  for (const road of roads) {
    if (!["collector", "local"].includes(road.kind)) continue;
    const samples = road.kind === "local" ? 11 : 16;
    for (let index = 2; index < samples; index += 1) {
      const t = index / samples;
      const point = road.curve.getPointAt(t);
      const next = road.curve.getPointAt(Math.min(0.999, t + 0.01));
      const tangent = next.clone().sub(point).normalize();
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
      if (classifyZone(point.x, point.z) !== "suburb") continue;

      for (const side of [-1, 1]) {
        const px = point.x + normal.x * (road.width * 0.5 + 12 + random() * 3) * side;
        const pz = point.z + normal.z * (road.width * 0.5 + 12 + random() * 3) * side;
        if (coastlineX(pz) - px < 42 || nearestRoadDistance(px, pz) < 9 || !isAreaFree(px, pz, 10)) continue;

        const house = createHouse(houseBodyColors[Math.floor(random() * houseBodyColors.length)], roofColors[Math.floor(random() * roofColors.length)]);
        house.position.set(px, getTerrainHeight(px, pz), pz);
        house.rotation.y = Math.atan2(tangent.x, tangent.z) + (side < 0 ? Math.PI : 0);
        dynamicGroup.add(house);
        const coastDistance = Math.max(0, coastlineX(pz) - px);
        buildings.push({
          mesh: house,
          foundation: getTerrainHeight(px, pz),
          height: 8.6,
          radius: 10,
          footprint: 9 * 7.5,
          integrity: 1,
          strength: 0.62,
          type: "suburb",
          coastDistance,
          exposure: clamp01(1 - coastDistance / 240),
          vulnerability: THREE.MathUtils.lerp(0.82, 1.2, random()),
          swept: false,
          drift: new THREE.Vector3(),
          fallen: false
        });
        reserveArea(px, pz, 10);

        if (random() < 0.7) {
          const tx = px + (random() - 0.5) * 12;
          const tz = pz + (random() - 0.5) * 12;
          if (isAreaFree(tx, tz, 3.8)) {
            const tree = treeTemplate.clone();
            const scale = THREE.MathUtils.lerp(0.78, 1.16, random());
            tree.scale.setScalar(scale);
            tree.position.set(tx, getTerrainHeight(tx, tz) + 2.6 * scale, tz);
            dynamicGroup.add(tree);
            registerFloater(tree, getTerrainHeight(tx, tz), 0.9, 0.16);
            reserveArea(tx, tz, 3.8);
          }
        }
      }
    }
  }

  for (let x = -330; x <= -80; x += 72) {
    for (let z = -320; z <= 300; z += 72) {
      const px = x + (random() - 0.5) * 14;
      const pz = z + (random() - 0.5) * 14;
      if (classifyZone(px, pz) !== "rural" || coastlineX(pz) - px < 85 || nearestRoadDistance(px, pz) > 72) continue;
      if (!isAreaFree(px, pz, 28)) continue;

      const field = createField(THREE.MathUtils.lerp(42, 62, random()), THREE.MathUtils.lerp(42, 62, random()), fieldColors[Math.floor(random() * fieldColors.length)]);
      field.position.set(px, getTerrainHeight(px, pz) + 0.08, pz);
      field.rotation.y = THREE.MathUtils.lerp(-0.18, 0.18, random());
      dynamicGroup.add(field);
      reserveArea(px, pz, 28);

      if (random() < 0.38) {
        const bx = px + (random() - 0.5) * 24;
        const bz = pz + (random() - 0.5) * 24;
        if (isAreaFree(bx, bz, 13)) {
          const barn = createBarn();
          barn.position.set(bx, getTerrainHeight(bx, bz), bz);
          barn.rotation.y = random() * Math.PI * 2;
          dynamicGroup.add(barn);
          const coastDistance = Math.max(0, coastlineX(bz) - bx);
          buildings.push({
            mesh: barn,
            foundation: getTerrainHeight(bx, bz),
            height: 12,
            radius: 13,
            footprint: 16 * 12,
            integrity: 1,
            strength: 0.56,
            type: "farm",
            coastDistance,
            exposure: clamp01(1 - coastDistance / 260),
            vulnerability: THREE.MathUtils.lerp(0.84, 1.18, random()),
            swept: false,
            drift: new THREE.Vector3(),
            fallen: false
          });
          reserveArea(bx, bz, 13);
        }
      }
    }
  }

  const quay = [];
  for (let z = -320; z <= 280; z += 18) {
    const x = coastlineX(z) - 8;
    quay.push(new THREE.Vector3(x, getTerrainHeight(x, z), z));
  }
  const quayMesh = new THREE.Mesh(createRibbonGeometry(quay, 10, 0.12), concreteMaterial);
  quayMesh.receiveShadow = true;
  waterfrontGroup.add(quayMesh);

  for (const z of [-120, 58, 188]) {
    const coast = coastlineX(z) - 4;
    const length = THREE.MathUtils.lerp(68, 92, random());
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(length, 2.2, 14),
      new THREE.MeshStandardMaterial({ color: 0x8b7a62, roughness: 0.94 })
    );
    deck.userData.ownsMaterial = true;
    deck.position.set(coast + length * 0.5, 3.4, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    waterfrontGroup.add(deck);

    for (let offset = 8; offset < length; offset += 16) {
      for (const side of [-5.5, 5.5]) {
        const pile = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8, 1.2), concreteMaterial);
        pile.position.set(coast + offset, -1, z + side);
        pile.castShadow = true;
        pile.receiveShadow = true;
        waterfrontGroup.add(pile);
      }
    }

    const warehouse = createBuilding(18, 10, 9, new THREE.Color(0x8a8d80));
    warehouse.position.set(coast - 26, getTerrainHeight(coast - 26, z) + 4.5, z);
    warehouse.rotation.y = Math.PI * 0.5;
    waterfrontGroup.add(warehouse);
    const coastDistance = Math.max(0, coastlineX(z) - (coast - 26));
    buildings.push({
      mesh: warehouse,
      foundation: getTerrainHeight(coast - 26, z),
      height: 9,
      radius: 11,
      footprint: 18 * 10,
      integrity: 1,
      strength: 0.74,
      type: "waterfront",
      coastDistance,
      exposure: clamp01(1 - coastDistance / 220),
      vulnerability: THREE.MathUtils.lerp(0.86, 1.14, random()),
      swept: false,
      drift: new THREE.Vector3(),
      fallen: false
    });
    reserveArea(coast - 26, z, 14);
  }

  for (let z = -280; z <= 250; z += 34) {
    const x = coastlineX(z) - 18;
    if (getTerrainHeight(x, z) <= 0.6) continue;
    const bench = benchTemplate.clone();
    bench.position.set(x, getTerrainHeight(x, z) + 0.8, z);
    bench.rotation.y = Math.PI * 0.5;
    dynamicGroup.add(bench);
    registerFloater(bench, getTerrainHeight(x, z), 1.12, 0.08);
  }

  for (let x = -330; x <= 120; x += 18) {
    for (let z = -330; z <= 300; z += 18) {
      const px = x + (random() - 0.5) * 6;
      const pz = z + (random() - 0.5) * 6;
      const zone = classifyZone(px, pz);
      if (!["suburb", "rural"].includes(zone) || coastlineX(pz) - px < 18 || nearestRoadDistance(px, pz) < 8) continue;
      if (!isAreaFree(px, pz, zone === "rural" ? 4.4 : 3.6)) continue;
      if (random() > (zone === "rural" ? 0.27 : 0.12)) continue;

      const tree = treeTemplate.clone();
      const scale = THREE.MathUtils.lerp(0.82, zone === "rural" ? 1.65 : 1.22, random());
      tree.scale.setScalar(scale);
      tree.position.set(px, getTerrainHeight(px, pz) + 2.7 * scale, pz);
      tree.rotation.y = random() * Math.PI * 2;
      dynamicGroup.add(tree);
      registerFloater(tree, getTerrainHeight(px, pz), 0.92, 0.18);
      reserveArea(px, pz, zone === "rural" ? 4.4 : 3.6);
    }
  }

  populateTrafficAndPeople();
}

function populateTrafficAndPeople() {
  const carPalette = [0xb93b2d, 0xeff3f5, 0x313844, 0x9db6bf, 0x406e7a, 0xc3c3bf];
  const peoplePalette = [0x2e5376, 0x6a402b, 0x384a39, 0x785f30, 0x7d2544];

  const driveableRoads = roads.filter((road) => road.width >= 7.2);
  const walkableRoads = roads.filter((road) => road.width >= 6.2);

  for (let i = 0; i < Math.min(driveableRoads.length * 4, 36); i += 1) {
    const road = driveableRoads[i % driveableRoads.length];
    const mesh = createCar(carPalette[i % carPalette.length]);
    dynamicGroup.add(mesh);
    traffic.push({
      mesh,
      road,
      t: random(),
      speed: 0.012 + random() * (road.kind === "arterial" ? 0.018 : 0.01),
      laneOffset: (random() < 0.5 ? -1 : 1) * Math.min(road.width * 0.2, 1.5),
      flooded: false,
      stalled: false
    });
      registerFloater(mesh, 0, 1.25, 0.2);
  }

  for (let i = 0; i < 82; i += 1) {
    const road = walkableRoads[Math.floor(random() * walkableRoads.length)];
    const mesh = createPerson(peoplePalette[i % peoplePalette.length]);
    dynamicGroup.add(mesh);
    pedestrians.push({
      mesh,
      road,
      t: random(),
      speed: 0.006 + random() * 0.0075,
      sideOffset: 3 + random() * 3,
      phase: random() * Math.PI * 2,
      fleeing: false,
      scatterDirection: new THREE.Vector3(-1, 0, 0),
      scatterSpeed: 4.5 + random() * 1.5
    });
    registerFloater(mesh, 0, 1.06, 0.12);
  }
}

function sampleRoad(curve, t) {
  const safeT = ((t % 1) + 1) % 1;
  const p = curve.getPointAt(safeT);
  const next = curve.getPointAt((safeT + 0.002) % 1);
  const tangent = next.clone().sub(p).normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
  return { p, tangent, normal };
}

function updateAgents(dt, elapsedMs) {
  for (const car of traffic) {
    if (!car.flooded && !car.stalled) {
      car.t += car.speed * dt;
      const { p, tangent, normal } = sampleRoad(car.road.curve, car.t);
      car.mesh.position.copy(p).addScaledVector(normal, car.laneOffset);
      car.mesh.position.y = getTerrainHeight(car.mesh.position.x, car.mesh.position.z) + 0.05;
      car.mesh.rotation.y = Math.atan2(tangent.z, tangent.x);
    }
  }

  for (const person of pedestrians) {
    if (!person.fleeing) {
      person.t += person.speed * dt;
      const { p, tangent, normal } = sampleRoad(person.road.curve, person.t);
      person.mesh.position.copy(p).addScaledVector(normal, person.sideOffset);
      person.mesh.position.y = getTerrainHeight(person.mesh.position.x, person.mesh.position.z) + 0.1;
      person.mesh.rotation.y = Math.atan2(tangent.x, tangent.z) + Math.sin(person.phase + elapsedMs * 0.002) * 0.18;
    } else {
      person.mesh.position.addScaledVector(person.scatterDirection, person.scatterSpeed * dt);
      person.mesh.position.y = getTerrainHeight(person.mesh.position.x, person.mesh.position.z) + 0.1;
      person.mesh.rotation.y = Math.atan2(person.scatterDirection.x, person.scatterDirection.z);
    }
  }
}

function waveDisplacement(x, z, time) {
  const coast = coastlineX(z);
  const offshore = Math.max(0, x - coast);
  const base =
    Math.sin(x * 0.028 + time * 0.95) * 1.5 +
    Math.sin(z * 0.04 + time * 1.25 + x * 0.011) * 1.0 +
    Math.cos((x + z) * 0.02 - time * 1.15) * 0.65;
  const chop = (Math.sin(x * 0.11 - time * 2.2) + Math.cos(z * 0.09 + time * 1.8)) * 0.28 * smooth01(offshore / 280);

  if (!tsunamiState.active) return base + chop + offshore * 0.0045;

  const crest = Math.exp(-Math.pow((x - tsunamiState.frontX) / 58, 2));
  const shoulder = Math.exp(-Math.pow((x - (tsunamiState.frontX + 120)) / 180, 2));
  const nearshoreMask = smooth01((x - coast + 60) / 180);
  const drawdown = smooth01((tsunamiState.frontX - coast + 8) / 80) * tsunamiState.drawback * 2.6;
  return base + chop + offshore * 0.0045 + nearshoreMask * (crest * tsunamiState.strength * 0.28 + shoulder * tsunamiState.strength * 0.14 - drawdown);
}

function updateWater(time) {
  const pos = seaGeometry.attributes.position;
  const seaOffsetX = seaMesh.position.x;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i) + seaOffsetX;
    const z = pos.getZ(i);
    const coast = coastlineX(z);
    if (x < coast - 6) {
      pos.setY(i, getTerrainHeight(x, z) - 18);
    } else if (x < coast + 16) {
      const t = smooth01((x - (coast - 6)) / 22);
      const hidden = getTerrainHeight(x, z) - 8;
      pos.setY(i, THREE.MathUtils.lerp(hidden, SEA_LEVEL - 1.2 + waveDisplacement(x, z, time), t));
    } else {
      pos.setY(i, SEA_LEVEL - 1.2 + waveDisplacement(x, z, time));
    }
  }
  pos.needsUpdate = true;
  seaGeometry.computeVertexNormals();

  floodMesh.visible = tsunamiState.active;
  const fpos = floodGeometry.attributes.position;
  const floodOffsetX = floodMesh.position.x;
  for (let i = 0; i < fpos.count; i += 1) {
    const x = fpos.getX(i) + floodOffsetX;
    const z = fpos.getZ(i);
    const flood = getFloodHeightAt(x, z);
    const ground = getTerrainHeight(x, z);
    if (flood > ground + 0.12) {
      const ripple = Math.sin(x * 0.035 + time * 2.1) * 0.18 + Math.cos(z * 0.03 - time * 1.7) * 0.12;
      fpos.setY(i, flood + ripple);
    } else {
      fpos.setY(i, ground - 0.25);
    }
  }
  fpos.needsUpdate = true;
  if (tsunamiState.active) floodGeometry.computeVertexNormals();
}

function getFloodHeightAt(x, z) {
  const coast = coastlineX(z);
  const inland = Math.max(0, coast - x);
  if (!tsunamiState.active || x > coast + 36 || inland > tsunamiState.inlandReach) return 0;

  const arrival = smooth01((x - tsunamiState.frontX + 40) / 140);
  const departure = smooth01((x - tsunamiState.tailX + 70) / 180);
  const presence = clamp01(arrival * (1 - departure));
  if (presence <= 0.001) return 0;

  const inlandFade = clamp01(1 - inland / tsunamiState.inlandReach);
  const crest = Math.exp(-Math.pow((x - tsunamiState.frontX) / 54, 2));
  const body = presence * (0.45 + inlandFade * 0.55);
  const recession = departure * tsunamiState.drawback * 4.6;
  return Math.max(0, SEA_LEVEL + body * tsunamiState.strength * 0.12 + crest * tsunamiState.strength * 0.32 - recession);
}

function updateDamage(dt) {
  if (!tsunamiState.active) return;

  for (const building of buildings) {
    const { mesh } = building;
    const flood = getFloodHeightAt(mesh.position.x, mesh.position.z);
    const immersed = flood - building.foundation;
    if (immersed <= 0.05) continue;

    const coastDistance = building.coastDistance ?? Math.max(0, coastlineX(mesh.position.z) - mesh.position.x);
    const shorelineExposure = building.exposure ?? clamp01(1 - coastDistance / 250);
    const inlandLoss = clamp01(1 - coastDistance / Math.max(tsunamiState.inlandReach * 1.05, 1));
    const frontImpact = Math.exp(-Math.pow((mesh.position.x - tsunamiState.frontX) / 44, 2));
    const waveSizeFactor = tsunamiState.strength / 130;
    const waveSpeedFactor = tsunamiState.speed / 75;
    const heightFactor = clamp01(building.height / 70);
    const footprintFactor = clamp01((building.footprint ?? building.radius * building.radius * 2) / 240);
    const vulnerability = building.vulnerability ?? 1;

    const hydraulicLoad =
      immersed *
      (0.55 + frontImpact * 1.1) *
      (0.65 + waveSpeedFactor * 0.9 + waveSizeFactor * 1.1) *
      (0.35 + shorelineExposure * 1.15 + inlandLoss * 0.45) *
      vulnerability;

    const typeResistance =
      building.type === "urban-core"
        ? 2.45
        : building.type === "midtown"
          ? 1.85
          : building.type === "waterfront"
            ? 1.1
            : building.type === "suburb"
              ? 0.92
              : 0.86;
    const structuralResistance = (building.strength ?? 0.8) * typeResistance;

    if (building.type === "suburb" || building.type === "farm") {
      const sweepPotential =
        hydraulicLoad *
        (0.85 + frontImpact * 0.95) *
        (0.8 + shorelineExposure * 0.8) *
        (0.75 + waveSizeFactor * 0.7 + waveSpeedFactor * 0.6);
      const fastOrLargeWave = tsunamiState.speed > 45 || tsunamiState.strength > 75;
      const sweepThreshold = 3.8 + structuralResistance * 2.4 + (1 - inlandLoss) * 1.5;

      building.integrity = Math.max(0, building.integrity - Math.max(0, hydraulicLoad - structuralResistance * 1.12) * dt * 0.026);

      if (!building.swept && immersed > 0.8 && fastOrLargeWave && sweepPotential > sweepThreshold) {
        building.swept = true;
        building.fallen = true;
        building.drift ??= new THREE.Vector3();
        building.drift.set(-(1.8 + sweepPotential * 0.12), 2.4 + immersed * 0.4, (Math.sin(mesh.position.z * 0.05) + Math.cos(mesh.position.x * 0.03)) * 0.6);
      }

      if (building.swept) {
        building.drift ??= new THREE.Vector3();
        const liftTarget = flood + Math.max(0.6, immersed * 0.35);
        building.drift.x += -(0.8 + frontImpact * 0.9 + waveSpeedFactor * 0.4) * dt;
        building.drift.y += (liftTarget - mesh.position.y) * dt * 2.2;
        building.drift.z += Math.sin(mesh.position.x * 0.025 + mesh.position.z * 0.018) * dt * 0.9;
        mesh.position.addScaledVector(building.drift, dt);
        building.drift.multiplyScalar(Math.pow(0.94, dt * 14));
        mesh.rotation.z += dt * (0.85 + sweepPotential * 0.04);
        mesh.rotation.x += dt * 0.28;
        mesh.rotation.y += dt * 0.12;
        mesh.position.y = Math.max(mesh.position.y, building.foundation - 1);
        continue;
      }

      const houseTorque = Math.max(0, hydraulicLoad - structuralResistance * 0.95) * dt * 0.006;
      mesh.rotation.z += houseTorque * (0.65 + shorelineExposure * 0.3);
      mesh.position.x -= hydraulicLoad * dt * 0.04 * Math.max(0, 1 - building.integrity);
      if (building.integrity < 0.32 || Math.abs(mesh.rotation.z) > 0.36) building.fallen = true;
      if (building.fallen) {
        mesh.rotation.z = THREE.MathUtils.clamp(mesh.rotation.z + dt * 0.15, 0, Math.PI * 0.52);
        mesh.position.y = Math.max(building.foundation - 1.6, mesh.position.y - dt * 0.95);
      }
      continue;
    }

    const silhouetteFactor = 0.7 + heightFactor * 1.05 + footprintFactor * 0.35;
    const waterfrontBias = 0.8 + shorelineExposure * silhouetteFactor;
    const demand = hydraulicLoad * waterfrontBias;
    const damage = Math.max(0, demand - structuralResistance) * dt * 0.013;
    building.integrity = Math.max(0, building.integrity - damage);
    const torque = Math.max(0, demand - structuralResistance * 0.9) * dt * 0.0032;

    if (!building.fallen) {
      mesh.rotation.z += torque * (0.72 + Math.sin(mesh.position.z * 0.03) * 0.12);
      mesh.rotation.x += torque * 0.18;
      mesh.position.x -= demand * dt * 0.09 * Math.max(0, 1 - building.integrity);
    }

    if (building.integrity < 0.58) mesh.position.y = Math.max(building.foundation - 2, mesh.position.y - dt * 0.55 * (1 - building.integrity));

    if (building.integrity <= 0.24 || Math.abs(mesh.rotation.z) > 0.4) {
      building.fallen = true;
      mesh.rotation.z = THREE.MathUtils.clamp(mesh.rotation.z + dt * 0.11, 0, Math.PI * 0.46);
      mesh.position.y = Math.max(building.foundation - 2.2, mesh.position.y - dt * 0.95);
    }
  }

  for (const floater of floaters) {
    const { mesh } = floater;
    const flood = getFloodHeightAt(mesh.position.x, mesh.position.z);
    const ground = getTerrainHeight(mesh.position.x, mesh.position.z);
    const submerge = flood - ground;

    if (submerge > 0.18) {
      const frontImpact = Math.exp(-Math.pow((mesh.position.x - tsunamiState.frontX) / 44, 2));
      const forceX = (tsunamiState.speed * 0.03) * (0.35 + frontImpact * 0.8);
      floater.velocity.x -= forceX * dt;
      floater.velocity.z += Math.sin(mesh.position.x * 0.03 + mesh.position.z * 0.02) * dt * 1.4;
      floater.velocity.y += (flood + floater.buoyancy * 1.2 - mesh.position.y) * dt * 2.1;
      floater.angularVelocity.x += 0.6 * dt;
      floater.angularVelocity.z += 0.45 * dt;
      floater.washed = true;
    } else {
      floater.velocity.multiplyScalar(Math.pow(0.88, dt * 8));
      floater.velocity.y += (floater.baseHeight + 0.2 - mesh.position.y) * dt * 0.8;
    }

    floater.velocity.y -= dt * 4.3;
    mesh.position.addScaledVector(floater.velocity, dt);
    mesh.rotation.x += floater.angularVelocity.x * dt * 0.32;
    mesh.rotation.z += floater.angularVelocity.z * dt * 0.32;
    floater.angularVelocity.multiplyScalar(Math.pow(0.9, dt * 8));

    if (!floater.washed && mesh.position.y < ground) mesh.position.y = ground;
  }

  for (const car of traffic) {
    const flood = getFloodHeightAt(car.mesh.position.x, car.mesh.position.z);
    if (tsunamiState.warning) car.speed = Math.max(car.speed * 0.999, 0.006);
    if (flood - getTerrainHeight(car.mesh.position.x, car.mesh.position.z) > 0.8) car.flooded = true;
  }

  for (const person of pedestrians) {
    const flood = getFloodHeightAt(person.mesh.position.x, person.mesh.position.z);
    if (!person.fleeing && tsunamiState.warning) {
      person.fleeing = true;
      person.speed *= 1.6;
      const angle = Math.PI + (random() - 0.5) * 1.4;
      person.scatterDirection = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      if (person.scatterDirection.x > -0.15) person.scatterDirection.x = -0.15;
      person.scatterDirection.normalize();
      person.scatterSpeed = 4.5 + random() * 2.2;
    }
    if (flood - getTerrainHeight(person.mesh.position.x, person.mesh.position.z) > 0.45) person.fleeing = true;
  }
}

function playSiren() {
  audioContext ??= new window.AudioContext();
  if (audioContext.state === "suspended") audioContext.resume();

  const now = audioContext.currentTime;
  const gain = audioContext.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.09, now + 0.2);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 5.5);
  gain.connect(audioContext.destination);

  const oscillator = audioContext.createOscillator();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(520, now);
  oscillator.frequency.linearRampToValueAtTime(720, now + 1.4);
  oscillator.frequency.linearRampToValueAtTime(460, now + 2.9);
  oscillator.frequency.linearRampToValueAtTime(780, now + 4.4);
  oscillator.connect(gain);
  oscillator.start(now);
  oscillator.stop(now + 5.5);

  const duration = 4.2;
  const sampleRate = audioContext.sampleRate;
  const buffer = audioContext.createBuffer(1, Math.floor(sampleRate * duration), sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) {
    const progress = index / data.length;
    const envelope = Math.sin(progress * Math.PI);
    data[index] = (Math.random() * 2 - 1) * envelope * 0.55;
  }

  const noise = audioContext.createBufferSource();
  noise.buffer = buffer;
  const bandpass = audioContext.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.setValueAtTime(1100, now);
  bandpass.frequency.linearRampToValueAtTime(1750, now + duration * 0.4);
  bandpass.frequency.linearRampToValueAtTime(950, now + duration);
  bandpass.Q.value = 0.7;

  const panicGain = audioContext.createGain();
  panicGain.gain.setValueAtTime(0.0001, now);
  panicGain.gain.exponentialRampToValueAtTime(0.018, now + 0.2);
  panicGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  noise.connect(bandpass);
  bandpass.connect(panicGain);
  panicGain.connect(audioContext.destination);
  noise.start(now);
  noise.stop(now + duration);
}

function setStatus(message, type = "normal") {
  statusText.className = type === "danger" ? "danger" : type === "warning" ? "warning" : "";
  statusText.textContent = message;
}

function clearSirenTimer() {
  if (sirenTimeout) {
    clearInterval(sirenTimeout);
    sirenTimeout = undefined;
  }
}

function triggerTsunami() {
  clearSirenTimer();
  tsunamiState = createTsunamiState();
  tsunamiState.warning = true;
  tsunamiState.strength = Number(magnitudeInput.value);
  tsunamiState.speed = Number(speedInput.value) / 3.6;
  tsunamiState.drawback = Number(durationInput.value);
  tsunamiState.arrivalDelay = Number(arrivalDelayInput.value);
  tsunamiState.bodyLength = 160 + tsunamiState.strength * 1.9;
  tsunamiState.inlandReach = 145 + tsunamiState.strength * 4.4;
  tsunamiState.frontX = INITIAL_TSUNAMI_FRONT_X;
  tsunamiState.tailX = tsunamiState.frontX + tsunamiState.bodyLength;

  playSiren();
  setStatus(`Warning issued. Estimated arrival in ${tsunamiState.arrivalDelay.toFixed(0)} seconds. Evacuation sirens active.`, "warning");
  triggerBtn.disabled = true;

  sirenTimeout = window.setInterval(() => {
    if (!tsunamiState.warning || tsunamiState.active) {
      clearSirenTimer();
      return;
    }
    playSiren();
  }, 7000);
}

function buildWorld() {
  clearWorld();
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  buildTerrain();
  buildSea();
  buildRoads();
  buildCity();
}

function rebuildScene() {
  clearSirenTimer();
  tsunamiState = createTsunamiState();
  triggerBtn.disabled = false;
  setStatus("City regenerated. Inspect downtown, suburbs, farmland, and the waterfront before running another event.");
  buildWorld();
}

triggerBtn.addEventListener("click", triggerTsunami);
resetBtn.addEventListener("click", rebuildScene);

window.addEventListener("keydown", (event) => {
  moveKeys.add(event.code);
  if (event.code === "KeyR") {
    camera.position.set(210, 180, 240);
    controls.target.set(0, 35, 0);
  }
});

window.addEventListener("keyup", (event) => {
  moveKeys.delete(event.code);
});

function updateCamera(dt) {
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
  const speed = 90 * dt;

  if (moveKeys.has("KeyW")) direction.add(forward);
  if (moveKeys.has("KeyS")) direction.sub(forward);
  if (moveKeys.has("KeyA")) direction.add(right);
  if (moveKeys.has("KeyD")) direction.sub(right);
  if (moveKeys.has("KeyQ")) direction.y -= 1;
  if (moveKeys.has("KeyE")) direction.y += 1;

  if (direction.lengthSq() > 0) {
    direction.normalize().multiplyScalar(speed);
    camera.position.add(direction);
    controls.target.add(direction);
  }
}

function updateTsunami(dt) {
  if (!tsunamiState.warning) return;

  tsunamiState.elapsed += dt;
  if (!tsunamiState.active && tsunamiState.elapsed >= tsunamiState.arrivalDelay) {
    tsunamiState.active = true;
    tsunamiState.frontX = INITIAL_TSUNAMI_FRONT_X;
    tsunamiState.tailX = tsunamiState.frontX + tsunamiState.bodyLength;
    setStatus("Impact phase. The wave is making landfall and beginning inland flooding.", "danger");
  }

  if (tsunamiState.active) {
    const travel = tsunamiState.speed * dt * 0.75;
    tsunamiState.frontX -= travel;
    tsunamiState.tailX -= travel * (0.94 - tsunamiState.drawback * 0.06);

    if (tsunamiState.tailX < -HALF_WORLD - 120) {
      tsunamiState.warning = false;
      tsunamiState.active = false;
      triggerBtn.disabled = false;
      clearSirenTimer();
      setStatus("Main surge has receded. Standing water and debris remain in low-lying districts.");
    }
  } else {
    const remaining = Math.max(0, tsunamiState.arrivalDelay - tsunamiState.elapsed);
    setStatus(`Warning issued. Estimated arrival in ${remaining.toFixed(0)} seconds. Evacuation sirens active.`, "warning");
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  updateCamera(dt);
  updateAgents(dt, performance.now());
  updateTsunami(dt);
  updateWater(time);
  updateDamage(dt);
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

buildWorld();
animate();
