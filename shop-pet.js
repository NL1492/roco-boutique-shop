import * as THREE from './lib/three.module.js';
import { loadUEPetInstance } from './spirit-3d.js?v=15';

const ACTIVE_PET_KEY = 'roco_active_shop_pet_v1';
const FLOOR_Y = 0.008;

// Furniture prefixes that block pet movement on the floor (real Box3 collision!)
const OBSTACLE_PREFIXES = [
  'Table_', 'Stool_', 'VM_', 'Cab_', 'Counter_', 'HeroTotem_',
  'Credenza_', 'Plant_', 'Pot_', 'Potted_', 'Desk_', 'Shelf_', 'Chair_',
];

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function initShopPet({ scene, onPetToast, onMarkActive }) {
  const actorGroup = new THREE.Group();
  actorGroup.name = 'Shop_Interactive_Pet';
  actorGroup.visible = false;
  scene.add(actorGroup);

  // Soft cel contact shadow disc under the pet's feet
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 64;
  const sctx = shadowCanvas.getContext('2d');
  const sg = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  sg.addColorStop(0, 'rgba(38, 24, 14, 0.38)');
  sg.addColorStop(0.65, 'rgba(38, 24, 14, 0.16)');
  sg.addColorStop(1, 'rgba(38, 24, 14, 0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 64, 64);

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.54),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadowCanvas),
      transparent: true,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.008;
  shadowDisc.layers.set(1);
  actorGroup.add(shadowDisc);

  // Expanding warm golden interaction ripple ring on spawn / click
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xf6d478,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rippleRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 36), rippleMat);
  rippleRing.rotation.x = -Math.PI / 2;
  rippleRing.position.y = 0.014;
  rippleRing.layers.set(1);
  actorGroup.add(rippleRing);

  // Generous invisible click proxy so clicking any pet in the shop feels effortless
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.72, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = 0.36;
  hitProxy.layers.set(1);
  actorGroup.add(hitProxy);

  const modelMount = new THREE.Group();
  actorGroup.add(modelMount);

  // ---------------------------------------------------------
  // Real 3D Furniture Box3 Collision & 2D BFS Navigation Grid
  // ---------------------------------------------------------
  const GRID_N = 28;
  let navBounds = { minX: -1.75, maxX: 1.55, minZ: -1.45, maxZ: 1.55 };
  let obstacles = []; // Array of { minX, maxX, minZ, maxZ }
  let walkableGrid = null; // Uint8Array(GRID_N * GRID_N), 1 = walkable, 0 = blocked
  let walkableCells = [];  // Array of { gx, gz, x, z, clearance }
  let spawnCell = { x: 0.22, z: -0.58 };

  function cellToWorld(gx, gz) {
    const u = (gx + 0.5) / GRID_N;
    const v = (gz + 0.5) / GRID_N;
    return {
      x: navBounds.minX + u * (navBounds.maxX - navBounds.minX),
      z: navBounds.minZ + v * (navBounds.maxZ - navBounds.minZ),
    };
  }

  function worldToCell(x, z) {
    const gx = Math.max(0, Math.min(GRID_N - 1, Math.floor(((x - navBounds.minX) / (navBounds.maxX - navBounds.minX)) * GRID_N)));
    const gz = Math.max(0, Math.min(GRID_N - 1, Math.floor(((z - navBounds.minZ) / (navBounds.maxZ - navBounds.minZ)) * GRID_N)));
    return { gx, gz };
  }

  function buildNavMap(plazaRoot, petMargin = 0.24) {
    plazaRoot.updateMatrixWorld(true);
    const floorBox = new THREE.Box3();
    obstacles = [];

    plazaRoot.traverse(o => {
      if (!o.isMesh) return;
      const nm = o.name || '';
      if (nm === 'Shop_TileFloor') {
        floorBox.expandByObject(o);
        return;
      }
      // Check if this mesh is a floor-level obstacle (furniture, stools, table, vending machine, cabinet, plant, totem)
      const isObs = OBSTACLE_PREFIXES.some(p => nm.startsWith(p));
      if (!isObs) return;

      const b = new THREE.Box3().setFromObject(o);
      // Only block if the object actually touches floor-to-pet height (y < 1.05m and y_max > 0.02m)
      if (b.min.y < 0.95 && b.max.y > 0.03) {
        obstacles.push({
          minX: b.min.x,
          maxX: b.max.x,
          minZ: b.min.z,
          maxZ: b.max.z,
        });
      }
    });

    if (!floorBox.isEmpty()) {
      const wallPad = 0.30;
      navBounds = {
        minX: floorBox.min.x + wallPad,
        maxX: floorBox.max.x - wallPad,
        minZ: floorBox.min.z + wallPad,
        maxZ: floorBox.max.z - wallPad,
      };
    }

    // Build 28x28 walkable occupancy grid using exact inflated obstacle Box3 footprints!
    walkableGrid = new Uint8Array(GRID_N * GRID_N);
    walkableCells = [];
    for (let gz = 0; gz < GRID_N; gz++) {
      for (let gx = 0; gx < GRID_N; gx++) {
        const { x, z } = cellToWorld(gx, gz);
        let minDist = 99;
        let blocked = false;
        for (const ob of obstacles) {
          const dx = Math.max(ob.minX - x, 0, x - ob.maxX);
          const dz = Math.max(ob.minZ - z, 0, z - ob.maxZ);
          const dist = Math.hypot(dx, dz);
          if (dist < minDist) minDist = dist;
          if (dist < petMargin) {
            blocked = true;
            break;
          }
        }
        const idx = gz * GRID_N + gx;
        if (!blocked) {
          walkableGrid[idx] = 1;
          walkableCells.push({ gx, gz, x, z, clearance: minDist });
        }
      }
    }

    // Pick the best spacious, clearly visible open spawn cell (highest clearance near shop center!)
    if (walkableCells.length > 0) {
      let best = walkableCells[0];
      let bestScore = -1e9;
      for (const c of walkableCells) {
        const distToCenter = Math.hypot(c.x - 0.1, c.z + 0.5);
        const score = c.clearance * 2.2 - distToCenter * 0.45;
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
      spawnCell = { x: best.x, z: best.z };
    }
  }

  // BFS shortest pathfinding on the 28x28 walkable grid (never clips into ANY furniture!)
  function findGridPath(fromX, fromZ, toX, toZ) {
    if (!walkableGrid || !walkableCells.length) return [{ x: toX, z: toZ }];

    const start = worldToCell(fromX, fromZ);
    const goal = worldToCell(toX, toZ);
    const sIdx = start.gz * GRID_N + start.gx;
    const gIdx = goal.gz * GRID_N + goal.gx;
    if (!walkableGrid[gIdx]) return [];

    // If start cell got slightly inside margin, snap to nearest walkable cell
    let actualStartIdx = sIdx;
    if (!walkableGrid[actualStartIdx]) {
      let bestD = 1e9;
      for (const c of walkableCells) {
        const d = Math.hypot(c.x - fromX, c.z - fromZ);
        if (d < bestD) { bestD = d; actualStartIdx = c.gz * GRID_N + c.gx; }
      }
    }

    const parent = new Int32Array(GRID_N * GRID_N).fill(-1);
    const visited = new Uint8Array(GRID_N * GRID_N);
    const queue = [actualStartIdx];
    visited[actualStartIdx] = 1;

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let found = false;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      if (cur === gIdx) { found = true; break; }
      const cx = cur % GRID_N;
      const cz = (cur - cx) / GRID_N;
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= GRID_N || nz < 0 || nz >= GRID_N) continue;
        const nIdx = nz * GRID_N + nx;
        if (visited[nIdx] || !walkableGrid[nIdx]) continue;
        // Prevent diagonal corner cutting through obstacles
        if (dx !== 0 && dz !== 0) {
          if (!walkableGrid[cz * GRID_N + nx] || !walkableGrid[nz * GRID_N + cx]) continue;
        }
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue.push(nIdx);
      }
    }

    if (!found) return [];
    const rawPath = [];
    let cur = gIdx;
    while (cur !== -1 && cur !== actualStartIdx) {
      const cx = cur % GRID_N;
      const cz = (cur - cx) / GRID_N;
      rawPath.push(cellToWorld(cx, cz));
      cur = parent[cur];
    }
    rawPath.reverse();
    // Subsample slightly for smoother natural turning
    const smooth = [];
    for (let i = 0; i < rawPath.length; i += 2) smooth.push(rawPath[i]);
    if (rawPath.length && smooth[smooth.length - 1] !== rawPath[rawPath.length - 1]) {
      smooth.push(rawPath[rawPath.length - 1]);
    }
    return smooth;
  }

  let currentPetId = null;
  let currentSpirit = null;
  let petInstance = null;
  let loadToken = 0;

  let aiState = 'idle'; // 'idle' | 'walk' | 'react'
  let aiTimer = 2.5;
  let pathQueue = [];
  let facingYaw = 0;
  let rippleAge = 99;
  let walkAnimName = 'Walk';
  let idleAnimName = 'Idle';
  let moveSpeed = 0.52;

  function triggerRipple() { rippleAge = 0; }

  function saveActivePetId(id) {
    try {
      if (id) localStorage.setItem(ACTIVE_PET_KEY, id);
      else localStorage.removeItem(ACTIVE_PET_KEY);
    } catch {}
  }

  function getSavedPetId() {
    try { return localStorage.getItem(ACTIVE_PET_KEY) || null; } catch { return null; }
  }

  function pickClipName(actions, candidates) {
    for (const c of candidates) {
      if (actions.some(a => a.name === c)) return c;
    }
    return actions[0]?.name || null;
  }

  function dismissPet() {
    loadToken++;
    if (petInstance) {
      modelMount.remove(petInstance.wrapper);
      petInstance.dispose();
      petInstance = null;
    }
    currentPetId = null;
    currentSpirit = null;
    pathQueue = [];
    actorGroup.visible = false;
    saveActivePetId(null);
    onMarkActive?.();
  }

  async function spawnPet(spiritMeta, { silent = false } = {}) {
    if (!spiritMeta) return;
    const myTok = ++loadToken;
    currentPetId = spiritMeta.id;
    currentSpirit = spiritMeta;
    saveActivePetId(spiritMeta.id);

    if (petInstance) {
      modelMount.remove(petInstance.wrapper);
      petInstance.dispose();
      petInstance = null;
    }

    try {
      const inst = await loadUEPetInstance(spiritMeta, './assets/spirits_3d/', { withOutlines: true, linearOutput: true });
      if (myTok !== loadToken) {
        inst.dispose();
        return;
      }

      // Put opaque body meshes on layer 0 so PostProcessing's depth/normal outline pass
      // sees the pet and blocks background furniture/tile outlines from bleeding through it!
      // Only translucent/effect meshes and BackSide outline shells stay on layer 1.
      inst.wrapper.traverse(o => {
        if (o.isMesh || o.isSkinnedMesh) {
          const isTransparentOrShell = !!(o.material?.transparent || o.material?.side === THREE.BackSide);
          o.layers.set(isTransparentOrShell ? 1 : 0);
        }
      });

      // True-to-lore body scale using dump.json height_cm
      const cm = Math.max(40, Math.min(240, inst.rawHeightCm || 100));
      const desiredWorldH = 0.28 + ((cm - 40) / 200) * 0.56;
      const mountScale = desiredWorldH / Math.max(inst.height || 1.2, 0.35);
      modelMount.scale.setScalar(mountScale);
      const footScale = Math.max(0.65, Math.min(1.55, desiredWorldH / 0.52));
      shadowDisc.scale.setScalar(footScale);
      hitProxy.scale.set(footScale, Math.max(0.7, desiredWorldH / 0.65), footScale);

      petInstance = inst;
      modelMount.add(inst.wrapper);

      idleAnimName = pickClipName(inst.actions, ['Idle', 'Relax', 'Show']);
      walkAnimName = pickClipName(inst.actions, ['Walk', 'Run', 'Idle']);

      actorGroup.position.set(spawnCell.x, FLOOR_Y, spawnCell.z);
      facingYaw = 0;
      actorGroup.rotation.y = facingYaw;
      actorGroup.visible = true;
      pathQueue = [];

      const greet = pickClipName(inst.actions, ['Show', 'Happy', 'CallOut', idleAnimName]);
      if (greet && greet !== idleAnimName) inst.playClip(greet, true);
      else if (idleAnimName) inst.playClip(idleAnimName, false);

      aiState = 'idle';
      aiTimer = 3.0;
      triggerRipple();
      onMarkActive?.();

      if (!silent) {
        onPetToast?.(`「${spiritMeta.spirit}」已来到概念店内自由活动，点击它可随时互动`);
      }
    } catch (err) {
      console.warn('[ShopPet] failed to spawn', spiritMeta.id, err);
    }
  }

  function startRoam() {
    if (!walkableCells.length) return;
    // Try up to 10 random walkable floor destinations at least 0.55m away
    for (let attempt = 0; attempt < 10; attempt++) {
      const dst = walkableCells[Math.floor(Math.random() * walkableCells.length)];
      const dist = Math.hypot(dst.x - actorGroup.position.x, dst.z - actorGroup.position.z);
      if (dist < 0.55) continue;
      const path = findGridPath(actorGroup.position.x, actorGroup.position.z, dst.x, dst.z);
      if (path.length > 0) {
        pathQueue = path;
        aiState = 'walk';
        const useRun = dist > 1.45 && Math.random() < 0.32 && petInstance?.actions.some(a => a.name === 'Run');
        moveSpeed = useRun ? 0.78 : 0.48;
        if (petInstance && walkAnimName) {
          petInstance.playClip(useRun ? 'Run' : walkAnimName, false);
        }
        return;
      }
    }
    aiTimer = 2.0;
  }

  function interact(camera) {
    if (!petInstance || !actorGroup.visible) return;
    aiState = 'react';
    aiTimer = 2.6;
    pathQueue = [];
    triggerRipple();

    const dx = camera.position.x - actorGroup.position.x;
    const dz = camera.position.z - actorGroup.position.z;
    facingYaw = Math.atan2(dx, dz);

    const emotes = ['Happy', 'Show', 'Skill1Loop', 'Relax', 'Alert'].filter(n =>
      petInstance.actions.some(a => a.name === n)
    );
    const pick = emotes.length ? emotes[Math.floor(Math.random() * emotes.length)] : idleAnimName;
    if (pick) petInstance.playClip(pick, pick !== idleAnimName);

    const msgs = [
      `「${currentSpirit.spirit}」开心地向你挥了挥手`,
      `「${currentSpirit.spirit}」展示了拿手动作`,
      `「${currentSpirit.spirit}」看起来很喜欢这家概念店`,
    ];
    onPetToast?.(msgs[Math.floor(Math.random() * msgs.length)]);
    onMarkActive?.();
  }

  function hitTest(ndc, camera, raycaster) {
    if (!petInstance || !actorGroup.visible) return false;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(hitProxy, false);
    return hits.length > 0;
  }

  function update(dt, elapsed, camera) {
    if (!petInstance || !actorGroup.visible) return;

    if (rippleAge < 0.9) {
      rippleAge += dt;
      const u = Math.min(1, rippleAge / 0.9);
      rippleRing.scale.setScalar(0.65 + u * 1.45);
      rippleMat.opacity = (1 - u) * 0.72;
    } else {
      rippleMat.opacity = 0;
    }

    if (aiState === 'walk') {
      const nextPt = pathQueue[0];
      if (!nextPt) {
        aiState = 'idle';
        aiTimer = 3.0 + Math.random() * 3.5;
        if (idleAnimName) petInstance.playClip(idleAnimName, false);
      } else {
        const dx = nextPt.x - actorGroup.position.x;
        const dz = nextPt.z - actorGroup.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.06) {
          actorGroup.position.x = nextPt.x;
          actorGroup.position.z = nextPt.z;
          pathQueue.shift();
        } else {
          const step = Math.min(dist, moveSpeed * dt);
          actorGroup.position.x += (dx / dist) * step;
          actorGroup.position.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(dx, dz);
          facingYaw = lerpAngle(facingYaw, desiredYaw, Math.min(1, dt * 8.0));
        }
      }
    } else if (aiState === 'react') {
      aiTimer -= dt;
      if (aiTimer <= 0) {
        aiState = 'idle';
        aiTimer = 2.5 + Math.random() * 2.5;
        if (idleAnimName) petInstance.playClip(idleAnimName, false);
      }
    } else {
      aiTimer -= dt;
      if (aiTimer <= 0) startRoam();
    }

    actorGroup.rotation.y = lerpAngle(actorGroup.rotation.y, facingYaw, Math.min(1, dt * 8.0));
    actorGroup.updateMatrixWorld(true);
    petInstance.updateFrame(dt, elapsed, camera);
  }

  return {
    buildNavMap,
    spawnPet,
    dismissPet,
    interact,
    hitTest,
    update,
    getActivePetId: () => currentPetId,
    getSavedPetId,
    isActive: () => !!petInstance && actorGroup.visible,
  };
}
