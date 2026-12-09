import * as THREE from './lib/three.module.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { OrbitControls } from './lib/OrbitControls.js';

import { VERT, FRAG, OUTLINE_VERT, OUTLINE_FRAG } from './pet-engine/shader.js?v=3';
import { Dump, analyzeMaterial, outlineRamp } from './pet-engine/params.js';
import { alternateUvAttribute } from './pet-engine/geometry.js';
import * as Face from './pet-engine/face.js';
import { analyzeFamily, readOutline } from './pet-engine/families.js';
import * as Glassy from './pet-engine/glassy.js';
import { fetchProtectedGLBBuffer, fetchProtectedJson, resolveVaultUrl, isVaultEnabled } from './asset-vault.js?v=2';

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

const manifestCache = new Map();
const dumpCache = new Map();
const glbBufferCache = new Map();
const texCache = new Map();
const SOLID = new Map();

const CLIP_LABEL = {
  Idle: '待机', Happy: '开心', Show: '炫耀', Skill1Loop: '技能一',
  Skill2Loop1: '技能二', Skill3Loop: '绝招', Run: '奔跑', Walk: '行走',
  Relax: '放松', Alert: '警觉', CallOut: '召唤', Anger: '生气',
  Shock: '震惊', Sad: '伤心',
};

const EXPR_BY_NAME = new Map(Face.EXPRESSIONS.map(e => [e.name, e]));

function solidTexture(rgb) {
  const c = Array.isArray(rgb) ? rgb : [1, 1, 1];
  const key = c.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(',');
  if (SOLID.has(key)) return SOLID.get(key);
  const t = new THREE.DataTexture(new Uint8Array([...key.split(',').map(Number), 255]), 1, 1);
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  SOLID.set(key, t);
  return t;
}

