import * as THREE from './lib/three.module.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { OrbitControls } from './lib/OrbitControls.js';
import { createMaterialFactory } from './game-materials.js';
import { PostProcessing } from './postprocessing.js?v=15';
import { getPackById, getSpiritById, loadAllSpirits, getAllSpiritsCount, getFoilMeta } from './pack-catalog.js?v=6';
import { initArcShop } from './arc-shop.js?v=12';
import { initBackpackUI } from './backpack-ui.js?v=33';
import { createSpiritInspectStage } from './spirit-3d.js?v=15';
import { initMusicPlayer } from './music-player.js?v=4';
import { initStargatePhotoWall } from './photo-wall.js?v=3';
import { initShopPet } from './shop-pet.js?v=7';
import { loadProtectedGLB } from './asset-vault.js?v=2';

const canvas = document.getElementById('scene');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const loadingBarFill = document.getElementById('loading-bar-fill');

let loadProgressMax = 4;
function setLoadProgress(pct) {
  loadProgressMax = Math.max(loadProgressMax, Math.min(100, pct));
  if (loadingBarFill) loadingBarFill.style.width = `${loadProgressMax.toFixed(1)}%`;
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // Handled in PostProcessing combine pass (Neutral toon tone map)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // crisp cel-style cast shadows
renderer.shadowMap.autoUpdate = false; // Static boutique lighting: only re-bake shadow map on boot & mood switch!

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38.5, window.innerWidth / window.innerHeight, 0.12, 160);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 1.25;
controls.maxDistance = 12.5;
controls.maxPolarAngle = Math.PI * 0.50;

const post = new PostProcessing(renderer);

// ---------------------------------------------------------
// 1. Warm Boutique Architectural Studio Cyclorama + Studio Softbox PMREM + Sunlit Dust Motes
// ---------------------------------------------------------
const skyUniforms = {
  uTopColor:     { value: new THREE.Color(0xe6d6bf) },
  uMidColor:     { value: new THREE.Color(0xf2e6d5) },
  uHorizonColor: { value: new THREE.Color(0xd5c0a4) },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(58, 32, 24),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTopColor; uniform vec3 uMidColor; uniform vec3 uHorizonColor;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.28, 0.56, h));
        col = mix(col, uTopColor, smoothstep(0.55, 0.92, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
);
scene.add(skyDome);
skyDome.layers.set(1); // excluded from line-art normal pass
// Studio softbox PMREM cubemap (warm arched window softbox + overhead cream bounce + golden brass highlight ribbon)
function buildStudioEnv(topHex, midHex, botHex, softboxStrength = 1.45) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 28, 18),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        cTop: { value: new THREE.Color(topHex) },
        cMid: { value: new THREE.Color(midHex) },
        cBot: { value: new THREE.Color(botHex) },
        uBox: { value: softboxStrength },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vP; uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBot; uniform float uBox;
        void main() {
          vec3 c = vP.y >= 0.0 ? mix(cMid, cTop, pow(vP.y, 0.65)) : mix(cMid, cBot, pow(-vP.y, 0.55));
          // Left arched-window sunlit softbox
          float winBox = pow(max(dot(vP, normalize(vec3(-0.82, 0.42, 0.36))), 0.0), 10.0);
          // Warm overhead boutique ceiling softbox
          float topBox = pow(max(dot(vP, normalize(vec3(0.15, 0.92, 0.35))), 0.0), 12.0);
          // Subtle glass highlight ribbon for oak gallery & vending glass
          float ribbon = pow(max(dot(vP, normalize(vec3(0.55, 0.35, 0.75))), 0.0), 18.0);
          c += vec3(1.0, 0.94, 0.82) * winBox * (uBox * 1.15);
          c += vec3(1.0, 0.91, 0.74) * topBox * (uBox * 0.72);
          c += vec3(0.95, 0.96, 1.0) * ribbon * (uBox * 0.38);
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  envScene.add(envDome);
  const rt = pmrem.fromScene(envScene, 0.038);
  pmrem.dispose();
  return rt.texture;
}

const envTextures = {
  afternoon:  buildStudioEnv(0xf6ebd8, 0xe8d5ba, 0xa88f72, 1.35),
  golden:     buildStudioEnv(0x6e4e40, 0xe2a86e, 0x452f24, 1.45),
  cozy_night: buildStudioEnv(0x1b2136, 0x3b302a, 0x1a1514, 1.55),
};
scene.environment = envTextures.afternoon;
scene.fog = new THREE.FogExp2(0xe9dcc8, 0.012);

