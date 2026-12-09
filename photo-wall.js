import * as THREE from './lib/three.module.js';

const STORAGE_KEY = 'roco_stargate_album_v2';

// Exact world-space coordinates of the recessed STAR GATE olive-green alcove back wall
// (Blender Portal_StargateBack: x in [-1.08, -0.20], y=2.158 -> Three.js z=-2.158, z in [0.80, 2.10] -> Three.js y)
const WALL_Z = -2.136;
const WALL_CX = -0.64;
const WALL_MIN_X = -0.97;
const WALL_MAX_X = -0.31;
const WALL_MIN_Y = 0.94;
const WALL_MAX_Y = 1.66;

const TAPE_COLORS = [0xe47b5a, 0xebc164, 0x7cb582, 0x6ba6d8, 0xd888a8];

const DEFAULT_PHOTOS = [
  {
    id: 'demo_1',
    src: './assets/music/covers/cover_afternoon.webp',
    caption: '晴午概念店一角',
    aspect: 'square',
    pinned: true,
    x: -0.78,
    y: 1.42,
    rot: 0.09,
    scale: 1.0,
    tapeIdx: 0,
  },
  {
    id: 'demo_2',
    src: './assets/music/covers/cover_sunset.webp',
    caption: '放课夕阳与红砖道',
    aspect: 'square',
    pinned: true,
    x: -0.49,
    y: 1.36,
    rot: -0.08,
    scale: 0.96,
    tapeIdx: 1,
  },
  {
    id: 'demo_3',
    src: './assets/music/covers/cover_night.webp',
    caption: '午夜星门霓虹',
    aspect: 'square',
    pinned: false,
    x: -0.64,
    y: 1.09,
    rot: 0.04,
    scale: 0.92,
    tapeIdx: 2,
  },
  {
    id: 'demo_4',
    src: './assets/music/covers/cover_forest.webp',
    caption: '森林手账与晨露',
    aspect: 'square',
    pinned: false,
    x: -0.64,
    y: 1.24,
    rot: -0.05,
    scale: 0.95,
    tapeIdx: 3,
  },
];

/**
 * Real-time 三渲二 (Cel / Toon) Photo Fragment Shader:
 * - Edge-preserving 5-tap flat-fill smoothing
 * - Soft 5-band cel luminance quantization
 * - Warm anime shadow hue-shift (warm violet/espresso shadows, sunlit cream highlights)
 * - Crisp Sobel ink edge outlines
 * - Subtle 2D anime diagonal glossy photo-paper reflection
 */
function createCelPhotoMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uSelected: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec2 uTexel;
      uniform float uSelected;
      varying vec2 vUv;

      float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

      void main() {
        vec2 t = uTexel * 1.45;
        vec3 c  = texture2D(uMap, vUv).rgb;
        vec3 cL = texture2D(uMap, vUv + vec2(-t.x, 0.0)).rgb;
        vec3 cR = texture2D(uMap, vUv + vec2( t.x, 0.0)).rgb;
        vec3 cU = texture2D(uMap, vUv + vec2(0.0,  t.y)).rgb;
        vec3 cD = texture2D(uMap, vUv + vec2(0.0, -t.y)).rgb;

        // 1. Soft edge-preserving flat-fill smoothing (reduces photographic micro-noise)
        vec3 flatCol = (c * 2.0 + cL + cR + cU + cD) / 6.0;

        // 2. Smooth 5-band cel luminance quantization
        float lum = luma(flatCol);
        float bands = 5.0;
        float qLum = (floor(lum * bands) + smoothstep(0.32, 0.68, fract(lum * bands))) / bands;
        vec3 celCol = flatCol * ((qLum + 0.06) / max(lum + 0.06, 0.001));

        // 3. Boost anime saturation & apply warm boutique color grading (violet-brown shadows, warm cream highlights)
        float celL = luma(celCol);
        celCol = mix(vec3(celL), celCol, 1.18);
        vec3 shadowTint = vec3(0.94, 0.88, 0.98);
        vec3 lightTint  = vec3(1.04, 1.01, 0.95);
        celCol *= mix(shadowTint, lightTint, smoothstep(0.22, 0.78, celL));

        // 4. Sobel ink edge detection for crisp 2D hand-drawn line art
        float gX = luma(cR) - luma(cL);
        float gY = luma(cU) - luma(cD);
        float edge = smoothstep(0.11, 0.26, length(vec2(gX, gY)));
        vec3 inkCol = vec3(0.20, 0.14, 0.10);
        celCol = mix(celCol, inkCol, edge * 0.58);

        // 5. Crisp 2D anime diagonal glossy photo-paper reflection streak
        float diag = vUv.x * 0.78 + vUv.y * 0.62;
        float sheen1 = smoothstep(0.76, 0.78, diag) * (1.0 - smoothstep(0.84, 0.86, diag));
        float sheen2 = smoothstep(0.89, 0.90, diag) * (1.0 - smoothstep(0.92, 0.93, diag));
        celCol += vec3(1.0, 0.98, 0.92) * (sheen1 * 0.14 + sheen2 * 0.10);

        // Subtle warm selection lift
        celCol += vec3(0.08, 0.06, 0.02) * uSelected;

        gl_FragColor = vec4(clamp(celCol, 0.0, 1.0), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function compressUploadedImage(file, maxDim = 640) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析图片失败'));
      img.onload = () => {
        // Center-crop to square for crisp Polaroid framing
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) * 0.5;
        const sy = (img.height - side) * 0.5;
        const outSize = Math.min(maxDim, side);
        const c = document.createElement('canvas');
        c.width = outSize;
        c.height = outSize;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);
        let dataUrl = c.toDataURL('image/webp', 0.86);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = c.toDataURL('image/jpeg', 0.86);
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function initStargatePhotoWall({
  scene,
  camera,
  renderer,
  controls,
  raycaster,
  toonRamp,
  fileInputEl,
  toolbarEl,
  lightboxEl,
  onFocusStargate,
  onMarkActive,
}) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'Stargate_PhotoWall_Root';
  scene.add(rootGroup);

  const texLoader = new THREE.TextureLoader();
  const wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -WALL_Z);
  const paperGeo = new THREE.BoxGeometry(0.228, 0.274, 0.009);
  const photoGeo = new THREE.PlaneGeometry(0.194, 0.194);
  const tapeGeo = new THREE.BoxGeometry(0.082, 0.022, 0.005);
  const selBorderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.242, 0.288, 0.014));

  const paperMat = new THREE.MeshToonMaterial({
    color: 0xfbf6ea,
    gradientMap: toonRamp,
  });
  const selLineMat = new THREE.LineBasicMaterial({ color: 0xf6d06e });

  let photos = [];
  const entries = new Map(); // id -> { item, group, photoMat, selOutline }
  let selectedId = null;

  // Drag state
  let draggingEntry = null;
  let dragOffset = new THREE.Vector3();
  let dragMoved = false;
  let pointerDownXY = null;
  const _ndc = new THREE.Vector2();
  const _hitPt = new THREE.Vector3();

  // Toolbar, Album & Lightbox DOM refs
  const btnUpload = toolbarEl?.querySelector('#pw-upload');
  const btnOpenAlbum = toolbarEl?.querySelector('#pw-open-album');
  const btnRotL = toolbarEl?.querySelector('#pw-rot-l');
  const btnRotR = toolbarEl?.querySelector('#pw-rot-r');
  const btnScaleDown = toolbarEl?.querySelector('#pw-scale-down');
  const btnScaleUp = toolbarEl?.querySelector('#pw-scale-up');
  const btnViewHd = toolbarEl?.querySelector('#pw-view-hd');
  const btnDelete = toolbarEl?.querySelector('#pw-delete');
  const captionLabel = toolbarEl?.querySelector('#pw-caption');

  const albumModal = document.getElementById('photo-album-modal');
  const albumGridEl = document.getElementById('pa-grid');
  const albumCountEl = document.getElementById('pa-count');
  const albumUploadBtn = document.getElementById('pa-upload-btn');
  const albumGoWallBtn = document.getElementById('pa-go-wall-btn');
  const albumCloseBtn = document.getElementById('pa-close-btn');
  const albumPrevImg = document.getElementById('pa-preview-img');
  const albumPrevFrame = document.getElementById('pa-preview-frame');
  const albumPrevCaption = document.getElementById('pa-preview-caption');
  const albumPrevMeta = document.getElementById('pa-preview-meta');
  const albumPinBtn = document.getElementById('pa-pin-btn');
  const albumDelBtn = document.getElementById('pa-del-btn');
  let albumSelectedId = null;

  const lbImg = lightboxEl?.querySelector('#pw-lb-img');
  const lbCaptionInput = lightboxEl?.querySelector('#pw-lb-caption');
  const lbCloseBtn = lightboxEl?.querySelector('#pw-lb-close');

  function loadSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (Array.isArray(raw) && raw.length > 0) return raw;
    } catch {
      // ignore
    }
    return DEFAULT_PHOTOS.map(p => ({ ...p }));
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(photos));
    } catch {
      // Storage quota full: keep in memory cleanly
    }
  }

  function clampToArch(x, y) {
    let cx = Math.max(WALL_MIN_X, Math.min(WALL_MAX_X, x));
    let cy = Math.max(WALL_MIN_Y, Math.min(WALL_MAX_Y, y));
    // Softly keep inside curved upper arch if near top
    const archStart = 1.54;
    if (cy > archStart) {
      const dy = cy - archStart;
      const maxHalf = Math.max(0.14, 0.34 - dy * 0.45);
      cx = Math.max(WALL_CX - maxHalf, Math.min(WALL_CX + maxHalf, cx));
    }
    return { x: cx, y: cy };
  }

  function buildPolaroidMesh(item, orderIdx) {
    const group = new THREE.Group();
    group.userData.photoId = item.id;

    // 1. Thick 3D Polaroid cream card (Layer 0 -> gets crisp screen-space cel ink outlines!)
    const cardMesh = new THREE.Mesh(paperGeo, paperMat);
    cardMesh.castShadow = true;
    cardMesh.receiveShadow = true;
    cardMesh.userData.photoId = item.id;
    group.add(cardMesh);

    // 2. Real-time 三渲二 Cel-Shaded Photo surface
    const tex = texLoader.load(item.src, t => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      if (t.image) {
        photoMat.uniforms.uTexel.value.set(1 / t.image.width, 1 / t.image.height);
      }
      onMarkActive?.();
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    const photoMat = createCelPhotoMaterial(tex);
    const photoMesh = new THREE.Mesh(photoGeo, photoMat);
    photoMesh.position.set(0, 0.022, 0.0052);
    photoMesh.layers.set(1); // Keep photo surface free of noisy depth lines; frame handles outer ink!
    photoMesh.userData.photoId = item.id;
    group.add(photoMesh);

    // 3. Cute tilted pastel Washi Tape strip at top of Polaroid
    const tapeMat = new THREE.MeshToonMaterial({
      color: TAPE_COLORS[(item.tapeIdx || 0) % TAPE_COLORS.length],
      gradientMap: toonRamp,
    });
    const tapeMesh = new THREE.Mesh(tapeGeo, tapeMat);
    tapeMesh.position.set(0, 0.138, 0.006);
    tapeMesh.rotation.z = (item.tapeIdx % 2 === 0 ? -0.08 : 0.09);
    tapeMesh.userData.photoId = item.id;
    group.add(tapeMesh);

    // 4. Selection golden outline (excluded from raycast by giving it photoId or raycast=noop!)
    const selOutline = new THREE.LineSegments(selBorderGeo, selLineMat);
    selOutline.layers.set(1);
    selOutline.visible = false;
    selOutline.raycast = () => {};
    group.add(selOutline);

    // Support custom aspect ratios (square 1:1, portrait 3:4, landscape 4:3)
    const ar = item.aspect || 'square';
    if (ar === 'portrait') {
      cardMesh.scale.set(0.88, 1.12, 1);
      photoMesh.scale.set(0.88, 1.14, 1);
      photoMesh.position.y = 0.024;
      tapeMesh.position.y = 0.154;
      selOutline.scale.set(0.88, 1.12, 1);
    } else if (ar === 'landscape') {
      cardMesh.scale.set(1.18, 0.88, 1);
      photoMesh.scale.set(1.20, 0.86, 1);
      photoMesh.position.y = 0.018;
      tapeMesh.position.y = 0.122;
      selOutline.scale.set(1.18, 0.88, 1);
    }

    group.position.set(item.x, item.y, WALL_Z + orderIdx * 0.003);
    group.rotation.z = item.rot || 0;
    group.scale.setScalar(item.scale || 1.0);

    rootGroup.add(group);
    entries.set(item.id, { item, group, photoMat, selOutline, orderIdx });
  }

  function rebuildAll() {
    for (const e of entries.values()) {
      rootGroup.remove(e.group);
      e.photoMat.uniforms.uMap.value?.dispose?.();
      e.photoMat.dispose();
    }
    entries.clear();
    // Only photos explicitly pinned in the Photo Album appear on the STAR GATE 3D wall!
    let wallIdx = 0;
    for (const p of photos) {
      if (p.pinned) {
        buildPolaroidMesh(p, wallIdx++);
      }
    }
    if (selectedId && !entries.has(selectedId)) selectedId = null;
    syncSelectionUI();
    renderer.shadowMap.needsUpdate = true;
    onMarkActive?.();
  }

  function renderAlbum() {
    if (!albumModal || !albumGridEl) return;
    const pinnedCount = photos.filter(p => p.pinned).length;
    if (albumCountEl) albumCountEl.textContent = `已上墙 ${pinnedCount} / 共 ${photos.length} 张`;

    if (!photos.length) {
      albumSelectedId = null;
      albumGridEl.innerHTML = `<div class="pa-empty">画册还是空的，点击上方「导入照片」添加你的第一张拍立得。</div>`;
    } else {
      if (!albumSelectedId || !photos.some(p => p.id === albumSelectedId)) {
        albumSelectedId = photos[0].id;
      }
      albumGridEl.innerHTML = photos.map(p => `
        <button class="pa-thumb ${p.id === albumSelectedId ? 'selected' : ''} ${p.pinned ? 'is-pinned' : ''}" data-id="${p.id}" type="button">
          <span class="pa-thumb-img-wrap">
            <img src="${p.src}" alt="${p.caption || '照片'}" />
            ${p.pinned ? '<span class="pa-pin-tag">已上墙</span>' : ''}
          </span>
          <span class="pa-thumb-cap">${p.caption || '未命名'}</span>
        </button>
      `).join('');
      albumGridEl.querySelectorAll('.pa-thumb').forEach(btn => {
        btn.addEventListener('click', () => {
          albumSelectedId = btn.dataset.id;
          renderAlbum();
        });
      });
    }

    const cur = photos.find(p => p.id === albumSelectedId) || null;
    if (!cur) {
      if (albumPrevFrame) albumPrevFrame.hidden = true;
      if (albumPinBtn) albumPinBtn.disabled = true;
      if (albumDelBtn) albumDelBtn.disabled = true;
      return;
    }
    if (albumPrevFrame) {
      albumPrevFrame.hidden = false;
      albumPrevFrame.dataset.aspect = cur.aspect || 'square';
    }
    if (albumPrevImg) albumPrevImg.src = cur.src;
    if (albumPrevCaption) albumPrevCaption.value = cur.caption || '';
    const aspectLabel = cur.aspect === 'portrait' ? '3:4 竖版' : cur.aspect === 'landscape' ? '4:3 横版' : '1:1 方形';
    if (albumPrevMeta) albumPrevMeta.textContent = `${aspectLabel} · ${cur.pinned ? '当前已贴在 STAR GATE 展示墙' : '仅保存在画册中'}`;
    if (albumPinBtn) {
      albumPinBtn.disabled = false;
      albumPinBtn.textContent = cur.pinned ? '从墙上取下' : '贴到 STAR GATE 墙上';
      albumPinBtn.classList.toggle('is-pinned', !!cur.pinned);
    }
    if (albumDelBtn) albumDelBtn.disabled = false;
  }

  function openAlbum(focusPhotoId = null) {
    if (!albumModal) return;
    if (focusPhotoId) albumSelectedId = focusPhotoId;
    renderAlbum();
    albumModal.hidden = false;
    document.body.classList.add('modal-open');
  }

  function closeAlbum() {
    if (!albumModal) return;
    albumModal.hidden = true;
    if (!cropModal || cropModal.hidden) {
      document.body.classList.remove('modal-open');
    }
  }

  function syncSelectionUI() {
    for (const [id, e] of entries.entries()) {
      const sel = id === selectedId;
      e.selOutline.visible = sel;
      e.photoMat.uniforms.uSelected.value = sel ? 1.0 : 0.0;
    }
    if (!toolbarEl) return;
    const active = selectedId ? entries.get(selectedId) : null;
    if (active) {
      toolbarEl.hidden = false;
      if (captionLabel) captionLabel.textContent = active.item.caption || '点击拖拽自由排版';
    } else {
      toolbarEl.hidden = true;
    }
    onMarkActive?.();
  }

  function selectPhoto(id) {
    selectedId = id;
    syncSelectionUI();
  }

  function setPointerNdc(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hitTestPhoto(clientX, clientY) {
    setPointerNdc(clientX, clientY);
    raycaster.setFromCamera(_ndc, camera);
    const hits = raycaster.intersectObjects(rootGroup.children, true);
    for (const h of hits) {
      let cur = h.object;
      while (cur) {
        if (cur.userData?.photoId && entries.has(cur.userData.photoId)) {
          return entries.get(cur.userData.photoId);
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  function openLightbox(entry) {
    if (!lightboxEl || !entry) return;
    if (lbImg) lbImg.src = entry.item.src;
    if (lbCaptionInput) lbCaptionInput.value = entry.item.caption || '';
    lightboxEl.hidden = false;
    document.body.classList.add('modal-open');
  }

  function closeLightbox() {
    if (!lightboxEl) return;
    lightboxEl.hidden = true;
    document.body.classList.remove('modal-open');
  }

  // Pointer drag-and-arrange directly on the 3D STAR GATE wall!
  let activePointerId = null;
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0 || document.body.classList.contains('modal-open')) return;
    const hit = hitTestPhoto(e.clientX, e.clientY);
    if (!hit) return;

    // Prevent OrbitControls from stealing the drag!
    e.stopImmediatePropagation();
    e.preventDefault();
    activePointerId = e.pointerId;
    try { renderer.domElement.setPointerCapture(e.pointerId); } catch {}

    draggingEntry = hit;
    dragMoved = false;
    pointerDownXY = { x: e.clientX, y: e.clientY };
    selectPhoto(hit.item.id);
    controls.enabled = false;
    renderer.domElement.style.cursor = 'grabbing';

    setPointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(_ndc, camera);
    if (raycaster.ray.intersectPlane(wallPlane, _hitPt)) {
      dragOffset.set(hit.group.position.x - _hitPt.x, hit.group.position.y - _hitPt.y, 0);
    }
    hit.group.position.z = WALL_Z + 0.032; // Lift slightly forward while dragging!
    onMarkActive?.();
  }, true);

  window.addEventListener('pointermove', e => {
    if (!draggingEntry) return;
    const d = Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y);
    if (d > 3) dragMoved = true;

    setPointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(_ndc, camera);
    if (raycaster.ray.intersectPlane(wallPlane, _hitPt)) {
      const clamped = clampToArch(_hitPt.x + dragOffset.x, _hitPt.y + dragOffset.y);
      draggingEntry.group.position.x = clamped.x;
      draggingEntry.group.position.y = clamped.y;
      draggingEntry.item.x = Number(clamped.x.toFixed(4));
      draggingEntry.item.y = Number(clamped.y.toFixed(4));
      onMarkActive?.();
    }
  });

  const finishDrag = () => {
    if (!draggingEntry) return;
    if (activePointerId != null) {
      try { renderer.domElement.releasePointerCapture(activePointerId); } catch {}
      activePointerId = null;
    }
    // Bring dragged photo to front layer cleanly
    const idx = photos.findIndex(p => p.id === draggingEntry.item.id);
    if (idx >= 0) {
      const [moved] = photos.splice(idx, 1);
      photos.push(moved);
      photos.forEach((p, i) => {
        const ent = entries.get(p.id);
        if (ent) {
          ent.orderIdx = i;
          ent.group.position.z = WALL_Z + i * 0.003;
        }
      });
    }
    saveState();
    renderer.shadowMap.needsUpdate = true;
    draggingEntry = null;
    controls.enabled = true;
    renderer.domElement.style.cursor = '';
    onMarkActive?.();
  };
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  renderer.domElement.addEventListener('dblclick', e => {
    if (document.body.classList.contains('modal-open')) return;
    const hit = hitTestPhoto(e.clientX, e.clientY);
    if (hit) {
      selectPhoto(hit.item.id);
      openLightbox(hit);
    }
  });

  // Interactive Polaroid Crop Studio Modal (drag to choose focal area + zoom + aspect ratio!)
  const cropModal = document.getElementById('pw-crop-modal');
  const cropCanvas = document.getElementById('pw-crop-canvas');
  const cropCtx = cropCanvas?.getContext('2d') || null;
  const cropZoomInput = document.getElementById('pw-crop-zoom');
  const cropCaptionInput = document.getElementById('pw-crop-caption');
  const cropConfirmBtn = document.getElementById('pw-crop-confirm');
  const cropCancelBtn = document.getElementById('pw-crop-cancel');
  const cropAspectBtns = cropModal ? [...cropModal.querySelectorAll('.pw-aspect-btn')] : [];

  const cropState = {
    img: null,
    aspect: 'square', // 'square' | 'portrait' | 'landscape'
    zoom: 1.0,
    panX: 0,
    panY: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    queue: [],
  };

  function getCropDims() {
    if (cropState.aspect === 'portrait') return { w: 256, h: 320, outW: 512, outH: 640 };
    if (cropState.aspect === 'landscape') return { w: 320, h: 240, outW: 640, outH: 480 };
    return { w: 288, h: 288, outW: 640, outH: 640 };
  }

  function renderCropPreview() {
    if (!cropCtx || !cropCanvas || !cropState.img) return;
    const { w, h } = getCropDims();
    if (cropCanvas.width !== w || cropCanvas.height !== h) {
      cropCanvas.width = w;
      cropCanvas.height = h;
    }
    const img = cropState.img;
    const coverScale = Math.max(w / img.width, h / img.height);
    const drawW = img.width * coverScale * cropState.zoom;
    const drawH = img.height * coverScale * cropState.zoom;
    const maxPanX = Math.max(0, (drawW - w) * 0.5);
    const maxPanY = Math.max(0, (drawH - h) * 0.5);
    cropState.panX = Math.max(-maxPanX, Math.min(maxPanX, cropState.panX));
    cropState.panY = Math.max(-maxPanY, Math.min(maxPanY, cropState.panY));

    cropCtx.clearRect(0, 0, w, h);
    cropCtx.drawImage(
      img,
      (w - drawW) * 0.5 + cropState.panX,
      (h - drawH) * 0.5 + cropState.panY,
      drawW,
      drawH
    );
  }

  function openCropForNextFile() {
    if (!cropState.queue.length || !cropModal) return;
    const file = cropState.queue.shift();
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        cropState.img = img;
        cropState.zoom = 1.0;
        cropState.panX = 0;
        cropState.panY = 0;
        cropState.aspect = 'square';
        cropAspectBtns.forEach(b => b.classList.toggle('active', b.dataset.aspect === 'square'));
        if (cropZoomInput) cropZoomInput.value = '1';
        if (cropCaptionInput) cropCaptionInput.value = file.name.replace(/\.[^.]+$/, '').slice(0, 18) || '我的拍立得';
        cropModal.hidden = false;
        document.body.classList.add('modal-open');
        renderCropPreview();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function closeCropModal() {
    if (!cropModal) return;
    cropModal.hidden = true;
    cropState.img = null;
    cropState.queue = [];
    if (!albumModal || albumModal.hidden) {
      document.body.classList.remove('modal-open');
    }
  }

  cropCanvas?.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    cropState.dragging = true;
    cropState.startX = e.clientX;
    cropState.startY = e.clientY;
    cropState.startPanX = cropState.panX;
    cropState.startPanY = cropState.panY;
    try { cropCanvas.setPointerCapture(e.pointerId); } catch {}
  });
  cropCanvas?.addEventListener('pointermove', e => {
    if (!cropState.dragging) return;
    cropState.panX = cropState.startPanX + (e.clientX - cropState.startX);
    cropState.panY = cropState.startPanY + (e.clientY - cropState.startY);
    renderCropPreview();
  });
  const endCropDrag = () => { cropState.dragging = false; };
  cropCanvas?.addEventListener('pointerup', endCropDrag);
  cropCanvas?.addEventListener('pointercancel', endCropDrag);
  cropCanvas?.addEventListener('wheel', e => {
    e.preventDefault();
    cropState.zoom = Math.max(1, Math.min(3, cropState.zoom - e.deltaY * 0.0015));
    if (cropZoomInput) cropZoomInput.value = cropState.zoom.toFixed(2);
    renderCropPreview();
  }, { passive: false });

  cropZoomInput?.addEventListener('input', () => {
    cropState.zoom = Number(cropZoomInput.value) || 1;
    renderCropPreview();
  });
  cropAspectBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      cropState.aspect = btn.dataset.aspect || 'square';
      cropAspectBtns.forEach(b => b.classList.toggle('active', b === btn));
      renderCropPreview();
    });
  });

  cropCancelBtn?.addEventListener('click', closeCropModal);
  cropConfirmBtn?.addEventListener('click', () => {
    if (!cropState.img) return;
    const { w, h, outW, outH } = getCropDims();
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const octx = out.getContext('2d');
    const img = cropState.img;
    const coverScale = Math.max(outW / img.width, outH / img.height);
    const drawW = img.width * coverScale * cropState.zoom;
    const drawH = img.height * coverScale * cropState.zoom;
    const scaleRatioX = outW / w;
    const scaleRatioY = outH / h;
    octx.drawImage(
      img,
      (outW - drawW) * 0.5 + cropState.panX * scaleRatioX,
      (outH - drawH) * 0.5 + cropState.panY * scaleRatioY,
      drawW,
      drawH
    );
    let dataUrl = out.toDataURL('image/webp', 0.88);
    if (!dataUrl.startsWith('data:image/webp')) dataUrl = out.toDataURL('image/jpeg', 0.88);

    const pos = clampToArch(WALL_CX + (Math.random() - 0.5) * 0.22, 1.32 + (Math.random() - 0.5) * 0.14);
    const newItem = {
      id: `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      src: dataUrl,
      caption: (cropCaptionInput?.value || '').trim().slice(0, 24) || '我的拍立得',
      aspect: cropState.aspect,
      pinned: false, // Added to album first; user chooses inside album whether to pin onto STAR GATE wall!
      x: Number(pos.x.toFixed(4)),
      y: Number(pos.y.toFixed(4)),
      rot: Number(((Math.random() - 0.5) * 0.18).toFixed(3)),
      scale: 1.0,
      tapeIdx: photos.length % TAPE_COLORS.length,
    };
    photos.unshift(newItem);
    albumSelectedId = newItem.id;
    saveState();

    if (cropState.queue.length > 0) {
      openCropForNextFile();
    } else {
      closeCropModal();
      openAlbum(newItem.id);
    }
  });

  // Upload local images via 3D Retro Camera or toolbar button
  function promptUpload() {
    if (!fileInputEl) return;
    fileInputEl.value = '';
    fileInputEl.click();
  }

  fileInputEl?.addEventListener('change', () => {
    const files = [...(fileInputEl.files || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    cropState.queue = files;
    openCropForNextFile();
  });

  // Toolbar & Album button bindings
  btnUpload?.addEventListener('click', promptUpload);
  btnOpenAlbum?.addEventListener('click', () => openAlbum(selectedId));
  albumUploadBtn?.addEventListener('click', promptUpload);
  albumCloseBtn?.addEventListener('click', closeAlbum);
  albumModal?.addEventListener('click', e => {
    if (e.target === albumModal) closeAlbum();
  });
  albumGoWallBtn?.addEventListener('click', () => {
    closeAlbum();
    onFocusStargate?.();
  });
  albumPinBtn?.addEventListener('click', () => {
    const cur = photos.find(p => p.id === albumSelectedId);
    if (!cur) return;
    cur.pinned = !cur.pinned;
    saveState();
    rebuildAll();
    renderAlbum();
  });
  albumDelBtn?.addEventListener('click', () => {
    if (!albumSelectedId) return;
    photos = photos.filter(p => p.id !== albumSelectedId);
    if (selectedId === albumSelectedId) selectedId = null;
    albumSelectedId = photos[0]?.id || null;
    saveState();
    rebuildAll();
    renderAlbum();
  });
  albumPrevCaption?.addEventListener('input', () => {
    const cur = photos.find(p => p.id === albumSelectedId);
    if (!cur) return;
    cur.caption = albumPrevCaption.value.trim().slice(0, 24);
    saveState();
    const capEl = albumGridEl?.querySelector(`.pa-thumb[data-id="${CSS.escape(cur.id)}"] .pa-thumb-cap`);
    if (capEl) capEl.textContent = cur.caption || '未命名';
  });
  btnRotL?.addEventListener('click', () => {
    const e = entries.get(selectedId);
    if (!e) return;
    e.item.rot = Number(((e.item.rot || 0) + 0.11).toFixed(3));
    e.group.rotation.z = e.item.rot;
    saveState();
    onMarkActive?.();
  });
  btnRotR?.addEventListener('click', () => {
    const e = entries.get(selectedId);
    if (!e) return;
    e.item.rot = Number(((e.item.rot || 0) - 0.11).toFixed(3));
    e.group.rotation.z = e.item.rot;
    saveState();
    onMarkActive?.();
  });
  btnScaleDown?.addEventListener('click', () => {
    const e = entries.get(selectedId);
    if (!e) return;
    e.item.scale = Number(Math.max(0.62, (e.item.scale || 1) - 0.12).toFixed(2));
    e.group.scale.setScalar(e.item.scale);
    saveState();
    onMarkActive?.();
  });
  btnScaleUp?.addEventListener('click', () => {
    const e = entries.get(selectedId);
    if (!e) return;
    e.item.scale = Number(Math.min(1.55, (e.item.scale || 1) + 0.12).toFixed(2));
    e.group.scale.setScalar(e.item.scale);
    saveState();
    onMarkActive?.();
  });
  btnViewHd?.addEventListener('click', () => {
    const e = entries.get(selectedId);
    if (e) openLightbox(e);
  });
  btnDelete?.addEventListener('click', () => {
    if (!selectedId) return;
    const item = photos.find(p => p.id === selectedId);
    if (item) item.pinned = false; // Unpin from wall while keeping safely in the Photo Album!
    selectedId = null;
    saveState();
    rebuildAll();
  });

  lbCloseBtn?.addEventListener('click', closeLightbox);
  lightboxEl?.addEventListener('click', e => {
    if (e.target === lightboxEl) closeLightbox();
  });
  lbCaptionInput?.addEventListener('input', () => {
    const e = entries.get(selectedId);
    if (!e) return;
    e.item.caption = lbCaptionInput.value.trim().slice(0, 24);
    if (captionLabel) captionLabel.textContent = e.item.caption || '点击拖拽自由排版';
    saveState();
  });

  // Boot initial photos
  photos = loadSaved();
  rebuildAll();

  return {
    promptUpload,
    openAlbum,
    closeAlbum,
    deselect() { selectPhoto(null); },
    isDragging: () => !!draggingEntry || dragMoved,
    consumeDragFlag() {
      const was = dragMoved;
      dragMoved = false;
      return was;
    },
    isLightboxOpen: () =>
      !!(lightboxEl && !lightboxEl.hidden) ||
      !!(cropModal && !cropModal.hidden) ||
      !!(albumModal && !albumModal.hidden),
    closeLightbox() {
      if (cropModal && !cropModal.hidden) { closeCropModal(); return; }
      if (lightboxEl && !lightboxEl.hidden) { closeLightbox(); return; }
      if (albumModal && !albumModal.hidden) { closeAlbum(); return; }
    },
    hitTestPhoto,
  };
}