function loadRawTexture(url, noMip = false) {
  if (!url) return Promise.resolve(null);
  const key = noMip ? `${url}\0nomip` : url;
  if (texCache.has(key)) return texCache.get(key);
  const p = new Promise(resolve => {
    texLoader.load(
      url,
      t => {
        t.colorSpace = THREE.NoColorSpace; // UE shader decodes sRGB internally!
        t.flipY = false;
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        if (noMip) {
          t.generateMipmaps = false;
          t.minFilter = THREE.LinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.anisotropy = 1;
        }
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      () => resolve(null)
    );
  });
  texCache.set(key, p);
  return p;
}

const v4 = a => new THREE.Vector4(a[0], a[1], a[2], a[3] == null ? 0 : a[3]);
function packUniforms(u) {
  const out = {};
  for (const [k, val] of Object.entries(u)) {
    if (Array.isArray(val) && Array.isArray(val[0])) out[k] = { value: val.map(v4) };
    else if (Array.isArray(val)) out[k] = { value: v4(val) };
    else out[k] = { value: val };
  }
  return out;
}

function definesFor(geometry) {
  const d = {};
  if (geometry?.getAttribute('color')) {
    d.HAS_COLOR = '';
    if (geometry.getAttribute('color').itemSize === 4) d.HAS_COLOR_ALPHA = '';
  }
  if (geometry?.getAttribute?.('uv1')) d.HAS_UV1 = '';
  if (geometry?.getAttribute?.('uv2')) d.HAS_UV2 = '';
  if (alternateUvAttribute(geometry) === 'uv2') d.ALT_UV2 = '';
  return d;
}

function geometrySize(geometry) {
  if (!geometry) return [1, 1, 1];
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  return [
    Math.max(b.max.x - b.min.x, 1e-4),
    Math.max(b.max.y - b.min.y, 1e-4),
    Math.max(b.max.z - b.min.z, 1e-4),
  ];
}

function geometryCenter(geometry) {
  if (!geometry) return new THREE.Vector3();
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox.getCenter(new THREE.Vector3());
}

function firstMat(dump, rx) {
  for (const m of dump.mats.values()) {
    const n = m.name || '';
    if (rx.test(n)) return n;
  }
  return null;
}

async function getManifest(basePath) {
  if (!manifestCache.has(basePath)) {
    manifestCache.set(
      basePath,
      fetch(`${basePath}manifest.json?v=2`).then(r => {
        if (!r.ok) throw new Error(`manifest.json ${r.status}`);
        return r.json();
      })
    );
  }
  return manifestCache.get(basePath);
}

async function getRawDump(vaultPath, localUrl) {
  const cacheKey = (isVaultEnabled() && vaultPath) ? vaultPath : localUrl;
  if (!dumpCache.has(cacheKey)) {
    const p = (isVaultEnabled() && vaultPath)
      ? fetchProtectedJson({ vaultPath, localUrl })
      : fetch(localUrl).then(r => {
          if (!r.ok) throw new Error(`dump ${r.status}`);
          return r.json();
        });
    dumpCache.set(cacheKey, p);
  }
  return dumpCache.get(cacheKey);
}

async function getRawGLBBuffer(vaultPath, localUrl) {
  const cacheKey = isVaultEnabled() ? vaultPath : localUrl;
  if (!glbBufferCache.has(cacheKey)) {
    glbBufferCache.set(cacheKey, fetchProtectedGLBBuffer({ vaultPath, localUrl }));
  }
  return glbBufferCache.get(cacheKey);
}

async function loadCachedGLB(vaultPath, localUrl) {
  const buf = await getRawGLBBuffer(vaultPath, localUrl);
  return gltfLoader.parseAsync(buf.slice(0), '');
}

/**
 * Background preloader: warms up dump.json + encrypted model.rkbin into memory & CacheStorage
 * while the user is still looking at / tearing open the foil pack!
 */
export function preloadSpiritAssets(spiritList) {
  if (!Array.isArray(spiritList)) return;
  for (const s of spiritList) {
    if (!s || !s.dir || !s.asset) continue;
    const encDir = encodeURIComponent(s.dir);
    const encAsset = encodeURIComponent(s.asset);
    const dumpVaultPath = `pets/${encDir}/dump.json`;
    const dumpLocalUrl = `/pet-files/${encDir}/dump.json`;
    const glbVaultPath = `pets/${encDir}/forms/${encAsset}/model.rkbin`;
    const glbLocalUrl = `/pet-files/${encDir}/forms/${encAsset}/model.glb`;
    getRawDump(dumpVaultPath, dumpLocalUrl).catch(() => {});
    getRawGLBBuffer(glbVaultPath, glbLocalUrl).catch(() => {});
  }
}

/**
 * Load ANY Roco Kingdom 3D pet (either from the 706-model /pet-files/ library OR legacy 16-pack manifest)
 * using the exact UE shader pipeline from 网页展示!
 * Set `linearOutput: true` when rendering into an HDR Linear post-processing target (like the main 3D shop)
 * so colors are NOT double-gamma-encoded / washed out!
 */
export async function loadUEPetInstance(packOrSpirit, basePath = './assets/spirits_3d/', { withOutlines = true, linearOutput = false } = {}) {
  let dumpUrl, dumpVaultPath, glbUrl, glbVaultPath, texDir, texVaultDir, assetName;

  if (packOrSpirit && typeof packOrSpirit === 'object' && packOrSpirit.dir && packOrSpirit.asset) {
    // Direct 706-model library route (/pet-files/<dir>/... locally, or Cloudflare Worker Vault in prod)
    const encDir = encodeURIComponent(packOrSpirit.dir);
    const encAsset = encodeURIComponent(packOrSpirit.asset);
    assetName = packOrSpirit.asset;
    dumpVaultPath = `pets/${encDir}/dump.json`;
    dumpUrl = `/pet-files/${encDir}/dump.json`;
    glbVaultPath = `pets/${encDir}/forms/${encAsset}/model.rkbin`;
    glbUrl = `/pet-files/${encDir}/forms/${encAsset}/model.glb`;
    texVaultDir = `pets/${encDir}/forms/${encAsset}/tex`;
    texDir = `/pet-files/${encDir}/forms/${encAsset}/tex`;
  } else {
    const packId = typeof packOrSpirit === 'string' ? packOrSpirit : (packOrSpirit?.id || 'shuilanlan');
    const manifest = await getManifest(basePath);
    const packEntry = manifest.packs[packId] || manifest.packs.shuilanlan;
    const assetMeta = manifest.assets[packEntry.asset];
    assetName = assetMeta.asset;
    dumpVaultPath = null;
    dumpUrl = `${basePath}${assetMeta.dump}`;
    glbVaultPath = `spirits_3d/${assetMeta.glb.replace(/\.glb$/i, '.rkbin')}`;
    glbUrl = `${basePath}${assetMeta.glb}`;
    texVaultDir = null;
    texDir = `${basePath}${assetMeta.texDir}`;
  }

  const [rawDump, gltf] = await Promise.all([
    getRawDump(dumpVaultPath, dumpUrl),
    loadCachedGLB(glbVaultPath, glbUrl),
  ]);

  const formMeta = (rawDump.forms || []).find(f => f.asset === assetName) || (rawDump.forms && rawDump.forms[0]) || { asset: assetName };
  const dump = new Dump(rawDump, formMeta);

  const shared = {
    uTime: { value: 0 },
    uCamDir: { value: new THREE.Vector3(0, 0, -1) },
    uFaceUv: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    uFaceCard: { value: 0 },
    uGlassyMain: { value: solidTexture([1, 1, 1]) },
    uGlassyStar: { value: solidTexture([1, 1, 1]) },
    uObjectBounds: { value: new THREE.Vector4(0, 0.7, 0, 1.5) },
    uSceneDepth: { value: null },
    uDepthRange: { value: 1 },
    uViewport: { value: new THREE.Vector2(360, 360) },
  };

  const root = gltf.scene;
  const meshes = [];
  root.traverse(o => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.frustumCulled = false;
      o.userData.rkName = o.material?.name || '';
      o.material?.dispose?.();
      o.material = null;
      meshes.push(o);
    }
  });

  // Keep native meter units for UE outline & refraction math, then wrap inside normalized group
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const bindHeight = Math.max(rawSize.y, 1e-4);

  const names = meshes.map(m => m.userData.rkName);
  const slots = Face.faceSlots(names);
  const olName = firstMat(dump, /_Ol$/);
  const fbRamp = Array.from({ length: 5 }, () => [0.014, 0.006, 0.036]);
  const ramp = olName ? outlineRamp(dump, olName) : fbRamp;

  // Build exact set of texture stems declared in dump.json so we NEVER waste cross-ocean 404 requests!
  const availableStems = new Set();
  if (formMeta?.textures && typeof formMeta.textures === 'object') {
    for (const rec of Object.values(formMeta.textures)) {
      const f = rec?.file ? String(rec.file).split('/').pop() : '';
      if (f) availableStems.add(f.replace(/\.png$/i, ''));
    }
  }
  const hasKnownManifest = availableStems.size > 0;

  const resolveTex = async (stem, noMip = false) => {
    if (!stem) return null;
    if (hasKnownManifest && !availableStems.has(stem)) return null;
    const file = `${encodeURIComponent(stem)}.png`;
    const url = texVaultDir
      ? await resolveVaultUrl(`${texVaultDir}/${file}`, `${texDir}/${file}`)
      : `${texDir}/${file}`;
    return loadRawTexture(url, noMip);
  };

  // Pre-analyze ALL meshes synchronously first, then fire ALL texture downloads in ONE parallel batch!
  // (Eliminates 8-15 sequential round-trips per pet -> 1 single parallel round-trip!)
  const interiorPromise = resolveTex(Glassy.INTERIOR_TEX);
  const meshPlans = [];
  for (const mesh of meshes) {
    const name = mesh.userData.rkName;
    if (!name) continue;
    const parents = dump.parentNames(name);
    const isMeshFace = parents.some(p => /P_Eyes_Mesh/i.test(p));
    const slot = slots.get(name);
    const geo = mesh.geometry;
    const bounds = geometrySize(geo);
    const centerGeo = geometryCenter(geo);

    const a = analyzeMaterial(dump, name, {
      meshFace: isMeshFace,
      faceSlot: isMeshFace ? null : (slot == null ? null : slot),
      bounds,
      materialNames: names,
    });
    const native = analyzeFamily(dump, name);
    const translucent = native ? native.transparent : a.translucent;
    const outline = readOutline(dump, name, bindHeight);

    const texBundlePromise = Promise.all([
      native ? Promise.all(native.textures.map(s => resolveTex(s, true))) : Promise.resolve([]),
      outline.id ? resolveTex(outline.id, false) : Promise.resolve(null),
      resolveTex(a.stems.base, false),
      resolveTex(a.stems.mask, false),
      resolveTex(a.stems.matcap, false),
      resolveTex(a.stems.star, false),
      resolveTex(a.stems.flowBand || a.stems.uvFlow, true),
      resolveTex(a.stems.effectMask, true),
      resolveTex(a.stems.effectNoise, true),
      resolveTex(a.stems.water, false),
    ]);

    meshPlans.push({ mesh, name, isMeshFace, slot, geo, bounds, centerGeo, a, native, translucent, outline, texBundlePromise });
  }

  const [interiorShared, ...resolvedBundles] = await Promise.all([
    interiorPromise,
    ...meshPlans.map(p => p.texBundlePromise),
  ]);

  const faceMeshes = [];
  const outlineMeshes = [];

  for (let pi = 0; pi < meshPlans.length; pi++) {
    const { mesh, name, isMeshFace, slot, geo, bounds, centerGeo, a, native, translucent, outline } = meshPlans[pi];
    const [nativeTex, outlineTex, baseTex, maskTex, matcapTex, starTex, flowTex, effMaskTex, effNoiseTex, cauTex] = resolvedBundles[pi];

    const uniforms = {
      ...packUniforms(a.uniforms),
      uNative: { value: (native?.params || Array.from({ length: 12 }, () => [0, 0, 0, 0])).map(v => new THREE.Vector4(...v)) },
      uNative0: { value: nativeTex[0] || solidTexture([0, 0, 0]) },
      uNative1: { value: nativeTex[1] || solidTexture([0, 0, 0]) },
      uNative2: { value: nativeTex[2] || solidTexture([0, 0, 0]) },
      uObjectBounds: shared.uObjectBounds,
      uSceneDepth: shared.uSceneDepth,
      uDepthRange: shared.uDepthRange,
      uViewport: shared.uViewport,
      map: { value: baseTex || solidTexture(a.albedo) },
      uMask: { value: maskTex || solidTexture([1, 1, 1]) },
      uMatcap: { value: matcapTex || solidTexture([1, 1, 1]) },
      uStarTex: { value: starTex || solidTexture([0, 0, 0]) },
      uInteriorTex: { value: interiorShared || solidTexture([0, 0, 0]) },
      uFlowTex: { value: flowTex || solidTexture([0, 0, 0]) },
      uCauTex: { value: cauTex || solidTexture([0, 0, 0]) },
      uEffectMask: { value: effMaskTex || solidTexture([1, 1, 1]) },
      uEffectNoise: { value: effNoiseTex || solidTexture([0, 0, 0]) },
      uHasMask: { value: a.hasMask ? 1 : 0 },
      uBoundsSize: { value: new THREE.Vector4(bounds[0], bounds[1], bounds[2], 0) },
      uObjCenter: { value: new THREE.Vector4(centerGeo.x, centerGeo.y, centerGeo.z, 0) },
      uViewO: { value: new THREE.Vector3(0, 0, 1) },
      uTime: shared.uTime,
      uCamDir: shared.uCamDir,
      uFaceUv: shared.uFaceUv,
      uFaceCard: shared.uFaceCard,
      uGlassyMain: shared.uGlassyMain,
      uGlassyStar: shared.uGlassyStar,
      uGlassyOn: { value: 0 },
      uGlassyRed: { value: new THREE.Vector4() },
      uGlassyGreen: { value: new THREE.Vector4() },
      uGlassyP0: { value: new THREE.Vector4(1, 30, 1.5, 0.1) },
      uGlassyP1: { value: new THREE.Vector4(0, 0.1, 4, 0.35) },
      uGlassyStick0: { value: new THREE.Vector4() },
      uGlassyStick1: { value: new THREE.Vector4() },
      uGlassyStick2: { value: new THREE.Vector4() },
      uGlassyStick3: { value: new THREE.Vector4() },
      uGlassySparkle: { value: new THREE.Vector4() },
      uGlassyRim: { value: new THREE.Vector4() },
    };

    const fragSrc = linearOutput
      ? FRAG.replace(
          /gl_FragColor\s*=\s*([^;]+);/g,
          '{ vec4 _so = $1; float _a = max(_so.a, 1e-4); gl_FragColor = vec4(pow(max(_so.rgb / _a, vec3(0.0)), vec3(2.2)) * _so.a, _so.a); }'
        )
      : FRAG;

    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: fragSrc,
      defines: { ...definesFor(geo), NATIVE_FAMILY: native?.kind || 0 },
      side: native?.side === 'both' ? THREE.DoubleSide : THREE.FrontSide,
      transparent: translucent,
      premultipliedAlpha: true,
      depthWrite: !translucent,
    });
    mat.name = name;
    mesh.material = mat;
    mesh.renderOrder = translucent ? (a.isEffect ? (a.uniforms.uEffect[2] ? 3 : 1) : 2) : 0;
    mesh.userData.rkNative = native?.kind || 0;
    mesh.userData.rkOutline = { ...outline, texture: outlineTex || maskTex || solidTexture([1, 1, 1]) };
    mesh.userData.rkMeshFace = isMeshFace;
    mesh.userData.rkCards = isMeshFace ? Face.availableCards(geo) : [];

    if (slot != null || isMeshFace) faceMeshes.push(mesh);
  }

  // Add per-material UE cel outlines (skipped on small spread card thumbnails for 2x faster pack opening!)
  if (withOutlines) for (const src of meshes) {
    const nm = src.userData.rkName;
    if (!nm || /_Ol$/.test(nm)) continue;
    const m = src.material;
    if (!m || m.transparent || [2, 5, 6].includes(src.userData.rkNative)) continue;
    const ol = src.userData.rkOutline;
    if (!ol || ol.width <= 0) continue;
    const olFragSrc = linearOutput
      ? OUTLINE_FRAG.replace(/gl_FragColor\s*=\s*([^;]+);/g, '{ vec4 _so = $1; gl_FragColor = vec4(pow(max(_so.rgb, vec3(0.0)), vec3(2.2)), _so.a); }')
      : OUTLINE_FRAG;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        ...m.uniforms,
        uWidth: { value: ol.width },
        uOutlineId: { value: ol.texture },
        uOutlineRamp: { value: ol.ramp ? 1 : 0 },
        ...Object.fromEntries((ol.ramp || ramp).map((c, i) => [`uOl${i}`, { value: new THREE.Vector3(...c) }])),
      },
      vertexShader: OUTLINE_VERT,
      fragmentShader: olFragSrc,
      defines: { ...definesFor(src.geometry), NATIVE_FAMILY: src.userData.rkNative || 0 },
      side: THREE.BackSide,
    });
    const clone = src.isSkinnedMesh
      ? new THREE.SkinnedMesh(src.geometry, mat)
      : new THREE.Mesh(src.geometry, mat);
    if (src.isSkinnedMesh) clone.bind(src.skeleton, src.bindMatrix);
    clone.morphTargetInfluences = src.morphTargetInfluences;
    clone.morphTargetDictionary = src.morphTargetDictionary;
    clone.position.copy(src.position);
    clone.quaternion.copy(src.quaternion);
    clone.scale.copy(src.scale);
    clone.renderOrder = -1;
    clone.frustumCulled = false;
    src.parent.add(clone);
    outlineMeshes.push(clone);
  }

  // Setup AnimationMixer + face expression tracks
  const mixer = new THREE.AnimationMixer(root);
  const clips = gltf.animations || [];
  const byName = new Map(clips.map(c => [c.name, c]));
  const clipDump = new Map();
  for (const rec of (formMeta.clips || [])) {
    if (rec?.logical) clipDump.set(rec.logical, rec);
  }

  let currentClipName = null;
  let currentAction = null;
  let activeTracks = [];
  let userCell = [0, 0];
  const idleClip = byName.get('Idle') || byName.get('Relax') || byName.get('Show') || clips[0] || null;

  function playClip(name, once = false) {
    const clip = byName.get(name) || idleClip;
    if (!clip) return;
    const next = mixer.clipAction(clip);
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    if (currentAction && currentAction !== next) {
      currentAction.crossFadeTo(next, 0.22, false);
    }
    next.play();
    currentAction = next;
    currentClipName = clip.name;
    activeTracks = Face.tracksOfClip(clipDump.get(clip.name) || null);
  }

  mixer.addEventListener('finished', () => {
    if (idleClip) playClip(idleClip.name, false);
  });

  if (idleClip) {
    playClip(idleClip.name, false);
    mixer.update(0.016);
  }

  // Fast skinned vertex bounding box (handles floating spirits like 水蓝蓝 & animated root motion!)
  const _box = new THREE.Box3();
  const _v = new THREE.Vector3();
  function samplePosedBox() {
    _box.makeEmpty();
    root.updateMatrixWorld(true);
    for (const o of meshes) {
      if (!o.geometry?.attributes?.position) continue;
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 48));
      for (let i = 0; i < pos.count; i += step) {
        o.getVertexPosition(i, _v);
        _v.applyMatrix4(o.matrixWorld);
        _box.expandByPoint(_v);
      }
    }
    if (_box.isEmpty()) _box.setFromObject(root);
    return _box;
  }

  // Normalize pose scale & center cleanly using actual posed Idle geometry
  const wrapper = new THREE.Group();
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);
  const pBox = samplePosedBox();
  const pSize = pBox.getSize(new THREE.Vector3());
  const pCenter = pBox.getCenter(new THREE.Vector3());
  const maxDim = Math.max(pSize.x, pSize.y, pSize.z, 0.01);
  const scale = 1.42 / maxDim;

  root.scale.setScalar(scale);
  root.position.set(
    -pCenter.x * scale,
    -pBox.min.y * scale + 0.04,
    -pCenter.z * scale
  );
  wrapper.updateMatrixWorld(true);

  const normHeight = pSize.y * scale;
  const restCenterY = normHeight * 0.5 + 0.04;
  shared.uObjectBounds.value.set(0, restCenterY, 0, 1.42);

  // Locate pelvis/root bone if available for smooth O(1) root-motion lock (with posed-box fallback)
  const pelvisName = formMeta.pelvis_bone || '';
  let pelvisBone = null;
  if (pelvisName) {
    root.traverse(o => {
      if (!pelvisBone && o.isBone && o.name === pelvisName) pelvisBone = o;
    });
  }
  const _livePos = new THREE.Vector3();
  const _restPelvisLocal = new THREE.Vector3();
  if (pelvisBone) {
    wrapper.updateMatrixWorld(true);
    pelvisBone.getWorldPosition(_restPelvisLocal);
    wrapper.worldToLocal(_restPelvisLocal);
  }

  // Build ordered animation list with friendly Chinese names
  const actions = [];
  for (const [k, label] of Object.entries(CLIP_LABEL)) {
    if (byName.has(k)) {
      actions.push({ name: k, label, once: !['Idle', 'Walk', 'Run'].includes(k) });
    }
  }
  if (!actions.length && clips.length) {
    actions.push({ name: clips[0].name, label: '待机', once: false });
  }

  const tmpCamDir = new THREE.Vector3();
  const tmpInv = new THREE.Matrix4();
  const tmpV = new THREE.Vector3();

  function updateFrame(dt, elapsed, camera) {
    mixer.update(dt);

    // Lock horizontal (X, Z) root motion in wrapper-LOCAL space so it works identically
    // regardless of actorGroup world position, rotation, or scale (ZERO drift / sliding)!
    wrapper.position.set(0, 0, 0);
    wrapper.updateMatrixWorld(true);
    if (pelvisBone) {
      pelvisBone.getWorldPosition(_livePos);
      wrapper.worldToLocal(_livePos);
      wrapper.position.x = -(_livePos.x - _restPelvisLocal.x);
      wrapper.position.z = -(_livePos.z - _restPelvisLocal.z);
    } else {
      const liveBox = samplePosedBox();
      liveBox.getCenter(_livePos);
      wrapper.worldToLocal(_livePos);
      wrapper.position.x = -_livePos.x;
      wrapper.position.z = -_livePos.z;
    }
    wrapper.updateMatrixWorld(true);

    shared.uTime.value = elapsed;
    camera.getWorldDirection(tmpCamDir);
    shared.uCamDir.value.copy(tmpCamDir);

    // Drive authentic UE eye/mouth UV atlas & mesh-face cards
    const tClip = currentAction ? currentAction.time : 0;
    const hasTracks = activeTracks.some(tk => tk.length);
    const cells = new Array(Face.MAX_FACE_SLOTS);
    if (!hasTracks) {
      const fb = EXPR_BY_NAME.get(Face.faceForClip(currentClipName) || '');
      cells.fill(fb ? fb.cell : userCell);
    } else {
      for (let s = 0; s < Face.MAX_FACE_SLOTS; s++) {
        const card = Face.faceAt(activeTracks[s], tClip);
        const exp = card ? Face.fromCard(card) : null;
        cells[s] = exp ? exp.cell : userCell;
      }
    }
    const u = shared.uFaceUv.value;
    for (let i = 0; i < 4; i++) {
      const a = Face.uvOffsetOf(cells[i * 2]);
      const b = Face.uvOffsetOf(cells[i * 2 + 1]);
      u[i].set(a[0], a[1], b[0], b[1]);
    }
    const eyeExp = Face.fromCard(Face.cardOfCell(cells[0])) || { cell: cells[0] };
    const want = Math.max(2, Face.cardOfCell(eyeExp.cell));
    const meshCards = [...new Set(faceMeshes.filter(m => m.userData.rkMeshFace).flatMap(m => m.userData.rkCards || []))];
    shared.uFaceCard.value = Face.resolveFaceCard(meshCards, want);

    // Per-mesh object-space view dir
    root.updateMatrixWorld(true);
    for (const m of meshes) {
      if (!m.material?.uniforms?.uViewO) continue;
      tmpInv.copy(m.matrixWorld).invert();
      tmpV.copy(tmpCamDir).transformDirection(tmpInv);
      m.material.uniforms.uViewO.value.copy(tmpV).normalize();
    }
  }

  return {
    wrapper,
    height: normHeight,
    rawHeightCm: Number(formMeta.height_cm) || Math.round(rawSize.y * 100),
    actions,
    expressions: Face.EXPRESSIONS,
    playClip,
    setExpression(idx) {
      const exp = Face.EXPRESSIONS[idx];
      if (exp) userCell = exp.cell;
    },
    triggerEmote() {
      const emotes = ['Happy', 'Show', 'Skill1Loop', 'Alert'].filter(n => byName.has(n));
      if (!emotes.length) return;
      playClip(emotes[Math.floor(Math.random() * emotes.length)], true);
    },
    updateFrame,
    dispose() {
      mixer.stopAllAction();
      for (const o of outlineMeshes) { o.removeFromParent(); o.material?.dispose?.(); }
      root.traverse(o => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.geometry?.dispose?.();
          if (Array.isArray(o.material)) o.material.forEach(m => m?.dispose?.());
          else o.material?.dispose?.();
        }
      });
    },
  };
}