// Soft warm sunlit dust motes drifting inside the boutique
function createDustField() {
  const count = 180;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color(0xfff5d8),
    new THREE.Color(0xffe1a0),
    new THREE.Color(0xfff0cc),
  ];
  for (let i = 0; i < count; i++) {
    positions[i * 3]     = -2.1 + Math.random() * 4.2;
    positions[i * 3 + 1] = 0.35 + Math.random() * 2.55;
    positions[i * 3 + 2] = -1.75 + Math.random() * 3.4;
    const col = palette[i % palette.length];
    const br = 0.6 + Math.random() * 0.4;
    colors[i * 3]     = col.r * br;
    colors[i * 3 + 1] = col.g * br;
    colors[i * 3 + 2] = col.b * br;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,252,240,0.95)');
  g.addColorStop(0.35, 'rgba(255,232,182,0.45)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);

  const mat = new THREE.PointsMaterial({
    size: 0.055,
    map: new THREE.CanvasTexture(sprite),
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geo, mat);
}
const dustField = createDustField();
dustField.layers.set(1);
scene.add(dustField);

// ---------------------------------------------------------
// 2. 三渲二 Lighting: warm key sun (crisp cel shadows) + cool lavender sky ambient
//    => shadows shift hue toward violet/blue instead of just going grey (anime colour theory)
// ---------------------------------------------------------
const hemiLight = new THREE.HemisphereLight(0xbcc2f2, 0xf2c9a6, 2.2);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff0d4, 1.7);
sunLight.position.set(-4.0, 7.0, 4.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 22.0;
sunLight.shadow.camera.left = -4.0;
sunLight.shadow.camera.right = 4.0;
sunLight.shadow.camera.top = 4.0;
sunLight.shadow.camera.bottom = -4.0;
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.02;
sunLight.shadow.radius = 1;
scene.add(sunLight);

// Legacy handles kept so the rest of the app keeps working; toon moods drive them softly.
const windowSpot = new THREE.SpotLight(0xffe9bf, 0.0, 6.0, Math.PI * 0.3, 0.5, 2.0);
windowSpot.position.set(-2.15, 2.02, 0.24);
windowSpot.target.position.set(0.0, 0.0, -0.4);
scene.add(windowSpot);
scene.add(windowSpot.target);
const fillLight = new THREE.DirectionalLight(0xfff0dc, 0.0);
fillLight.position.set(2.8, 3.2, 5.6);
scene.add(fillLight);
const rimLight = new THREE.DirectionalLight(0xffd68e, 0.0);
rimLight.position.set(3.2, 4.4, -3.2);
scene.add(rimLight);

const pendantLight = new THREE.PointLight(0xffc873, 1.0, 3.2, 2.0);
pendantLight.position.set(-1.16, 1.88, -0.22);
scene.add(pendantLight);
const vmLightUpper = new THREE.PointLight(0xfff5e4, 0.5, 1.6, 2.0);
vmLightUpper.position.set(0.54, 1.72, -1.32);
scene.add(vmLightUpper);
const vmLightLower = new THREE.PointLight(0xfff5e4, 0.4, 1.6, 2.0);
vmLightLower.position.set(0.54, 0.94, -1.32);
scene.add(vmLightLower);
const cabLightUpper = new THREE.PointLight(0xfff2da, 0.45, 1.8, 2.0);
cabLightUpper.position.set(1.62, 1.76, -0.08);
scene.add(cabLightUpper);
const cabLightLower = new THREE.PointLight(0xfff2da, 0.4, 1.8, 2.0);
cabLightLower.position.set(1.62, 1.02, -0.08);
scene.add(cabLightLower);
// Warm overhead puck spotlight tucked inside the recessed STAR GATE arch (illuminates oak stage, zero bleed above arch!)
const stargateSpot = new THREE.PointLight(0xffe7a0, 1.05, 1.38, 1.9);
stargateSpot.position.set(-0.64, 1.94, -2.06);
scene.add(stargateSpot);
// Soft warm front-fill light for the hollow 4-cubby counter (illuminates the retro camera, vinyl player, and books!)
const cubbyLight = new THREE.PointLight(0xfff2dc, 0.72, 1.95, 1.8);
cubbyLight.position.set(-0.66, 0.48, -1.22);
scene.add(cubbyLight);

// ---------------------------------------------------------
// Toon material kit: 3-band ramp (lit / thin terminator band / shadow) + crisp anime rim light
// ---------------------------------------------------------
const toonRamp = (() => {
  const data = new Uint8Array(16);
  for (let i = 0; i < 16; i++) data[i] = i < 7 ? 0 : (i === 7 ? 110 : 255);
  const t = new THREE.DataTexture(data, 16, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
const rimUniforms = {
  uRimColor: { value: new THREE.Color(0xfff2d8) },
  uRimStrength: { value: 0.22 },
};
const ARCH_PREFIX = ['Wall_', 'Ceiling_', 'Bulkhead_', 'Shop_', 'Downlight_'];

function makeToonMaterial(src, withRim, customRamp = toonRamp) {
  const m = new THREE.MeshToonMaterial({
    color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
    map: src.map || null,
    gradientMap: customRamp,
    side: src.side,
  });
  m.name = src.name;
  if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (withRim) {
    m.onBeforeCompile = shader => {
      shader.uniforms.uRimColor = rimUniforms.uRimColor;
      shader.uniforms.uRimStrength = rimUniforms.uRimStrength;
      shader.fragmentShader = 'uniform vec3 uRimColor;\nuniform float uRimStrength;\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
            float rim = smoothstep(0.68, 0.74, 1.0 - ndv);
            totalEmissiveRadiance += uRimColor * (0.45 + 0.55 * diffuseColor.rgb) * rim * uRimStrength;
          }`);
    };
    m.customProgramCacheKey = () => 'toon-rim-v2';
  }
  return m;
}

// Brighter 2-band cel ramp for the 16 holo packs so character illustrations pop with zero muddy shading
const packToonRamp = (() => {
  const data = new Uint8Array([195, 195, 255, 255]);
  const t = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

// Procedural 2D anime diagonal glass reflection streaks texture
function makeAnimeGlassTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.moveTo(28, 0); ctx.lineTo(74, 0); ctx.lineTo(0, 118); ctx.lineTo(0, 46); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(96, 0); ctx.lineTo(116, 0); ctx.lineTo(0, 185); ctx.lineTo(0, 154); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(256, 72); ctx.lineTo(256, 126); ctx.lineTo(136, 256); ctx.lineTo(86, 256); ctx.closePath(); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------
// 3. Load Self-Contained Plaza GLB + 13 Live Anti-Fluorescence UE Gulu Balls
// ---------------------------------------------------------
const gltfLoader = new GLTFLoader();
const raycaster = new THREE.Raycaster();
raycaster.layers.enableAll(); // Hit-test both layer 0 props and layer 1 glass / Gulu Balls!
const ndc = new THREE.Vector2();

let factory = null;
let manifest = null;
const screenTargetSet = new Set();
const vendingTargetSet = new Set();
const cabinetTargetSet = new Set();
const counterTargetSet = new Set();
const stargateTargetSet = new Set();
const raycastRoots = [];
let hoveredZone = null;
const windowMats = [];

function prepareBallGeometry(geometry) {
  for (let i = 1; i <= 3; i++) {
    const source = geometry.getAttribute(`uv${i}`) || geometry.getAttribute('uv');
    geometry.setAttribute(`aUv${i}`, source);
  }
  const colors = geometry.getAttribute('color');
  const n = geometry.getAttribute('position').count;
  const data = new Float32Array(n * 4).fill(1);
  if (colors) {
    for (let i = 0; i < n; i++) {
      data[i * 4]     = colors.getX(i);
      data[i * 4 + 1] = colors.getY(i);
      data[i * 4 + 2] = colors.getZ(i);
      data[i * 4 + 3] = colors.itemSize === 4 ? colors.getW(i) : 1;
    }
  }
  geometry.setAttribute('aVertexColor', new THREE.BufferAttribute(data, 4));
}

function makeExtraPassMesh(source, material) {
  const mesh = source.isSkinnedMesh
    ? new THREE.SkinnedMesh(source.geometry, material)
    : new THREE.Mesh(source.geometry, material);
  mesh.position.copy(source.position);
  mesh.quaternion.copy(source.quaternion);
  mesh.scale.copy(source.scale);
  if (source.isSkinnedMesh) {
    mesh.bindMode = source.bindMode;
    mesh.skeleton = source.skeleton;
    mesh.bindMatrix.copy(source.bindMatrix);
    mesh.bindMatrixInverse.copy(source.bindMatrixInverse);
  }
  mesh.frustumCulled = false;
  mesh.renderOrder = material.userData.outline ? 1 : 2;
  return mesh;
}

async function mountLiveGuluBall(catalog, placement, matCache) {
  const ball = catalog.balls.find(b => b.id === placement.id);
  if (!ball) return null;
  const gltf = await loadProtectedGLB({
    loader: gltfLoader,
    vaultPath: `shop/models/${ball.model.replace(/\.glb$/i, '.rkbin')}`,
    localUrl: `./assets/models/${ball.model}`,
  });
  const root = gltf.scene;
  const originals = [];
  root.traverse(o => { if (o.isMesh) originals.push(o); });

  const getMat = path => {
    if (!matCache.has(path)) matCache.set(path, factory.create(catalog.materials[path]));
    return matCache.get(path);
  };

  for (const mesh of originals) {
    prepareBallGeometry(mesh.geometry);
    mesh.frustumCulled = false;
    const old = mesh.material;
    const binding = gltf.parser.associations.get(old);
    const sourceIndex = binding?.materials;
    const record = ball.materials.find(x => x.index === sourceIndex) || ball.materials[0];
    const profile = catalog.materials[record.path];
    mesh.material = await getMat(record.path);
    old?.dispose?.();
    mesh.renderOrder = mesh.material.transparent ? 4 : 3;

    for (const addPath of (profile.additional || [])) {
      const addMat = await getMat(addPath);
      const extra = makeExtraPassMesh(mesh, addMat);
      mesh.parent.add(extra);
    }
  }

  root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isSkinnedMesh) { o.skeleton.update(); o.computeBoundingBox(); } });
  const bounds = new THREE.Box3().setFromObject(root);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const dim = Math.max(size.x, size.y, size.z, 1e-4);

  const centered = new THREE.Group();
  centered.add(root);
  root.position.sub(center);
  const scaleFactor = (placement.radius * 2.0) / dim;
  centered.scale.setScalar(scaleFactor);

  const holder = new THREE.Group();
  holder.name = placement.name;
  holder.add(centered);
  // Keep native UE multi-pass Gulu Balls on layer 1 so they retain their own UE cel outlines cleanly!
  holder.traverse(c => c.layers.set(1));
  holder.position.set(...placement.position);
  holder.quaternion.set(...placement.quaternion);
  // Register the 12 cabinet Gulu Balls as clickable Display Cabinet targets!
  if (placement.name.startsWith('Cab_')) {
    holder.traverse(c => {
      if (c.isMesh && !c.material?.userData?.outline) {
        cabinetTargetSet.add(c);
      }
    });
  }
  raycastRoots.push(holder);
  scene.add(holder);
  return holder;
}

// Smooth camera tween
const camAnim = {
  active: false,
  startPos: new THREE.Vector3(),
  endPos: new THREE.Vector3(),
  startTgt: new THREE.Vector3(),
  endTgt: new THREE.Vector3(),
  startFov: 34.5,
  endFov: 34.5,
  t: 0,
};

let currentCamPreset = 'Hero_Camera';

function goToCamera(presetName, instant = false) {
  const p = manifest?.cameras?.[presetName];
  if (!p) return;
  currentCamPreset = presetName;
  document.querySelectorAll('.cam-btn').forEach(b => b.classList.toggle('active', b.dataset.cam === presetName));
  if (instant) {
    camera.position.set(...p.position);
    controls.target.set(...p.target);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    controls.update();
    camAnim.active = false;
    return;
  }
  camAnim.startPos.copy(camera.position);
  camAnim.endPos.set(...p.position);
  camAnim.startTgt.copy(controls.target);
  camAnim.endTgt.set(...p.target);
  camAnim.startFov = camera.fov;
  camAnim.endFov = p.fov;
  camAnim.t = 0;
  camAnim.active = true;
}

// 三渲二 Anime Color-Script Moods:
//   - Stepped cel lighting (sunLight) + Hue-Shifted Shadows (cool lavender/violet/indigo hemiLight)
//   - Colored anime ink outlines (lineCol + lineTint) + crisp Fresnel rim highlights
const MOODS = {
  afternoon: {
    skyTop: 0xcbe4ff, skyMid: 0xfaf2e4, skyHor: 0xf4dec4, fog: 0xf4e8d8, fogDensity: 0.005,
    sunCol: 0xfff3d6, sunInt: 1.42, sunPos: [-4.2, 6.4, 4.8],
    hemiSky: 0xb6c2f8, hemiGnd: 0xf0c4a8, hemiInt: 2.02, // cool lavender sky -> anime hue-shifted shadows!
    pendantInt: 0.85, vmInt: 0.55, cabInt: 0.50,
    rimCol: 0xfff5dc, rimStrength: 0.24,
    lineCol: 0x42261b, lineTint: 0.56, outline: 0.92,
    exposure: 1.00, bloom: 0.22, threshold: 1.28, vignette: 0.12,
    guluExp: 0.94, guluGlow: 0.22, dustOpacity: 0.45,
    winTint: 0xffffff, backTint: 0xffffff,
  },
  golden: {
    skyTop: 0x624478, skyMid: 0xf08c62, skyHor: 0xffca88, fog: 0xe89e78, fogDensity: 0.007,
    sunCol: 0xffa65c, sunInt: 1.55, sunPos: [-5.4, 3.8, 4.2],
    hemiSky: 0x9e82e2, hemiGnd: 0xe2926c, hemiInt: 1.92, // rich violet-magenta sunset shadow shift!
    pendantInt: 1.65, vmInt: 0.72, cabInt: 0.65,
    rimCol: 0xffbe73, rimStrength: 0.30,
    lineCol: 0x3b1c28, lineTint: 0.52, outline: 0.94,
    exposure: 1.00, bloom: 0.26, threshold: 1.24, vignette: 0.18,
    guluExp: 0.95, guluGlow: 0.25, dustOpacity: 0.58,
    winTint: 0xffbfa0, backTint: 0xffe0c4,
  },
  cozy_night: {
    skyTop: 0x182042, skyMid: 0x263262, skyHor: 0x1a2244, fog: 0x1c2446, fogDensity: 0.010,
    sunCol: 0x7ea6ff, sunInt: 0.52, sunPos: [-4.2, 6.4, 4.8],
    hemiSky: 0x5c72c8, hemiGnd: 0x725046, hemiInt: 1.48, // deep anime cobalt-indigo night shadows!
    pendantInt: 2.85, vmInt: 1.15, cabInt: 1.05,
    rimCol: 0xffcf7c, rimStrength: 0.26,
    lineCol: 0x18182e, lineTint: 0.50, outline: 0.92,
    exposure: 1.02, bloom: 0.30, threshold: 1.18, vignette: 0.24,
    guluExp: 0.96, guluGlow: 0.28, dustOpacity: 0.38,
    winTint: 0x5468a8, backTint: 0xffdfa8,
  },
};

function setMood(name) {
  const m = MOODS[name];
  if (!m) return;
  document.querySelectorAll('.mood-btn').forEach(b => b.classList.toggle('active', b.dataset.mood === name));
  skyUniforms.uTopColor.value.setHex(m.skyTop);
  skyUniforms.uMidColor.value.setHex(m.skyMid);
  skyUniforms.uHorizonColor.value.setHex(m.skyHor);
  renderer.setClearColor(m.skyMid, 1);
  scene.fog.color.setHex(m.fog);
  scene.fog.density = m.fogDensity;
  scene.environment = null; // Pure cel shading (no photorealistic PBR IBL sheen!)
  sunLight.color.setHex(m.sunCol); sunLight.intensity = m.sunInt; sunLight.position.set(...m.sunPos);
  hemiLight.color.setHex(m.hemiSky); hemiLight.groundColor.setHex(m.hemiGnd); hemiLight.intensity = m.hemiInt;
  pendantLight.intensity = m.pendantInt;
  vmLightUpper.intensity = m.vmInt;
  vmLightLower.intensity = m.vmInt * 0.85;
  cabLightUpper.intensity = m.cabInt;
  cabLightLower.intensity = m.cabInt * 0.86;
  stargateSpot.intensity = m.pendantInt * 0.95 + 0.35;
  cubbyLight.intensity = m.vmInt * 1.15;
  rimUniforms.uRimColor.value.setHex(m.rimCol);
  rimUniforms.uRimStrength.value = m.rimStrength;
  post.toneMode = 1; // Khronos Neutral keeps flat cel palette vibrant and true!
  post.outline = m.outline;
  post.lineColor.setHex(m.lineCol);
  post.lineTint = m.lineTint;
  post.exposure = m.exposure;
  post.strength = m.bloom;
  post.threshold = m.threshold;
  post.vignette = m.vignette;
  dustField.material.opacity = m.dustOpacity;
  for (const wm of windowMats) {
    wm.mat.color.setHex(wm.isWindow ? m.winTint : m.backTint);
  }
  if (factory) {
    factory.uniforms.uExposure.value = m.guluExp;
    factory.uniforms.uGlow.value = m.guluGlow;
    factory.uniforms.uLightDirection.value.set(...m.sunPos).normalize();
  }
  renderer.shadowMap.needsUpdate = true;
}

// ---------------------------------------------------------
// 4. Blue CRT Curved-Arc Pack Selector + Multi-Pack Tear Queue + Storybook Backpack
// ---------------------------------------------------------
const STATE_KEY = 'roco_shop_state_v1';
let coins = 2400;
const collectedSpirits = new Set();
const spiritFoils = new Map(); // spiritId -> best rolled foil finish key
const unopenedPacks = new Map();

try {
  const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
  if (saved && typeof saved === 'object') {
    if (typeof saved.coins === 'number' && Number.isFinite(saved.coins)) coins = saved.coins;
    if (Array.isArray(saved.spirits)) saved.spirits.forEach(id => collectedSpirits.add(id));
    if (saved.foils && typeof saved.foils === 'object') {
      for (const [id, fKey] of Object.entries(saved.foils)) spiritFoils.set(id, String(fKey));
    }
    if (saved.unopened && typeof saved.unopened === 'object') {
      for (const [id, qty] of Object.entries(saved.unopened)) {
        if (qty > 0) unopenedPacks.set(id, Number(qty));
      }
    }
  }
} catch {
  // Ignore malformed storage
}

function saveShopState() {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({
      coins,
      spirits: [...collectedSpirits],
      foils: Object.fromEntries(spiritFoils.entries()),
      unopened: Object.fromEntries(unopenedPacks.entries()),
    }));
  } catch {
    // Optional storage
  }
}

function addUnopenedPacks(packIds) {
  if (!packIds?.length) return;
  for (const id of packIds) {
    unopenedPacks.set(id, (unopenedPacks.get(id) || 0) + 1);
  }
  saveShopState();
  backpackUI?.pulseBadge();
}

let prevCamBeforeShop = 'Hero_Camera';
let tearQueue = [];
let tearQueueIndex = 0;
let currentPackOpened = false;

const shopModal = document.getElementById('shop-modal');
const coinBalanceEl = document.getElementById('coin-balance');
const dexCountEl = document.getElementById('dex-count');
const dispenseVeil = document.getElementById('dispense-veil');
const dispenseImg = document.getElementById('dispense-img');
const dispenseSub = document.getElementById('dispense-sub');
const openerOverlay = document.getElementById('opener-overlay');
const openerFrame = document.getElementById('opener-frame');

function updateWalletUI() {
  coinBalanceEl.textContent = coins.toLocaleString('en-US');
  dexCountEl.textContent = String(collectedSpirits.size);
  saveShopState();
  arcShop?.refresh();
  backpackUI?.refresh();
}

function launchQueuePack(idx) {
  tearQueueIndex = idx;
  currentPackOpened = false;
  const packId = tearQueue[idx];
  if (!packId) {
    closePackOpener(false);
    return;
  }
  shopModal.hidden = true;
  dispenseVeil.hidden = true;
  arcShop.close();
  openerOverlay.hidden = false;
  document.body.classList.add('modal-open');
  openerFrame.src = `./holo-opener/index.html?pack=${encodeURIComponent(packId)}&idx=${idx + 1}&total=${tearQueue.length}&t=${Date.now()}`;
}

function openShopModal() {
  if (!shopModal.hidden) return;
  prevCamBeforeShop = currentCamPreset;
  goToCamera('Screen_Camera', false);
  dispenseVeil.hidden = true;
  shopModal.hidden = false;
  document.body.classList.add('modal-open');
  arcShop.open();
}

function closeShopModal(restoreCamera = true) {
  shopModal.hidden = true;
  dispenseVeil.hidden = true;
  arcShop.close();
  if (openerOverlay.hidden) {
    document.body.classList.remove('modal-open');
    if (restoreCamera) goToCamera(prevCamBeforeShop || 'Hero_Camera', false);
  }
}

function closePackOpener(reopenShop = false) {
  // Any purchased packs not yet torn in tearQueue automatically go into the Backpack '卡包' tab!
  if (tearQueue.length > 0) {
    const startIdx = currentPackOpened ? tearQueueIndex + 1 : tearQueueIndex;
    const remaining = tearQueue.slice(startIdx).filter(Boolean);
    if (remaining.length > 0) addUnopenedPacks(remaining);
  }
  openerOverlay.hidden = true;
  openerFrame.src = 'about:blank';
  tearQueue = [];
  tearQueueIndex = 0;
  currentPackOpened = false;
  if (reopenShop) {
    shopModal.hidden = false;
    document.body.classList.add('modal-open');
    arcShop.open();
  } else {
    document.body.classList.remove('modal-open');
    goToCamera(prevCamBeforeShop || 'Hero_Camera', false);
  }
}

const spiritModelViewer = createSpiritInspectStage({
  modalEl: document.getElementById('spirit-viewer-modal'),
  basePath: './assets/spirits_3d/',
});

const musicPlayer = initMusicPlayer({
  pillEl: document.getElementById('vinyl-pill'),
  modalEl: document.getElementById('listening-room-modal'),
});

let markActive = () => {};
const petToastEl = document.getElementById('shop-pet-toast');
let petToastTimer = 0;
function showPetToast(msg) {
  if (!petToastEl) return;
  petToastEl.textContent = msg;
  petToastEl.classList.add('show');
  clearTimeout(petToastTimer);
  petToastTimer = setTimeout(() => petToastEl.classList.remove('show'), 2800);
}

const shopPet = initShopPet({
  scene,
  onPetToast: showPetToast,
  onMarkActive: () => markActive(),
});

const photoWall = initStargatePhotoWall({
  scene,
  camera,
  renderer,
  controls,
  raycaster,
  toonRamp,
  fileInputEl: document.getElementById('pw-file-input'),
  toolbarEl: document.getElementById('pw-toolbar'),
  lightboxEl: document.getElementById('pw-lightbox'),
  onFocusStargate: () => goToCamera('Stargate_Camera', false),
  onMarkActive: () => markActive(),
});

const backpackUI = initBackpackUI({
  buttonEl: document.getElementById('backpack-btn'),
  buttonImgEl: document.getElementById('backpack-btn-img'),
  badgeEl: document.getElementById('backpack-badge'),
  modalEl: document.getElementById('backpack-modal'),
  getUnopenedPacks: () => unopenedPacks,
  getCollectedSpirits: () => collectedSpirits,
  getSpiritFoil: id => spiritFoils.get(id) || 'basic',
  getActiveShopPetId: () => shopPet.getActivePetId(),
  onToggleShopPet: spirit => {
    if (shopPet.getActivePetId() === spirit.id) {
      shopPet.dismissPet();
      showPetToast(`已将「${spirit.spirit}」收回背包`);
    } else {
      shopPet.spawnPet(spirit);
      if (currentCamPreset !== 'Hero_Camera') goToCamera('Hero_Camera', false);
    }
  },
  onUsePack: packId => {
    const cur = unopenedPacks.get(packId) || 0;
    if (cur <= 0) return;
    if (cur <= 1) unopenedPacks.delete(packId);
    else unopenedPacks.set(packId, cur - 1);
    saveShopState();
    backpackUI.refresh();
    prevCamBeforeShop = currentCamPreset;
    tearQueue = [packId];
    launchQueuePack(0);
  },
  onInspectSpirit: spirit => {
    spiritModelViewer.open(spirit, { initialMode: 'card', backLabel: '← 返回背包' });
  },
});

const arcShop = initArcShop({
  modalEl: shopModal,
  getCoins: () => coins,
  spendCoins: amount => { coins = Math.max(0, coins - amount); updateWalletUI(); },
  refillCoins: amount => { coins += amount; updateWalletUI(); },
  isOwned: id => collectedSpirits.has(id),
  onClose: () => closeShopModal(true),
  onStoreToBackpack: queue => {
    addUnopenedPacks(queue);
  },
  onCheckoutQueue: queue => {
    tearQueue = queue;
    const firstPack = getPackById(queue[0]);
    dispenseImg.src = firstPack.packImg;
    dispenseSub.textContent = queue.length > 1
      ? `已购入 ${queue.length} 包全息卡包 · 准备依次撕开第 1 / ${queue.length} 包！`
      : `已购买「${firstPack.name}」· 正在进入全息撕卡台…`;
    dispenseVeil.hidden = false;
    setTimeout(() => launchQueuePack(0), 760);
  },
});

document.getElementById('btn-refill').addEventListener('click', () => {
  coins += 2000;
  updateWalletUI();
});

// Listen to messages from holo-opener iframe
window.addEventListener('message', e => {
  if (!e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'pack-opened' && Array.isArray(e.data.spirits)) {
    currentPackOpened = true;
    const incomingFoils = e.data.foils || {};
    for (const sid of e.data.spirits) {
      collectedSpirits.add(sid);
      const nextFoil = incomingFoils[sid] || 'basic';
      const prevFoil = spiritFoils.get(sid);
      if (!prevFoil || getFoilMeta(nextFoil).rank >= getFoilMeta(prevFoil).rank) {
        spiritFoils.set(sid, nextFoil);
      }
    }
    updateWalletUI();
  } else if (e.data.type === 'next-in-queue') {
    launchQueuePack(tearQueueIndex + 1);
  } else if (e.data.type === 'buy-another') {
    closePackOpener(true);
  } else if (e.data.type === 'close-opener') {
    closePackOpener(false);
  }
});

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (photoWall.isLightboxOpen()) photoWall.closeLightbox();
    else if (spiritModelViewer.isOpen()) spiritModelViewer.close();
    else if (musicPlayer.isOpen()) musicPlayer.close();
    else if (!openerOverlay.hidden) closePackOpener(false);
    else if (backpackUI.isOpen()) backpackUI.close();
    else if (!shopModal.hidden) closeShopModal(true);
    else {
      photoWall.deselect();
      if (currentCamPreset !== 'Hero_Camera') goToCamera('Hero_Camera', false);
    }
  }
});

// ---------------------------------------------------------
// Direct 3D Click-to-Front-View Interaction:
//   - Click Automatic Vending Machine -> camera flies to Closeup_Camera (正视角) first;
//     once already at Closeup_Camera, clicking the screen / machine opens the Pack Selector!
//   - Click Display Cabinet (or any of its 12 Gulu Balls) -> camera flies to Cabinet_Camera (正视角)!
//   - Click outside (floor / wall / background) while focused -> camera glides back to Hero_Camera!
// ---------------------------------------------------------
const _pPos = new THREE.Vector3();
const _pTgt = new THREE.Vector3();
function isFocusedOnPreset(presetName) {
  const p = manifest?.cameras?.[presetName];
  if (!p || currentCamPreset !== presetName) return false;
  if (camAnim.active) return camAnim.t > 0.85;
  _pPos.set(...p.position);
  _pTgt.set(...p.target);
  return camera.position.distanceTo(_pPos) < 0.36 && controls.target.distanceTo(_pTgt) < 0.36;
}

function matchesNodePrefix(obj, prefixes) {
  let cur = obj;
  while (cur) {
    if (cur.name) {
      for (const p of prefixes) {
        if (cur.name.startsWith(p)) return true;
      }
    }
    cur = cur.parent;
  }
  return false;
}

function pickInteractiveZone(clientX, clientY) {
  if (!raycastRoots.length || !shopModal.hidden || !openerOverlay.hidden || backpackUI.isOpen() || musicPlayer.isOpen() || photoWall.isLightboxOpen()) return null;
  if (photoWall.hitTestPhoto(clientX, clientY)) return 'photo';
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  if (shopPet.hitTest(ndc, camera, raycaster)) return 'pet';
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(raycastRoots, true);
  if (!hits.length) return null;
  const hitObj = hits[0].object;
  if (matchesNodePrefix(hitObj, ['Cubby_RetroCamera', 'Cubby_CamRiser', 'Cubby_Film', 'Cubby_BL_Book', 'Cubby_BR_Book'])) return 'album';
  if (matchesNodePrefix(hitObj, ['Cubby_TT_'])) return 'vinyl';
  if (screenTargetSet.has(hitObj)) return 'screen';
  if (vendingTargetSet.has(hitObj)) return 'vending';
  if (cabinetTargetSet.has(hitObj)) return 'cabinet';
  if (stargateTargetSet.has(hitObj)) return 'stargate';
  if (counterTargetSet.has(hitObj)) return 'counter';
  return null;
}

let pointerDownPos = null;
renderer.domElement.addEventListener('pointermove', e => {
  const zone = pickInteractiveZone(e.clientX, e.clientY);
  if (zone !== hoveredZone) {
    hoveredZone = zone;
    renderer.domElement.style.cursor = zone ? 'pointer' : '';
  }
});
renderer.domElement.addEventListener('pointerdown', e => {
  if (e.button === 0) pointerDownPos = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!pointerDownPos || e.button !== 0) return;
  const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (dist >= 6 || !shopModal.hidden || !openerOverlay.hidden || backpackUI.isOpen() || musicPlayer.isOpen() || photoWall.isLightboxOpen()) return;
  if (photoWall.consumeDragFlag()) return;

  const zone = pickInteractiveZone(e.clientX, e.clientY);
  if (zone === 'pet') {
    shopPet.interact(camera);
  } else if (zone === 'photo') {
    if (!isFocusedOnPreset('Stargate_Camera')) {
      goToCamera('Stargate_Camera', false);
    }
  } else if (zone === 'album') {
    if (currentCamPreset !== 'Counter_Camera') {
      goToCamera('Counter_Camera', false);
    } else {
      photoWall.openAlbum();
    }
  } else if (zone === 'vinyl') {
    photoWall.deselect();
    if (currentCamPreset !== 'Counter_Camera') {
      goToCamera('Counter_Camera', false);
    } else {
      musicPlayer.open();
    }
  } else if (zone === 'vending' || zone === 'screen') {
    photoWall.deselect();
    if (!isFocusedOnPreset('Closeup_Camera')) {
      goToCamera('Closeup_Camera', false);
    } else {
      openShopModal();
    }
  } else if (zone === 'cabinet') {
    photoWall.deselect();
    if (!isFocusedOnPreset('Cabinet_Camera')) {
      goToCamera('Cabinet_Camera', false);
    }
  } else if (zone === 'stargate') {
    if (!isFocusedOnPreset('Stargate_Camera')) {
      goToCamera('Stargate_Camera', false);
    }
  } else if (zone === 'counter') {
    photoWall.deselect();
    if (!isFocusedOnPreset('Counter_Camera')) {
      goToCamera('Counter_Camera', false);
    }
  } else {
    photoWall.deselect();
    if (currentCamPreset !== 'Hero_Camera') {
      goToCamera('Hero_Camera', false);
    }
  }
});

// ---------------------------------------------------------
// 5. Boot & Animation Loop
// ---------------------------------------------------------
async function boot() {
  try {
    if (loadingText) loadingText.textContent = 'LOADING';
    setLoadProgress(6);
    const [manRes, catRes] = await Promise.all([
      fetch('./assets/scene_manifest.json?v=22'),
      fetch('./assets/materials/catalog.json'),
      loadAllSpirits('./assets/'),
    ]);
    const dexTotalEl = document.getElementById('dex-total');
    if (dexTotalEl) dexTotalEl.textContent = `/ ${getAllSpiritsCount()} 图鉴`;
    manifest = await manRes.json();
    const catalog = await catRes.json();
    factory = createMaterialFactory(catalog, renderer);
    setLoadProgress(16);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const plazaGltf = await loadProtectedGLB({
      loader: gltfLoader,
      vaultPath: 'shop/roco_plaza_scene.rkbin',
      localUrl: './assets/roco_plaza_scene.glb?v=22',
      onProgress: (loaded, total) => {
        if (total > 0) setLoadProgress(16 + (loaded / total) * 38);
      },
    });
    setLoadProgress(56);
    const plaza = plazaGltf.scene;
    const targetNames = new Set(manifest.screen_hotspot?.mesh_names || ['VM_Screen_UI', 'VM_Screen_GoldBezel', 'VM_RightPanel_Base']);
    const toonMatCache = new Map();
    const animeGlassMat = new THREE.MeshBasicMaterial({
      map: makeAnimeGlassTexture(),
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    plaza.traverse(o => {
      if (!o.isMesh) return;
      const srcMat = o.material;
      if (srcMat?.map) {
        srcMat.map.anisotropy = maxAniso;
        srcMat.map.needsUpdate = true;
      }
      if (targetNames.has(o.name)) {
        screenTargetSet.add(o);
        vendingTargetSet.add(o);
      } else if (o.name.startsWith('VM_') && o.name !== 'VM_Top_HeroGuluBall') {
        vendingTargetSet.add(o);
      } else if (o.name.startsWith('Cab_')) {
        cabinetTargetSet.add(o);
      } else if (o.name.startsWith('Portal_') || o.name.startsWith('Sign_STAR_GATE')) {
        stargateTargetSet.add(o);
      } else if (o.name.startsWith('Counter_') || o.name.startsWith('Cubby_')) {
        counterTargetSet.add(o);
      }

      if (o.name.includes('Glass')) {
        // 2D anime diagonal glass sheen streaks; placed on layer 1 so packs & Gulu Balls behind glass keep crisp outlines!
        o.material = animeGlassMat;
        o.layers.set(1);
        o.renderOrder = 10;
        o.castShadow = false;
        o.receiveShadow = false;
      } else if (
        o.name.includes('Win_GardenBackdrop') ||
        o.name.includes('Portal_BackroomGlow') ||
        o.name.includes('Portal_StargateBack') ||
        o.name.includes('Portal_FrostedFront') ||
        o.name === 'VM_Screen_UI'
      ) {
        // Pure flat 2D anime background illustration / spotlight alcove / UI panels (DoubleSide prevents backface culling!)
        const basic = new THREE.MeshBasicMaterial({
          map: srcMat?.map || null,
          color: 0xffffff,
          side: THREE.DoubleSide,
        });
        o.material = basic;
        if (o.name !== 'VM_Screen_UI') o.layers.set(1);
        if (o.name.includes('Win_GardenBackdrop')) {
          windowMats.push({ mat: basic, isWindow: true });
        } else if (
          o.name.includes('Portal_BackroomGlow') ||
          o.name.includes('Portal_StargateBack') ||
          o.name.includes('Portal_FrostedFront')
        ) {
          windowMats.push({ mat: basic, isWindow: false });
        }
        o.castShadow = false;
        o.receiveShadow = false;
      } else if (
        o.name.includes('LED') || o.name.includes('Bulb') ||
        o.name.includes('Sign_ROCO') || o.name.includes('Sign_STAR_GATE') ||
        o.name === 'Sign_Emblem_Star'
      ) {
        // Soft glowing cel neon & warm bulbs (exceed bloom threshold 1.28 cleanly, no dark ink outline)
        o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.48, 1.36, 1.05) });
        o.layers.set(1);
        o.castShadow = false;
        o.receiveShadow = false;
      } else if (o.name.includes('HoloPack') || o.name.includes('Table_Pack') || o.name === 'Cubby_RetroCamera') {
        // 16 booster packs & detailed vintage camera: bright 2-step cel ramp so details stay vibrant inside cubbies!
        const key = `${srcMat?.uuid || o.name}_pack`;
        if (!toonMatCache.has(key)) {
          toonMatCache.set(key, makeToonMaterial(srcMat, false, packToonRamp));
        }
        o.material = toonMatCache.get(key);
        // Keep dense high-poly vintage camera on layer 1 so screen-space normal outlines never flicker across micro-dials!
        if (o.name === 'Cubby_RetroCamera') o.layers.set(1);
        o.castShadow = true;
        o.receiveShadow = false;
      } else {
        // Convert all architecture & chunky boutique furniture to 3-band Cel / Toon + Fresnel Rim!
        const isArch = ARCH_PREFIX.some(p => o.name.startsWith(p));
        const withRim = !isArch;
        const key = `${srcMat?.uuid || o.name}_${withRim ? 'rim' : 'flat'}`;
        if (!toonMatCache.has(key)) {
          toonMatCache.set(key, makeToonMaterial(srcMat, withRim, toonRamp));
        }
        o.material = toonMatCache.get(key);
        const noCast = o.name === 'Ceiling_WarmCreamSlab' || o.name.includes('Exterior') || o.name === 'Shop_TileFloor';
        o.castShadow = !noCast;
        o.receiveShadow = true;
      }
    });
    scene.add(plaza);
    raycastRoots.push(plaza);
    shopPet.buildNavMap(plaza);
    setLoadProgress(62);

    const matCache = new Map();
    const totalBalls = Math.max(1, manifest.gulu_balls.length);
    let loadedBalls = 0;
    await Promise.all(
      manifest.gulu_balls.map(p =>
        mountLiveGuluBall(catalog, p, matCache).then(res => {
          loadedBalls += 1;
          setLoadProgress(62 + (loadedBalls / totalBalls) * 38);
          return res;
        })
      )
    );

    setLoadProgress(100);
    goToCamera('Hero_Camera', true);
    setMood('afternoon');
    renderer.shadowMap.needsUpdate = true;
    updateWalletUI();
    handleResize();
    // Restore previously summoned roaming companion if owned
    const savedPetId = shopPet.getSavedPetId();
    if (savedPetId && collectedSpirits.has(savedPetId)) {
      const sp = getSpiritById(savedPetId);
      if (sp) shopPet.spawnPet(sp, { silent: true });
    }
    await new Promise(r => setTimeout(r, 220));
    loadingEl.classList.add('done');
  } catch (err) {
    console.error(err);
    loadingText.textContent = `加载出错：${err.message || err}`;
  }
}

function handleResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.85 ? Math.min(56, 38.5 + (0.85 - camera.aspect) * 34) : 38.5;
  camera.updateProjectionMatrix();
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.resize(sz.x, sz.y);
  if (factory) factory.uniforms.uViewport.value.copy(sz);
}
window.addEventListener('resize', handleResize);

// HUD bindings
document.querySelectorAll('.mood-btn').forEach(btn => {
  btn.addEventListener('click', () => setMood(btn.dataset.mood));
});
let lastInteractAt = performance.now();
markActive = () => { lastInteractAt = performance.now(); };
controls.addEventListener('start', () => { camAnim.active = false; markActive(); });
controls.addEventListener('change', markActive);
renderer.domElement.addEventListener('pointerdown', markActive, { passive: true });
renderer.domElement.addEventListener('wheel', markActive, { passive: true });

let elapsed = 0, lastNow = performance.now(), lastRenderAt = 0;
renderer.setAnimationLoop(now => {
  // Pause main 3D shop completely while any fullscreen modal is open or browser tab is hidden (0% background GPU!)
  if (
    document.hidden ||
    !shopModal.hidden ||
    !openerOverlay.hidden ||
    backpackUI.isOpen() ||
    spiritModelViewer.isOpen() ||
    musicPlayer.isOpen() ||
    photoWall.isLightboxOpen()
  ) {
    lastNow = now;
    return;
  }

  // Full 60 FPS while camera is moving / user interacting; graceful 30 FPS when idle to save GPU & fan noise
  const isBusy = camAnim.active || (now - lastInteractAt < 1600);
  if (!isBusy && (now - lastRenderAt < 32)) return;
  lastRenderAt = now;

  const dt = Math.min((now - lastNow) / 1000, 0.05);
  lastNow = now;
  elapsed += dt;
  if (factory) factory.uniforms.uTime.value = elapsed;
  dustField.position.y = Math.sin(elapsed * 0.35) * 0.08;
  dustField.rotation.y = Math.sin(elapsed * 0.12) * 0.04;
  if (camAnim.active) {
    camAnim.t = Math.min(1, camAnim.t + dt * 1.55);
    const k = 1 - Math.pow(1 - camAnim.t, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, k);
    controls.target.lerpVectors(camAnim.startTgt, camAnim.endTgt, k);
    camera.fov = camAnim.startFov + (camAnim.endFov - camAnim.startFov) * k;
    camera.updateProjectionMatrix();
    if (camAnim.t >= 1) camAnim.active = false;
  }
  controls.update();
  shopPet.update(dt, elapsed, camera);
  skyDome.position.copy(camera.position); // Keep sky dome centered on camera so zooming out never clips against camera.far!
  post.render(scene, camera);
});

boot();
