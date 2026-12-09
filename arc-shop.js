import { PACK_CATALOG, getPackById } from './pack-catalog.js?v=3';
import { initCloudBreath } from './cloud-breath.js?v=7';

// Lighter Sky-Blue CRT Curved-Arc 3D Foil Pack Selector
// Combines arcmarumo.com's exact curved CRT layout, barrel-distorted scanlines,
// spring cursor tooltip & channel-hover glitch effects with holo-reverse-main's
// authentic 3D serrated metallic foil booster packs & live 3D tilt/glint physics.
export function initArcShop({
  modalEl,
  getCoins,
  spendCoins,
  refillCoins,
  isOwned,
  onClose,
  onCheckoutQueue,
  onStoreToBackpack,
}) {
  const screenEl = modalEl.querySelector('#arc-screen');
  const cloudCanvas = modalEl.querySelector('#arc-cloud-canvas');
  const crtCanvas = modalEl.querySelector('#arc-crt-canvas');
  const cloudBreath = initCloudBreath(cloudCanvas);
  const stageEl = modalEl.querySelector('#arc-stage');
  const trackEl = modalEl.querySelector('#arc-track');
  const cursorTip = modalEl.querySelector('#arc-cursor-tip');
  const cursorTipText = modalEl.querySelector('#arc-cursor-tip-text');
  const captionBox = modalEl.querySelector('#arc-caption');
  const capKicker = modalEl.querySelector('#arc-cap-kicker');
  const capTitle = modalEl.querySelector('#arc-cap-title');
  const capSub = modalEl.querySelector('#arc-cap-sub');

  const timerEl = modalEl.querySelector('#arc-timer');
  const clockEl = modalEl.querySelector('#arc-clock');
  const coinsEl = modalEl.querySelector('#arc-coins');
  const cartBtn = modalEl.querySelector('#arc-cart-btn');
  const cartCountEl = modalEl.querySelector('#arc-cart-count');
  const filterBtn = modalEl.querySelector('#arc-filter-btn');
  const filterLabelEl = modalEl.querySelector('#arc-filter-label');
  const checkoutFooterBtn = modalEl.querySelector('#arc-checkout-footer');
  const footerCartCount = modalEl.querySelector('#arc-footer-cart-count');
  const toastEl = modalEl.querySelector('#arc-toast');

  // Cart drawer elements
  const cartDrawer = modalEl.querySelector('#arc-cart-drawer');
  const cartListEl = modalEl.querySelector('#arc-cart-list');
  const cartTotalEl = modalEl.querySelector('#arc-cart-total');
  const cartCountDrawerEl = modalEl.querySelector('#arc-cart-drawer-count');
  const cartWalletEl = modalEl.querySelector('#arc-cart-wallet');
  const cartWarnEl = modalEl.querySelector('#arc-cart-warn');
  const cartPayBtn = modalEl.querySelector('#arc-cart-pay');
  const cartStoreBtn = modalEl.querySelector('#arc-cart-store');
  const cartClearBtn = modalEl.querySelector('#arc-cart-clear');
  const cartRefillBtn = modalEl.querySelector('#arc-cart-refill');
  const cartCloseBtn = modalEl.querySelector('#arc-cart-close');

  const CATEGORIES = [
    { key: 'all', label: 'ALL [16]' },
    { key: 'starters', label: '御三家 [4]' },
    { key: 'dimo', label: '迪莫限定 [2]' },
    { key: 'evolved', label: '进化稀有 [6]' },
    { key: 'limited', label: '炫彩节日 [4]' },
  ];

  let catIndex = 0;
  let items = [...PACK_CATALOG];
  let cards = [];

  let pos = 0;
  let targetPos = 0;
  let activeIdx = 0;
  let isOpen = false;
  let rafId = 0;
  let openedTimestamp = performance.now();
  let lastFrameNow = performance.now();
  let toastTimer = 0;

  const cart = new Map();

  // Drag & wheel inertia state
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartPos = 0;
  let lastDragX = 0;
  let lastDragT = 0;
  let dragVel = 0;
  let wheelSnapTimer = 0;

  // Hover & spring-damped cursor tooltip (exact arcmarumo.com springTo feel!)
  let hoverPackIdx = -1;
  let pointerInStage = false;
  let pointerX = 0;
  let pointerY = 0;
  const tipSpring = { x: 0, y: 0, vx: 0, vy: 0, initialized: false };
  let lastTipText = '';

  // Replicate arcmarumo.com's exact barrel-distorted curved CRT scanline canvas
  function drawCurvedScanlines() {
    if (!crtCanvas) return;
    const ctx = crtCanvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = crtCanvas.clientWidth;
    const h = crtCanvas.clientHeight;
    if (!w || !h) return;
    crtCanvas.width = Math.round(w * dpr);
    crtCanvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const K = 0.045; // Subtle curved CRT barrel warp
    ctx.fillStyle = 'rgba(10, 42, 108, 0.14)';
    const extra = 3 * Math.ceil((h * K) / 3);
    for (let y = -extra; y < h + extra; y += 3) {
      ctx.beginPath();
      for (let x = 0; x <= w + 16; x += 16) {
        const nx = (x - cx) / cx;
        const sy = cy + (y - cy) / (1 + K * nx * nx);
        if (x === 0) ctx.moveTo(x, sy);
        else ctx.lineTo(x, sy);
      }
      for (let x = 16 * Math.ceil((w + 16) / 16); x >= 0; x -= 16) {
        const nx = (x - cx) / cx;
        ctx.lineTo(x, cy + (y - cy) / (1 + K * nx * nx) + 1);
      }
      ctx.fill();
    }
  }

  // Generate holo-reverse-main style top-seal light streaks & bottom crumpled foil shadow per pack
  const svgUrl = s => `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'>${s}</svg>")`;
  function applyFoilLighting(style, seed) {
    let s = (seed + 1) * 9301 + 49297;
    const rnd = (a, b) => {
      s = (s * 9301 + 49297) % 233280;
      return a + (s / 233280) * (b - a);
    };
    const f = n => n.toFixed(2);
    let lit = '';
    let dark = 'M0 93.2V91.6';
    for (let x = 0; x < 100;) {
      const w = rnd(0.6, 2.5);
      lit += `<rect x='${f(x)}' y='6.8' width='${f(w)}' height='${f(rnd(3.2, 8.2))}' fill='url(%23g)' fill-opacity='${f(rnd(0.1, 0.42))}'/>`;
      x += w + rnd(0.2, 1.4);
    }
    for (let x = 0; x < 100;) {
      const w = rnd(2.8, 7.2);
      const peak = x + w * rnd(0.35, 0.65);
      x = Math.min(100, x + w);
      dark += `Q${f(peak)} ${f(rnd(86.8, 90))} ${f(x)} ${f(rnd(91.1, 91.7))}`;
    }
    style.setProperty('--shine', svgUrl(`<linearGradient id='g' x2='0' y2='1'><stop stop-color='%23fff' stop-opacity='.72'/><stop offset='1' stop-color='%23fff' stop-opacity='0'/></linearGradient><filter id='b'><feGaussianBlur stdDeviation='.28 .5'/></filter><g filter='url(%23b)'>${lit}</g>`));
    style.setProperty('--shade', svgUrl(`<filter id='b'><feGaussianBlur stdDeviation='.35 .24'/></filter><path d='${dark}V93.2Z' fill-opacity='.11' filter='url(%23b)'/>`));
  }

  // Build volumetric 3D puffy foil side rims (same technique as holo-reverse-main!)
  const poly = a => `polygon(${a.map(([x, y]) => `${(+x).toFixed(2)}% ${(+y).toFixed(2)}%`).join(',')})`;
  const mirror = a => a.map(([x, y]) => [100 - x, y]);
  function createPuffyRims(packEl) {
    const frag = document.createDocumentFragment();
    for (const s of [-1, 1]) {
      for (const deg of [75, 45, 15, -15, -45, -75]) {
        const a = (deg * Math.PI) / 180;
        const back = (1 - Math.sin(a)) / 2;
        const o = 3.5;
        const b = 4.8 * Math.cos(a);
        const edge = Array.from({ length: 11 }, (_, i) => [
          ((o + b * Math.sin((Math.PI * i) / 10) ** 0.8) / (o + b)) * 100,
          (i / 10) * 100,
        ]);
        const shape = [[0, 0], ...edge, [0, 100]];
        const tone = s > 0
          ? `#000 ${(10 + back * 38).toFixed(0)}%`
          : `#fff ${(44 * (1 - back)).toFixed(0)}%`;
        const el = document.createElement('i');
        el.className = 'foil-rim';
        el.style.cssText =
          `${s > 0 ? 'left' : 'right'}:calc(50% + 47.4% - ${o}px);` +
          `width:${(o + b).toFixed(2)}px;` +
          `top:${(11.5 + back * 12).toFixed(2)}%;bottom:${(11.5 + back * 12).toFixed(2)}%;` +
          `transform:translateZ(${(Math.sin(a) * 8).toFixed(2)}px);` +
          `clip-path:${poly(s > 0 ? shape : mirror(shape))};` +
          `background:color-mix(in srgb,var(--pack),${tone})`;
        frag.appendChild(el);
      }
    }
    packEl.appendChild(frag);
  }

  // Synthesized audio chime
  let audioCtx = null;
  function playChime(type = 'add') {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const notes = type === 'add' ? [587.33, 880, 1174.66] : type === 'checkout' ? [523.25, 659.25, 783.99, 1046.5] : [420];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type === 'tick' ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.055);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
        gain.gain.exponentialRampToValueAtTime(type === 'tick' ? 0.032 : 0.085, now + idx * 0.055 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + (type === 'tick' ? 0.07 : 0.24));
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(now + idx * 0.055);
        osc.stop(now + idx * 0.055 + 0.28);
      });
    } catch {
      // Optional audio
    }
  }

  const wrapIndex = (i, n) => ((i % n) + n) % n;
  function shortestDelta(i, cur, n) {
    let d = i - cur;
    const half = n / 2;
    while (d > half) d -= n;
    while (d < -half) d += n;
    return d;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function getCartCount() {
    let total = 0;
    for (const q of cart.values()) total += q;
    return total;
  }

  function getCartTotalPrice() {
    let sum = 0;
    for (const [id, q] of cart.entries()) sum += getPackById(id).price * q;
    return sum;
  }

  function updateHeaderStats() {
    const coins = getCoins();
    const count = getCartCount();
    coinsEl.textContent = coins.toLocaleString('en-US');
    cartWalletEl.textContent = coins.toLocaleString('en-US');
    cartCountEl.textContent = String(count);
    footerCartCount.textContent = String(count);
    cartCountDrawerEl.textContent = String(count);
    cartBtn.classList.toggle('has-items', count > 0);
    checkoutFooterBtn.classList.toggle('has-items', count > 0);
  }

  function renderCartDrawer() {
    updateHeaderStats();
    const totalPrice = getCartTotalPrice();
    const totalCount = getCartCount();
    cartTotalEl.textContent = `${totalPrice.toLocaleString('en-US')} 洛克贝`;
    cartWarnEl.textContent = '';

    if (totalCount === 0) {
      const activePack = items[activeIdx] || PACK_CATALOG[0];
      cartListEl.innerHTML = `
        <div class="cart-empty">
          <div class="cart-empty-icon">CART</div>
          <div class="cart-empty-title">购物车还是空的</div>
          <div class="cart-empty-sub">在选卡界面 <strong>双击任意卡包</strong> 即可加入购物车</div>
          <button id="arc-quick-add-center" class="cart-quick-add" type="button">+ 加入当前卡包「${activePack.spirit}」</button>
        </div>
      `;
      cartListEl.querySelector('#arc-quick-add-center')?.addEventListener('click', () => addToCart(activePack.id, null));
      cartPayBtn.disabled = true;
      cartPayBtn.textContent = '请先双击卡包加入购物车';
      if (cartStoreBtn) {
        cartStoreBtn.disabled = true;
        cartStoreBtn.textContent = '结账存入背包（稍后拆包）';
      }
      return;
    }

    cartPayBtn.disabled = false;
    cartPayBtn.textContent = `结账并依次撕开 (${totalCount} 包)`;
    if (cartStoreBtn) {
      cartStoreBtn.disabled = false;
      cartStoreBtn.textContent = `结账存入背包 (${totalCount} 包)`;
    }

    const rows = [];
    for (const [id, qty] of cart.entries()) {
      const p = getPackById(id);
      rows.push(`
        <div class="cart-row" data-id="${p.id}">
          <img class="cart-thumb" src="${p.packImg}" alt="${p.name}" />
          <div class="cart-row-info">
            <div class="cart-row-name">${p.name}</div>
            <div class="cart-row-meta">${p.series} · ${p.price} 洛克贝/包</div>
          </div>
          <div class="cart-stepper">
            <button class="step-btn" data-act="dec" data-id="${p.id}" type="button">−</button>
            <span>${qty}</span>
            <button class="step-btn" data-act="inc" data-id="${p.id}" type="button">+</button>
          </div>
        </div>
      `);
    }
    cartListEl.innerHTML = rows.join('');
    cartListEl.querySelectorAll('.step-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const cur = cart.get(id) || 0;
        if (btn.dataset.act === 'inc') {
          cart.set(id, cur + 1);
          playChime('tick');
        } else if (cur <= 1) {
          cart.delete(id);
        } else {
          cart.set(id, cur - 1);
        }
        renderCartDrawer();
        updateCaption(activeIdx, false);
      });
    });
  }

  // Flying mini pack arc into top-right CART button on double-click
  function spawnFlyToCart(pack, sourceEl) {
    if (!sourceEl) return;
    const sr = sourceEl.getBoundingClientRect();
    const tr = cartBtn.getBoundingClientRect();
    const fly = document.createElement('img');
    fly.src = pack.packImg;
    fly.className = 'arc-fly-pack';
    fly.style.left = `${sr.left + sr.width / 2}px`;
    fly.style.top = `${sr.top + sr.height / 2}px`;
    document.body.appendChild(fly);

    const dx = (tr.left + tr.width / 2) - (sr.left + sr.width / 2);
    const dy = (tr.top + tr.height / 2) - (sr.top + sr.height / 2);
    const anim = fly.animate([
      { transform: 'translate(-50%, -50%) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.45}px), calc(-50% + ${dy * 0.45 - 88}px)) scale(0.62) rotate(-14deg)`, opacity: 0.95, offset: 0.52 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.2) rotate(12deg)`, opacity: 0.12 },
    ], { duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    anim.onfinish = () => {
      fly.remove();
      cartBtn.classList.remove('bump');
      void cartBtn.offsetWidth;
      cartBtn.classList.add('bump');
    };
  }

  function addToCart(packId, sourceEl) {
    const p = getPackById(packId);
    const nextQty = (cart.get(p.id) || 0) + 1;
    cart.set(p.id, nextQty);
    playChime('add');
    if (sourceEl) {
      sourceEl.classList.remove('added-pop');
      void sourceEl.offsetWidth;
      sourceEl.classList.add('added-pop');
      spawnFlyToCart(p, sourceEl);
    }
    renderCartDrawer();
    updateCaption(activeIdx, false);
    showToast(`已加入购物车：${p.name}（×${nextQty}） · 点击右上角 CART 结账`);
  }

  function updateCaption(idx, animate = true) {
    const p = items[idx];
    if (!p) return;
    const idxLabel = `${String(idx + 1).padStart(2, '0')}/${String(items.length).padStart(2, '0')}`;
    const inCartQty = cart.get(p.id) || 0;
    const ownedTag = isOwned(p.id) ? ' · 已收录' : '';
    const cartTag = inCartQty > 0 ? ` · 购物车 ×${inCartQty}` : '';
    const apply = () => {
      capKicker.textContent = `${idxLabel} · ${p.series} · ${p.type} · NO.${p.dexNo}${ownedTag}`;
      capTitle.textContent = `${p.name} — ${p.price} 洛克贝`;
      capSub.textContent = `双击卡包加入购物车${cartTag} • 滚轮 / 拖拽旋转`;
    };
    if (!animate) {
      apply();
      return;
    }
    captionBox.classList.remove('swap-in');
    captionBox.classList.add('swap-out');
    setTimeout(() => {
      apply();
      captionBox.classList.remove('swap-out');
      captionBox.classList.add('swap-in');
    }, 110);
  }

  function buildCards() {
    trackEl.innerHTML = '';
    cards = items.map((pack, index) => {
      const el = document.createElement('div');
      el.className = 'arc-pack-item';
      el.dataset.index = String(index);
      el.dataset.id = pack.id;
      el.style.setProperty('--pack', pack.color);

      // Authentic holo-reverse-main 3D Foil Pouch (serrated top/bottom teeth,
      // puffy 3D depth side rims, moving foil reflections, clean spirit artwork,
      // ZERO price badge on the pack!)
      el.innerHTML = `
        <div class="arc-pack-peek" aria-hidden="true">
          <div class="peek-holo-bar"></div>
          <span class="peek-code">ROCO HOLO • ${pack.series} • 5 CARDS</span>
          <div class="peek-notch"></div>
        </div>
        <div class="foil-pouch">
          <div class="foil-skin front">
            <span class="fp-tag">TEAR HERE ⟶</span>
            <b class="fp-mark">roco</b>
            <span class="fp-series">${pack.series}</span>
            <div class="fp-orb">
              <img class="fp-shade" src="${pack.spiritImg}" alt="" draggable="false" />
              <img class="fp-spirit" src="${pack.spiritImg}" alt="${pack.spirit}" draggable="false" />
            </div>
            <div class="fp-pill">${pack.spirit}</div>
            <span class="fp-foot l">Card pack</span>
            <span class="fp-foot r">5 cards</span>
            <i class="fp-holo-glare"></i>
          </div>
          <div class="foil-skin back">
            <i class="fp-fin"></i>
            <b class="fp-mark sm">roco</b>
            <p class="fp-blurb">5 张洛克王国全息闪卡<br>每包必出主题闪卡</p>
            <i class="fp-code"></i>
          </div>
        </div>
      `;

      const pouchEl = el.querySelector('.foil-pouch');
      applyFoilLighting(pouchEl.style, index);
      createPuffyRims(pouchEl);

      // Single-click side pack -> smoothly rotate to center
      el.addEventListener('click', e => {
        if (dragMoved) return;
        e.stopPropagation();
        const curNearest = wrapIndex(Math.round(targetPos), items.length);
        if (curNearest !== index) {
          targetPos += shortestDelta(index, targetPos, items.length);
          playChime('tick');
        }
      });

      // Double-click any pack -> add to shopping cart!
      el.addEventListener('dblclick', e => {
        e.stopPropagation();
        e.preventDefault();
        const delta = shortestDelta(index, targetPos, items.length);
        if (Math.abs(delta) > 0.05) targetPos += delta;
        addToCart(pack.id, el);
      });

      el.addEventListener('pointerenter', () => { hoverPackIdx = index; });
      el.addEventListener('pointerleave', () => {
        if (hoverPackIdx === index) hoverPackIdx = -1;
      });

      trackEl.appendChild(el);
      return {
        el,
        pouchEl,
        pack,
        index,
        // Per-card spring-damped 3D hover tilt state (works on EVERY visible pack!)
        rx: 0, ry: 0, liftZ: 0,
      };
    });

    pos = 0;
    targetPos = 0;
    activeIdx = 0;
    updateCaption(0, false);
  }

  function applyCategory(idx) {
    catIndex = wrapIndex(idx, CATEGORIES.length);
    const cat = CATEGORIES[catIndex];
    filterLabelEl.textContent = cat.label;
    items = cat.key === 'all'
      ? [...PACK_CATALOG]
      : PACK_CATALOG.filter(p => p.category === cat.key);
    buildCards();
    showToast(`筛选系列：${cat.label}`);
  }

  // Curved-arc layout + full 3D foil tilt & dynamic foil specular reflections!
  function layoutCards(now, dt) {
    const n = items.length;
    if (!n) return;
    const sw = screenEl.clientWidth || 1200;
    const sh = screenEl.clientHeight || 720;

    // Pouch proportion = exact holo-reverse-main 0.69:1 ratio
    const cardH = Math.min(sh * 0.54, sw * 0.29, 412);
    const cardW = cardH * 0.69;
    const spacingX = Math.max(cardW * 1.24, sw * 0.25);

    const nearest = wrapIndex(Math.round(pos), n);
    if (nearest !== activeIdx) {
      activeIdx = nearest;
      updateCaption(activeIdx, true);
    }

    const tSec = now * 0.001;
    const tiltLerp = 1 - Math.exp(-12 * dt);

    for (const c of cards) {
      const d = shortestDelta(c.index, pos, n);
      const absD = Math.abs(d);

      if (absD > 2.45) {
        c.el.style.visibility = 'hidden';
        continue;
      }
      c.el.style.visibility = 'visible';

      // Smooth arcmarumo.com convex arc curve
      const x = d * spacingX * (1 - 0.032 * Math.min(absD, 2.4));
      const y = (d * d) * (cardH * 0.095);
      const z = -(d * d) * 72;
      const arcRz = d * 13.0;
      const arcRy = -d * 11.5;
      const scale = Math.max(0.74, 1 - absD * 0.082);
      const brightness = Math.max(0.34, 1 - absD * 0.30);
      const opacity = absD > 2.05 ? Math.max(0, 1 - (absD - 2.05) / 0.4) : 1;

      const isCenter = absD < 0.32;
      c.el.classList.toggle('is-center', isCenter);

      // TRUE 3D pointer-tracking tilt (works smoothly on the hovered pack + gentle float on center!)
      let targetRx = 0;
      let targetRy = 0;
      let targetLiftZ = 0;
      const isHovered = hoverPackIdx === c.index && !dragging && cartDrawer.hidden;

      if (isHovered && absD < 1.6) {
        const rect = c.el.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, ((pointerX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((pointerY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
        const weight = isCenter ? 1.0 : 0.72;
        targetRy = nx * 24 * weight;
        targetRx = -ny * 18 * weight;
        targetLiftZ = isCenter ? 42 : 22;
      } else if (isCenter && !dragging) {
        // Subtle living hover breath like holo-reverse-main idle!
        targetRx = Math.cos(tSec * 1.1) * 2.2;
        targetRy = Math.sin(tSec * 0.9) * 3.8;
      }

      c.rx += (targetRx - c.rx) * tiltLerp;
      c.ry += (targetRy - c.ry) * tiltLerp;
      c.liftZ += (targetLiftZ - c.liftZ) * tiltLerp;

      const totalRy = arcRy + c.ry;
      const totalRx = c.rx;
      const bobY = isCenter && !dragging ? Math.sin(tSec * 1.45) * 4.5 : 0;

      // Drive authentic holo-reverse-main foil glint & glare CSS custom properties from 3D tilt!
      const ps = c.pouchEl.style;
      ps.setProperty('--pw', `${cardW.toFixed(1)}px`);
      ps.setProperty('--ph', `${cardH.toFixed(1)}px`);
      ps.setProperty('--gx', Math.max(-2, Math.min(3.5, -totalRy * 0.14)).toFixed(2));
      ps.setProperty('--gl', Math.max(0.42, Math.min(1.0, 0.84 - totalRy * 0.012)).toFixed(2));
      ps.setProperty('--gm', Math.max(15, Math.min(85, 50 + totalRy * 1.4)).toFixed(1));
      ps.setProperty('--gt', Math.max(0.5, Math.min(1.0, 0.88 + totalRx * 0.016)).toFixed(2));
      ps.setProperty('--px', Math.max(0, Math.min(100, 50 + (c.ry / 24) * 50)).toFixed(1));
      ps.setProperty('--py', Math.max(0, Math.min(100, 50 - (c.rx / 18) * 50)).toFixed(1));
      ps.setProperty('--hyp', Math.min(1, Math.hypot(c.ry / 24, c.rx / 18)).toFixed(3));

      c.el.style.width = `${cardW.toFixed(1)}px`;
      c.el.style.height = `${cardH.toFixed(1)}px`;
      c.el.style.zIndex = String(Math.round(50 - absD * 12 + (isHovered ? 8 : 0)));
      c.el.style.opacity = opacity.toFixed(3);
      c.el.style.filter = `brightness(${brightness.toFixed(3)}) saturate(${(1 - absD * 0.08).toFixed(2)})`;
      c.el.style.transform =
        `translate3d(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${(y + bobY).toFixed(1)}px), ${(z + c.liftZ).toFixed(1)}px) ` +
        `rotateZ(${arcRz.toFixed(2)}deg) rotateY(${totalRy.toFixed(2)}deg) rotateX(${totalRx.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    }
  }

  function updateClocks(now) {
    const sec = Math.floor((now - openedTimestamp) / 1000);
    const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    timerEl.textContent = `${hh}:${mm}:${ss}`;

    const d = new Date();
    clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ROCO`;
  }

  // Spring-following cursor caption (matches arcmarumo.com's exact cursor-caption!)
  function updateCursorTooltip(dt) {
    if (!pointerInStage || !cartDrawer.hidden) {
      cursorTip.classList.remove('is-on');
      return;
    }
    const rect = screenEl.getBoundingClientRect();
    const tx = pointerX - rect.left;
    const ty = pointerY - rect.top;
    if (!tipSpring.initialized) {
      tipSpring.x = tx;
      tipSpring.y = ty;
      tipSpring.initialized = true;
    } else {
      const k = 256;
      const damp = 32;
      tipSpring.vx += ((tx - tipSpring.x) * k - tipSpring.vx * damp) * dt;
      tipSpring.vy += ((ty - tipSpring.y) * k - tipSpring.vy * damp) * dt;
      tipSpring.x += tipSpring.vx * dt;
      tipSpring.y += tipSpring.vy * dt;
    }
    cursorTip.style.transform = `translate3d(${tipSpring.x.toFixed(1)}px, ${tipSpring.y.toFixed(1)}px, 0)`;

    let nextText = '[SCROLL / DRAG]';
    let accent = false;
    if (dragging) {
      nextText = '[SCROLL / DRAG]';
    } else if (hoverPackIdx === activeIdx) {
      nextText = '[DBL-CLICK · +CART]';
      accent = true;
    } else if (hoverPackIdx >= 0) {
      nextText = '[CLICK TO FOCUS]';
    }
    if (nextText !== lastTipText) {
      lastTipText = nextText;
      cursorTipText.textContent = nextText;
    }
    cursorTip.classList.toggle('accent', accent);
    cursorTip.classList.add('is-on');
  }

  function tick(now) {
    if (!isOpen) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameNow) / 1000));
    lastFrameNow = now;

    const diff = targetPos - pos;
    pos += diff * (dragging ? 0.34 : 0.14);
    if (!dragging && Math.abs(diff) < 0.0004) pos = targetPos;

    layoutCards(now, dt);
    updateClocks(now);
    updateCursorTooltip(dt);
    rafId = requestAnimationFrame(tick);
  }

  // Wheel scroll
  stageEl.addEventListener('wheel', e => {
    if (!isOpen || !cartDrawer.hidden) return;
    e.preventDefault();
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    targetPos += raw * 0.0032;
    clearTimeout(wheelSnapTimer);
    wheelSnapTimer = setTimeout(() => { targetPos = Math.round(targetPos); }, 115);
  }, { passive: false });

  // Horizontal drag scrubbing
  stageEl.addEventListener('pointerdown', e => {
    if (!isOpen || !cartDrawer.hidden || e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartPos = targetPos;
    lastDragX = e.clientX;
    lastDragT = performance.now();
    dragVel = 0;
    stageEl.classList.add('grabbing');
  });

  window.addEventListener('pointermove', e => {
    if (!isOpen) return;
    pointerX = e.clientX;
    pointerY = e.clientY;
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    if (Math.abs(dx) > 6) dragMoved = true;
    const sw = Math.max(480, screenEl.clientWidth || 1000);
    targetPos = dragStartPos - dx / (sw * 0.26);
    const now = performance.now();
    const dt = Math.max(8, now - lastDragT);
    dragVel = (-(e.clientX - lastDragX) / (sw * 0.26) / dt) * 16;
    lastDragX = e.clientX;
    lastDragT = now;
  });

  window.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    stageEl.classList.remove('grabbing');
    targetPos = Math.round(targetPos + Math.max(-1.6, Math.min(1.6, dragVel * 4.5)));
    setTimeout(() => { dragMoved = false; }, 40);
  });

  stageEl.addEventListener('pointerenter', () => { pointerInStage = true; });
  stageEl.addEventListener('pointerleave', () => { pointerInStage = false; hoverPackIdx = -1; });

  window.addEventListener('resize', () => {
    if (isOpen) {
      drawCurvedScanlines();
      cloudBreath.resize();
    }
  });

  // One-shot CRT channel-hover glitch on mouseenter (prevents infinite hover twitch!)
  modalEl.querySelectorAll('.arc-nav-btn, .arc-foot-btn, .arc-cap-title, .arc-head-logo').forEach(el => {
    let clearT = 0;
    el.addEventListener('mouseenter', () => {
      if (el.classList.contains('is-glitching')) return;
      el.classList.add('is-glitching');
      clearTimeout(clearT);
      clearT = setTimeout(() => el.classList.remove('is-glitching'), 360);
    });
    el.addEventListener('animationend', () => {
      clearTimeout(clearT);
      el.classList.remove('is-glitching');
    });
  });

  // Keyboard navigation
  window.addEventListener('keydown', e => {
    if (!isOpen) return;
    if (!cartDrawer.hidden) {
      if (e.key === 'Escape') {
        cartDrawer.hidden = true;
        e.stopPropagation();
      }
      return;
    }
    if (e.key === 'ArrowRight') {
      targetPos = Math.round(targetPos) + 1;
      playChime('tick');
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') {
      targetPos = Math.round(targetPos) - 1;
      playChime('tick');
      e.preventDefault();
    } else if (e.key === 'Enter' || e.key === ' ') {
      const cur = cards[activeIdx];
      if (cur) addToCart(cur.pack.id, cur.el);
      e.preventDefault();
    }
  });

  // Header & footer controls
  modalEl.querySelector('#arc-exit-btn').addEventListener('click', () => onClose());
  modalEl.querySelector('#arc-coins-btn').addEventListener('click', () => {
    refillCoins(2000);
    updateHeaderStats();
    showToast('已领取免费魔法补给 +2,000 洛克贝');
  });
  filterBtn.addEventListener('click', () => applyCategory(catIndex + 1));

  // Clicking the bottom centered pack title adds the active pack to cart (or gives quick shortcut!)
  capTitle.addEventListener('click', () => {
    const cur = cards[activeIdx];
    if (cur) addToCart(cur.pack.id, cur.el);
  });

  function openCartDrawer() {
    renderCartDrawer();
    cartDrawer.hidden = false;
  }
  cartBtn.addEventListener('click', openCartDrawer);
  checkoutFooterBtn.addEventListener('click', openCartDrawer);
  cartCloseBtn.addEventListener('click', () => { cartDrawer.hidden = true; });
  cartDrawer.addEventListener('click', e => {
    if (e.target === cartDrawer) cartDrawer.hidden = true;
  });
  cartClearBtn.addEventListener('click', () => {
    cart.clear();
    renderCartDrawer();
    updateCaption(activeIdx, false);
  });
  cartRefillBtn.addEventListener('click', () => {
    refillCoins(2000);
    renderCartDrawer();
  });

  cartPayBtn.addEventListener('click', () => {
    const total = getCartTotalPrice();
    const count = getCartCount();
    if (count === 0) return;
    if (getCoins() < total) {
      cartWarnEl.textContent = `洛克贝不足（还差 ${(total - getCoins()).toLocaleString('en-US')}），请点击上方「+2000 补给」`;
      return;
    }
    const queue = [];
    for (const [id, qty] of cart.entries()) {
      for (let i = 0; i < qty; i++) queue.push(id);
    }
    spendCoins(total);
    cart.clear();
    cartDrawer.hidden = true;
    playChime('checkout');
    updateHeaderStats();
    updateCaption(activeIdx, false);
    onCheckoutQueue(queue);
  });

  if (cartStoreBtn) {
    cartStoreBtn.addEventListener('click', () => {
      const total = getCartTotalPrice();
      const count = getCartCount();
      if (count === 0) return;
      if (getCoins() < total) {
        cartWarnEl.textContent = `洛克贝不足（还差 ${(total - getCoins()).toLocaleString('en-US')}），请点击上方「+2000 补给」`;
        return;
      }
      const queue = [];
      for (const [id, qty] of cart.entries()) {
        for (let i = 0; i < qty; i++) queue.push(id);
      }
      spendCoins(total);
      cart.clear();
      cartDrawer.hidden = true;
      playChime('checkout');
      updateHeaderStats();
      updateCaption(activeIdx, false);
      onStoreToBackpack?.(queue);
      showToast(`已将 ${count} 包全息卡包存入背包「卡包」栏`);
    });
  }

  buildCards();

  return {
    open() {
      isOpen = true;
      openedTimestamp = performance.now();
      lastFrameNow = openedTimestamp;
      tipSpring.initialized = false;
      cartDrawer.hidden = true;
      updateHeaderStats();
      updateCaption(activeIdx, false);
      requestAnimationFrame(() => {
        drawCurvedScanlines();
        cloudBreath.start();
        layoutCards(performance.now(), 0.016);
      });
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    },
    close() {
      isOpen = false;
      cartDrawer.hidden = true;
      cloudBreath.stop();
      cancelAnimationFrame(rafId);
    },
    refresh() {
      updateHeaderStats();
      updateCaption(activeIdx, false);
    },
  };
}