/**
 * Build a deep 3D starfield + constellation diorama backdrop inside each card's viewport
 * (inspired by pokemon-capsule-factory.pages.dev!)
 */
function buildCardSpaceBackdrop(accentHex = '#6be2ff', primaryHex = '#182b6e') {
  const group = new THREE.Group();

  // Deep atmospheric radial backdrop sphere
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(9, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uInner: { value: new THREE.Color(primaryHex).multiplyScalar(0.62) },
        uOuter: { value: new THREE.Color(0x060916) },
        uGlow: { value: new THREE.Color(accentHex) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vP;
        uniform vec3 uInner; uniform vec3 uOuter; uniform vec3 uGlow;
        void main(){
          float h = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
          float centerGlow = pow(max(0.0, 1.0 - length(vP.xy)), 2.2);
          vec3 col = mix(uOuter, uInner, smoothstep(0.15, 0.85, h));
          col += uGlow * centerGlow * 0.24;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  group.add(dome);

  // 3D Parallax Starfield Particles at multiple Z depths behind the spirit
  const starCount = 95;
  const pos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 6.5;
    pos[i * 3 + 1] = -1.2 + Math.random() * 4.4;
    pos[i * 3 + 2] = -0.9 - Math.random() * 4.2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      color: new THREE.Color(accentHex).lerp(new THREE.Color(0xffffff), 0.65),
      size: 0.075,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  group.add(stars);

  // Subtle constellation lines in deep Z space
  const cPts = [];
  for (let i = 0; i < 6; i++) {
    cPts.push(new THREE.Vector3(-1.8 + i * 0.72 + (Math.random() - 0.5) * 0.35, 0.4 + Math.sin(i * 1.4) * 0.9, -2.4 - (i % 2) * 0.7));
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(cPts);
  const lines = new THREE.Line(
    lineGeo,
    new THREE.LineBasicMaterial({ color: accentHex, transparent: true, opacity: 0.24, depthWrite: false })
  );
  group.add(lines);

  return { group, stars };
}

/**
 * Embedded-Canvas Multi-Card 3D Renderer (1 shared WebGL context -> blits cleanly into each card's own <canvas> inside .win!)
 * Because each <canvas> is a real DOM child of .win, CSS 3D card tilt, border-radius, holo foil & glare clip 100% pixel-perfectly!
 */
export function createCard3DStage(basePath = '../assets/spirits_3d/') {
  const glCanvas = document.createElement('canvas');
  glCanvas.width = 220;
  glCanvas.height = 236;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(220, 236, false);

  const entries = [];
  let paused = false;
  let rafId = 0;
  let lastNow = performance.now();
  let elapsed = 0;
  let rrCursor = 0;

  function clearCards() {
    for (const e of entries) {
      e.disposed = true;
      if (e.loadTimer) clearTimeout(e.loadTimer);
      e.instance?.dispose();
    }
    entries.length = 0;
    rrCursor = 0;
  }

  function attachCard(packMeta, cardEl, targetCanvas, getTilt, delayMs = 0) {
    const scene = new THREE.Scene();
    const backdrop = buildCardSpaceBackdrop(packMeta.accent || '#7cd4ff', packMeta.color || '#1c3b8e');
    scene.add(backdrop.group);

    const camera = new THREE.PerspectiveCamera(31, targetCanvas.width / targetCanvas.height, 0.05, 30);
    camera.position.set(0, 0.82, 3.25);
    camera.lookAt(0, 0.72, 0);

    const ctx2d = targetCanvas.getContext('2d');
    const entry = {
      packMeta,
      cardEl,
      targetCanvas,
      ctx2d,
      getTilt,
      scene,
      backdrop,
      camera,
      instance: null,
      midY: 0.72,
      disposed: false,
      phase: Math.random() * Math.PI * 2,
      lastRenderedAt: performance.now(),
      loadTimer: 0,
    };
    entries.push(entry);

    const startLoad = () => {
      if (entry.disposed) return;
      loadUEPetInstance(packMeta, basePath, { withOutlines: false })
        .then(inst => {
          if (entry.disposed) {
            inst.dispose();
            return;
          }
          entry.instance = inst;
          entry.midY = Math.max(0.46, inst.height * 0.52 + 0.04);
          scene.add(inst.wrapper);
          camera.position.set(0, entry.midY + 0.08, 3.25);
          camera.lookAt(0, entry.midY, 0);
          entry.lastRenderedAt = performance.now();
          cardEl.classList.add('has-3d');
        })
        .catch(err => {
          console.warn('[UEPet3D] fallback to 2D for', packMeta.id, err);
        });
    };

    if (delayMs > 0) entry.loadTimer = setTimeout(startLoad, delayMs);
    else startLoad();

    return entry;
  }

  function triggerHappy(cardEl) {
    const e = entries.find(x => x.cardEl === cardEl);
    e?.instance?.triggerEmote();
  }

  function renderOneCard(e, now) {
    const cardDt = Math.min((now - e.lastRenderedAt) / 1000, 0.12);
    e.lastRenderedAt = now;

    // Shadowbox parallax camera synced to card's 3D tilt (rx, ry)!
    const tilt = e.getTilt ? e.getTilt() : { rx: 0, ry: 0 };
    const yaw = (tilt.ry * Math.PI / 180) * 0.72 + Math.sin(elapsed * 0.9 + e.phase) * 0.08;
    const pitch = (-tilt.rx * Math.PI / 180) * 0.52;
    const dist = 3.25;
    e.camera.position.set(
      Math.sin(yaw) * dist,
      e.midY + 0.08 + Math.sin(pitch) * 0.95,
      Math.cos(yaw) * dist
    );
    e.camera.lookAt(0, e.midY, 0);
    e.backdrop.stars.rotation.y = elapsed * 0.03;

    e.instance.updateFrame(cardDt, elapsed, e.camera);
    renderer.render(e.scene, e.camera);

    e.ctx2d.clearRect(0, 0, e.targetCanvas.width, e.targetCanvas.height);
    e.ctx2d.drawImage(glCanvas, 0, 0, e.targetCanvas.width, e.targetCanvas.height);
  }

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    elapsed += dt;

    if (paused || !entries.length) return;

    // Round-robin 1 card per frame (eliminates 5x synchronous WebGL->2D GPU stalls while keeping 60fps card tilt!)
    const ready = entries.filter(e => e.instance && e.cardEl.isConnected && e.ctx2d);
    if (!ready.length) return;

    const e = ready[rrCursor % ready.length];
    rrCursor = (rrCursor + 1) % ready.length;
    renderOneCard(e, now);
  }

  rafId = requestAnimationFrame(tick);

  return {
    attachCard,
    clearCards,
    triggerHappy,
    setPaused(flag) { paused = !!flag; },
    destroy() {
      cancelAnimationFrame(rafId);
      clearCards();
      renderer.dispose();
    },
  };
}

/**
 * Dual-Mode Focused Viewer (Exact pokemon-capsule-factory.pages.dev Card Encapsulation <-> Full 360° UE 3D Spirit Model!)
 */
export function createSpiritInspectStage({ modalEl, basePath = './assets/spirits_3d/', onClose }) {
  const backBtn = modalEl.querySelector('.pcf-back-btn');
  const topDex = modalEl.querySelector('.pcf-top-dex');
  const topName = modalEl.querySelector('.pcf-top-name');
  const topSub = modalEl.querySelector('.pcf-top-sub');
  const cardWrap = modalEl.querySelector('.pcf-card-wrap');
  const cardArticle = modalEl.querySelector('.pcf-card');
  const cardNameEl = modalEl.querySelector('.pcf-card-name');
  const cardHpEl = modalEl.querySelector('.pcf-card-hp');
  const cardArtLabel = modalEl.querySelector('.pcf-art-label');
  const cardCanvas = modalEl.querySelector('.pcf-viewport-canvas');
  const cardSkillName = modalEl.querySelector('.pcf-skill-name');
  const cardSkillDmg = modalEl.querySelector('.pcf-skill-dmg');
  const cardSkillDesc = modalEl.querySelector('.pcf-skill-desc');
  const cardWeakness = modalEl.querySelector('.pcf-weakness');
  const cardFootMeta = modalEl.querySelector('.pcf-foot-meta');

  const modelStage = modalEl.querySelector('.pcf-model-stage');
  const modelCanvas = modalEl.querySelector('.pcf-model-canvas');
  const animBar = modalEl.querySelector('.pcf-anims');
  const exprSelect = modalEl.querySelector('.pcf-expr-select');
  const modeToggleBtn = modalEl.querySelector('.pcf-mode-btn');
  const modeTitle = modalEl.querySelector('.pcf-mode-title');
  const modeSub = modalEl.querySelector('.pcf-mode-sub');
  const loadingBadge = modalEl.querySelector('.pcf-loading');
  const footerHint = modalEl.querySelector('.pcf-hint');

  // Lazy-init WebGLRenderers only on first open() so page boot allocates 0 extra WebGL contexts!
  let cardRenderer = null;
  let modelRenderer = null;
  let controls = null;

  const cardScene = new THREE.Scene();
  const cardCamera = new THREE.PerspectiveCamera(32, 1, 0.05, 30);

  const modelScene = new THREE.Scene();
  const modelCamera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);

  function ensureRenderers() {
    if (!cardRenderer) {
      cardRenderer = new THREE.WebGLRenderer({ canvas: cardCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      cardRenderer.outputColorSpace = THREE.SRGBColorSpace;
      cardRenderer.setClearColor(0x000000, 0);
    }
    if (!modelRenderer) {
      modelRenderer = new THREE.WebGLRenderer({ canvas: modelCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      modelRenderer.outputColorSpace = THREE.SRGBColorSpace;
      modelRenderer.setClearColor(0x000000, 0);
      controls = new OrbitControls(modelCamera, modelCanvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.enablePan = false;
      controls.minDistance = 1.65;
      controls.maxDistance = 6.2;
      controls.maxPolarAngle = Math.PI * 0.58;
    }
  }

  // Cel-shaded glowing magic pedestal for full 3D model mode
  const pedestal = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.04, 0.07, 48),
    new THREE.MeshBasicMaterial({ color: 0x263256, transparent: true, opacity: 0.72 })
  );
  disc.position.y = -0.04;
  pedestal.add(disc);
  const goldRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.98, 0.022, 12, 64),
    new THREE.MeshBasicMaterial({ color: 0xf4cd74 })
  );
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = -0.004;
  pedestal.add(goldRing);
  modelScene.add(pedestal);

  let mode = 'card'; // 'card' | 'model'
  let currentInst = null;
  let currentBackdrop = null;
  let midY = 0.72;
  let openToken = 0;
  let rafId = 0;
  let lastNow = performance.now();
  let elapsed = 0;

  // Pokemon-Capsule-Factory style Left-Drag tilt + Wheel zoom state
  let dragging = false;
  let dragStart = { x: 0, y: 0, rx: 0, ry: 0 };
  const tilt = { rx: 0, ry: 0, targetRx: 0, targetRy: 0, zoom: 1, targetZoom: 1 };

  cardArticle.addEventListener('pointerdown', e => {
    if (mode !== 'card' || e.button !== 0) return;
    dragging = true;
    cardArticle.setPointerCapture(e.pointerId);
    dragStart = { x: e.clientX, y: e.clientY, rx: tilt.targetRx, ry: tilt.targetRy };
  });
  cardArticle.addEventListener('pointermove', e => {
    if (!dragging || mode !== 'card') return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    tilt.targetRy = Math.max(-32, Math.min(32, dragStart.ry + dx * 0.22));
    tilt.targetRx = Math.max(-24, Math.min(24, dragStart.rx - dy * 0.18));
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    tilt.targetRx = 0;
    tilt.targetRy = 0;
  };
  cardArticle.addEventListener('pointerup', endDrag);
  cardArticle.addEventListener('pointercancel', endDrag);
  cardArticle.addEventListener('wheel', e => {
    if (mode !== 'card') return;
    e.preventDefault();
    tilt.targetZoom = Math.max(0.82, Math.min(1.42, tilt.targetZoom - e.deltaY * 0.0008));
  }, { passive: false });

  function syncSizes() {
    if (modalEl.hidden || !cardRenderer || !modelRenderer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cr = cardCanvas.parentElement.getBoundingClientRect();
    if (cr.width > 20 && cr.height > 20) {
      cardRenderer.setPixelRatio(dpr);
      cardRenderer.setSize(cr.width, cr.height, false);
      cardCamera.aspect = cr.width / cr.height;
      cardCamera.updateProjectionMatrix();
    }
    const mr = modelCanvas.parentElement.getBoundingClientRect();
    if (mr.width > 20 && mr.height > 20) {
      modelRenderer.setPixelRatio(dpr);
      modelRenderer.setSize(mr.width, mr.height, false);
      modelCamera.aspect = mr.width / mr.height;
      modelCamera.updateProjectionMatrix();
    }
  }
  window.addEventListener('resize', syncSizes);

  function setMode(nextMode) {
    mode = nextMode;
    const isCard = mode === 'card';
    cardWrap.hidden = !isCard;
    modelStage.hidden = isCard;

    if (currentInst) {
      currentInst.wrapper.removeFromParent();
      if (isCard) cardScene.add(currentInst.wrapper);
      else modelScene.add(currentInst.wrapper);
    }

    if (isCard) {
      modeTitle.textContent = '释放 3D 本体';
      modeSub.textContent = '将卡牌变为 360° 实体模型';
      footerHint.textContent = '左键拖拽旋转卡牌 · 滚轮缩放 · 视差产生深邃立体空间与虹光';
    } else {
      modeTitle.textContent = '封装回卡牌';
      modeSub.textContent = '重新封装为 3D 视差全息卡';
      footerHint.textContent = '拖拽 360° 旋转观赏 · 滚轮缩放 · 点击下方切换骨骼动作与表情';
      controls.target.set(0, midY, 0);
      modelCamera.position.set(0, midY + 0.32, 3.45);
      controls.update();
    }
    requestAnimationFrame(syncSizes);
  }

  modeToggleBtn.addEventListener('click', () => {
    setMode(mode === 'card' ? 'model' : 'card');
  });

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    elapsed += dt;

    if (!currentInst) return;

    if (mode === 'card') {
      // Smooth spring-damped tilt & zoom
      const k = 1 - Math.exp(-10 * dt);
      tilt.rx += (tilt.targetRx - tilt.rx) * k;
      tilt.ry += (tilt.targetRy - tilt.ry) * k;
      tilt.zoom += (tilt.targetZoom - tilt.zoom) * k;

      const gx = 50 + tilt.ry * 1.45;
      const gy = 38 - tilt.rx * 1.45;
      const bx = 50 + tilt.ry * 0.55;
      const by = 50 - tilt.rx * 0.55;
      cardArticle.style.setProperty('--rotate-x', `${tilt.rx.toFixed(2)}deg`);
      cardArticle.style.setProperty('--rotate-y', `${tilt.ry.toFixed(2)}deg`);
      cardArticle.style.setProperty('--card-zoom', tilt.zoom.toFixed(3));
      cardArticle.style.setProperty('--glare-x', `${gx.toFixed(1)}%`);
      cardArticle.style.setProperty('--glare-y', `${gy.toFixed(1)}%`);
      cardArticle.style.setProperty('--px', `${gx.toFixed(1)}%`);
      cardArticle.style.setProperty('--py', `${gy.toFixed(1)}%`);
      cardArticle.style.setProperty('--bx', `${bx.toFixed(1)}%`);
      cardArticle.style.setProperty('--by', `${by.toFixed(1)}%`);

      // Deep shadowbox camera parallax!
      const yaw = (tilt.ry * Math.PI / 180) * 0.95 + Math.sin(elapsed * 0.7) * 0.06;
      const pitch = (-tilt.rx * Math.PI / 180) * 0.7;
      const dist = 3.18;
      cardCamera.position.set(
        Math.sin(yaw) * dist,
        midY + 0.06 + Math.sin(pitch) * 1.15,
        Math.cos(yaw) * dist
      );
      cardCamera.lookAt(0, midY, 0);
      if (currentBackdrop) currentBackdrop.stars.rotation.y = elapsed * 0.04;

      currentInst.updateFrame(dt, elapsed, cardCamera);
      cardRenderer.render(cardScene, cardCamera);
    } else {
      goldRing.rotation.z += dt * 0.35;
      controls.update();
      currentInst.updateFrame(dt, elapsed, modelCamera);
      modelRenderer.render(modelScene, modelCamera);
    }
  }

  function close() {
    cancelAnimationFrame(rafId);
    modalEl.hidden = true;
    if (currentInst) {
      currentInst.wrapper.removeFromParent();
      currentInst.dispose();
      currentInst = null;
    }
    if (currentBackdrop) {
      cardScene.remove(currentBackdrop.group);
      currentBackdrop = null;
    }
    onClose?.();
  }

  backBtn.addEventListener('click', close);

  async function open(packMeta, { initialMode = 'card', backLabel = '← 返回' } = {}) {
    ensureRenderers();
    const myToken = ++openToken;
    modalEl.hidden = false;
    backBtn.textContent = backLabel;
    loadingBadge.hidden = false;

    // Populate pokemon-capsule-factory style card metadata + rolled holographic foil finish
    modalEl.style.setProperty('--type-primary', packMeta.color || '#2b4df0');
    modalEl.style.setProperty('--type-accent', packMeta.accent || '#6be2ff');
    cardArticle.dataset.foil = packMeta.foil || 'basic';
    const rarStarEl = modalEl.querySelector('.pcf-rarity-star');
    if (rarStarEl) rarStarEl.textContent = packMeta.foilLabel || '柔和反光';
    topDex.textContent = `#${packMeta.dexNo}`;
    topName.textContent = packMeta.spirit;
    topSub.textContent = `${packMeta.series} · ${packMeta.type}`;
    cardNameEl.textContent = packMeta.spirit;
    cardHpEl.textContent = packMeta.rarity === 'ultra' ? '280' : packMeta.rarity === 'holo' ? '210' : '150';
    cardArtLabel.textContent = `${packMeta.series} SPACE / ${packMeta.dexNo}`;
    cardSkillName.textContent = packMeta.skillName || (packMeta.type.includes('火') ? '炽焰星爆' : packMeta.type.includes('水') ? '深海潮汐' : packMeta.type.includes('草') ? '森之回响' : packMeta.type.includes('恶魔') ? '暗影脉冲' : '星辉冲击');
    cardSkillDmg.textContent = packMeta.rarity === 'ultra' ? '120' : '60';
    cardSkillDesc.textContent = packMeta.spiritDesc || packMeta.desc || `来自洛克王国「${packMeta.name}」的 3D 全息典藏精灵。`;
    cardWeakness.textContent = packMeta.type;
    cardFootMeta.textContent = `${packMeta.dexNo} / ROCO COLLECTION · HOLOGRAPHIC 3D`;

    tilt.rx = tilt.ry = tilt.targetRx = tilt.targetRy = 0;
    tilt.zoom = tilt.targetZoom = 1;

    if (currentInst) {
      currentInst.wrapper.removeFromParent();
      currentInst.dispose();
      currentInst = null;
    }
    if (currentBackdrop) {
      cardScene.remove(currentBackdrop.group);
      currentBackdrop = null;
    }

    currentBackdrop = buildCardSpaceBackdrop(packMeta.accent || '#6be2ff', packMeta.color || '#2b4df0');
    cardScene.add(currentBackdrop.group);

    setMode(initialMode);
    animBar.innerHTML = '';
    cancelAnimationFrame(rafId);
    lastNow = performance.now();
    rafId = requestAnimationFrame(tick);

    try {
      const inst = await loadUEPetInstance(packMeta, basePath, { withOutlines: true });
      if (myToken !== openToken || modalEl.hidden) {
        inst.dispose();
        return;
      }
      currentInst = inst;
      midY = Math.max(0.48, inst.height * 0.50);
      setMode(mode);
      loadingBadge.hidden = true;

      if (inst.actions.some(a => a.name === 'Show')) inst.playClip('Show', true);

      // Populate animation switcher buttons
      animBar.innerHTML = inst.actions.map((a, idx) => `
        <button class="pcf-anim-btn ${idx === 0 ? 'active' : ''}" data-clip="${a.name}" data-once="${a.once ? '1' : '0'}" type="button">${a.label}</button>
      `).join('');
      animBar.querySelectorAll('.pcf-anim-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          animBar.querySelectorAll('.pcf-anim-btn').forEach(b => b.classList.toggle('active', b === btn));
          inst.playClip(btn.dataset.clip, btn.dataset.once === '1');
        });
      });

      // Populate facial expression selector
      if (exprSelect) {
        exprSelect.innerHTML = inst.expressions.map((ex, i) => `<option value="${i}">${ex.label || ex.name}</option>`).join('');
        exprSelect.onchange = () => inst.setExpression(Number(exprSelect.value));
      }
    } catch (err) {
      console.error('[SpiritInspectStage]', err);
      loadingBadge.textContent = '3D 模型加载失败';
    }
  }

  return {
    open,
    close,
    isOpen: () => !modalEl.hidden,
  };
}

/**
 * Live Animated Mini 3D Spirit Card Preview for the Backpack '精灵' Detail Pane!
 * Also captures a crisp 3D snapshot dataURL per spirit so the left grid cards display real 3D renders instead of preset 2D art.
 */
export function createBackpack3DPreview(basePath = './assets/spirits_3d/') {
  let glCanvas = null;
  let renderer = null;
  function ensureRenderer() {
    if (renderer) return;
    glCanvas = document.createElement('canvas');
    glCanvas.width = 240;
    glCanvas.height = 256;
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(240, 256, false);
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(31, 240 / 256, 0.05, 30);

  const snapshotCache = new Map();
  let currentInst = null;
  let currentBackdrop = null;
  let targetCanvas = null;
  let targetCtx = null;
  let currentSpiritId = null;
  let midY = 0.72;
  let token = 0;
  let rafId = 0;
  let lastNow = performance.now();
  let elapsed = 0;
  let capturedSnap = false;
  let onSnapCb = null;

  function stop() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    targetCanvas = null;
    targetCtx = null;
    if (currentInst) {
      scene.remove(currentInst.wrapper);
      currentInst.dispose();
      currentInst = null;
    }
    if (currentBackdrop) {
      scene.remove(currentBackdrop.group);
      currentBackdrop = null;
    }
  }

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    elapsed += dt;
    if (!currentInst || !targetCtx || !targetCanvas?.isConnected) return;

    const yaw = Math.sin(elapsed * 0.85) * 0.28;
    const dist = 3.25;
    camera.position.set(Math.sin(yaw) * dist, midY + 0.08, Math.cos(yaw) * dist);
    camera.lookAt(0, midY, 0);
    if (currentBackdrop) currentBackdrop.stars.rotation.y = elapsed * 0.04;

    currentInst.updateFrame(dt, elapsed, camera);
    renderer.render(scene, camera);

    targetCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    targetCtx.drawImage(glCanvas, 0, 0, targetCanvas.width, targetCanvas.height);

    // Capture a crisp 3D snapshot once after 3 frames so the grid slot shows real 3D artwork!
    if (!capturedSnap && elapsed > 0.12 && currentSpiritId) {
      capturedSnap = true;
      try {
        const url = glCanvas.toDataURL('image/webp', 0.82);
        snapshotCache.set(currentSpiritId, url);
        onSnapCb?.(currentSpiritId, url);
      } catch {
        // Optional snapshot
      }
    }
  }

  async function mount(spiritMeta, canvasEl, onSnapshot) {
    ensureRenderer();
    const myTok = ++token;
    stop();
    if (!spiritMeta || !canvasEl) return;
    targetCanvas = canvasEl;
    targetCtx = canvasEl.getContext('2d');
    currentSpiritId = spiritMeta.id;
    onSnapCb = onSnapshot;
    capturedSnap = snapshotCache.has(spiritMeta.id);

    currentBackdrop = buildCardSpaceBackdrop(spiritMeta.accent || '#7cd4ff', spiritMeta.color || '#2358c8');
    scene.add(currentBackdrop.group);

    try {
      const inst = await loadUEPetInstance(spiritMeta, basePath, { withOutlines: false });
      if (myTok !== token || !canvasEl.isConnected) {
        inst.dispose();
        return;
      }
      currentInst = inst;
      midY = Math.max(0.46, inst.height * 0.52 + 0.04);
      scene.add(inst.wrapper);
      elapsed = 0;
      lastNow = performance.now();
      rafId = requestAnimationFrame(tick);
    } catch (err) {
      console.warn('[Backpack3DPreview]', spiritMeta.id, err);
    }
  }

  return {
    mount,
    stop,
    getSnapshot: id => snapshotCache.get(id) || null,
  };
}
