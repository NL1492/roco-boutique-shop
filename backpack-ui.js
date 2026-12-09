import { PACK_CATALOG, getPackById, getSpiritById, getAllSpiritsCount, getFoilMeta } from './pack-catalog.js?v=5';
import { createBackpack3DPreview } from './spirit-3d.js?v=14';

// Build a clean Storybook Journal Backpack UI matching the user's exact reference design:
// - Bottom-right backpack button alternating between backpack_1.webp & backpack_2.webp on every page visit
// - Open leather-bound journal panel with curved cream left tab spine ('精灵' / '卡包'),
//   coral swallowtail bookmark ribbon, N/100 pill counter, honey-gold right detail page,
//   hand-drawn feather quill pen SVG, and '使用' action to tear unopened packs!
export function initBackpackUI({
  buttonEl,
  buttonImgEl,
  badgeEl,
  modalEl,
  getUnopenedPacks,
  getCollectedSpirits,
  getSpiritFoil,
  getActiveShopPetId,
  onUsePack,
  onInspectSpirit,
  onToggleShopPet,
}) {
  // 1) Alternate backpack skin every single time the user enters/refreshes the webpage
  const SKIN_KEY = 'roco_backpack_skin_idx';
  const prevSkin = Number(localStorage.getItem(SKIN_KEY) ?? '-1');
  const nextSkin = (Number.isFinite(prevSkin) ? prevSkin + 1 : 0) % 2;
  localStorage.setItem(SKIN_KEY, String(nextSkin));
  const skinSrc = `./assets/backpack_${nextSkin + 1}.webp?v=23`;
  if (buttonImgEl) {
    buttonImgEl.src = skinSrc;
    buttonImgEl.alt = nextSkin === 0 ? '洛克电玩痛包背包' : '洛克天使翼痛包背包';
  }

  let activeTab = 'packs'; // 'spirits' | 'packs'
  let selectedId = null;
  const bp3d = createBackpack3DPreview('./assets/spirits_3d/');

  const tabBtns = modalEl.querySelectorAll('.bp-tab-btn');
  const countPill = modalEl.querySelector('#bp-count-pill');
  const gridEl = modalEl.querySelector('#bp-grid');
  const detailArtWrap = modalEl.querySelector('#bp-detail-art');
  const detailName = modalEl.querySelector('#bp-detail-name');
  const detailTags = modalEl.querySelector('#bp-detail-tags');
  const detailDesc = modalEl.querySelector('#bp-detail-desc');
  const useBtn = modalEl.querySelector('#bp-use-btn');
  const roamBtn = modalEl.querySelector('#bp-roam-btn');
  const closeBtn = modalEl.querySelector('#bp-close-btn');

  function getTotalUnopenedCount() {
    const map = getUnopenedPacks();
    let total = 0;
    for (const qty of map.values()) total += qty;
    return total;
  }

  function updateBadge() {
    const total = getTotalUnopenedCount();
    if (!badgeEl) return;
    if (total > 0) {
      badgeEl.hidden = false;
      badgeEl.textContent = String(total);
    } else {
      badgeEl.hidden = true;
    }
  }

  function renderDetail() {
    if (activeTab === 'packs') {
      bp3d.stop();
      if (roamBtn) roamBtn.hidden = true;
      const packsMap = getUnopenedPacks();
      const qty = selectedId ? (packsMap.get(selectedId) || 0) : 0;
      if (!selectedId || qty <= 0) {
        detailArtWrap.innerHTML = `<div class="bp-detail-placeholder">未拆封卡包</div>`;
        detailName.textContent = '卡包收纳格';
        detailTags.innerHTML = '';
        detailDesc.textContent = '在自动贩卖机选购并存入背包（或暂未撕开）的全息卡包都会收存在这里，选中后点击下方「使用」即可撕开。';
        useBtn.textContent = '使用';
        useBtn.disabled = true;
        return;
      }
      const pack = getPackById(selectedId);
      detailArtWrap.innerHTML = `<img class="bp-detail-pack-img" src="${pack.packImg}" alt="${pack.name}" />`;
      detailName.textContent = pack.name;
      detailTags.innerHTML = `
        <span class="bp-tag">${pack.series}</span>
        <span class="bp-tag">${pack.type}</span>
        <span class="bp-tag bp-tag-qty">持有 ×${qty}</span>
      `;
      detailDesc.textContent = pack.desc || `内含 5 张全息卡牌，必出「${pack.spirit}」主题卡面。`;
      useBtn.textContent = '使用';
      useBtn.disabled = false;
      return;
    }

    // Spirits tab detail: render LIVE animated 3D spirit encapsulated inside its mini holographic card!
    const owned = getCollectedSpirits();
    const spirit = selectedId && owned.has(selectedId) ? getSpiritById(selectedId) : null;
    if (!spirit) {
      bp3d.stop();
      if (roamBtn) roamBtn.hidden = true;
      detailArtWrap.innerHTML = `<div class="bp-detail-placeholder">3D 精灵卡牌</div>`;
      detailName.textContent = '精灵收纳册';
      detailTags.innerHTML = '';
      detailDesc.textContent = '撕开全息卡包获得的 3D 精灵卡牌会自动收录进此栏，点击左侧卡牌可预览活体 3D 模型。';
      useBtn.textContent = '3D 本体';
      useBtn.disabled = true;
      return;
    }

    const foilKey = getSpiritFoil?.(spirit.id) || 'basic';
    const foilMeta = getFoilMeta(foilKey);

    detailArtWrap.innerHTML = `
      <div class="bp-mini-holo-card" data-foil="${foilKey}" style="--card-c:${spirit.color || '#2b4df0'};--card-a:${spirit.accent || '#76e0ff'}">
        <div class="bp-mini-card-head">
          <span>${spirit.spirit}</span>
          <small>No.${spirit.dexNo}</small>
        </div>
        <div class="bp-mini-card-win">
          <canvas id="bp-live-3d-canvas" class="bp-live-3d-canvas" width="240" height="256"></canvas>
        </div>
        <div class="bp-mini-card-foot">
          <span>${spirit.type}</span>
          <span>${foilMeta.label}</span>
        </div>
        <div class="foil-shine"></div>
      </div>
    `;
    const liveCanvas = detailArtWrap.querySelector('#bp-live-3d-canvas');
    bp3d.mount(spirit, liveCanvas, (sid, snapUrl) => {
      const slotThumb = gridEl.querySelector(`.bp-slot[data-id="${CSS.escape(sid)}"] .bp-card-slot-win`);
      if (slotThumb) {
        slotThumb.style.backgroundImage = `url("${snapUrl}")`;
        slotThumb.classList.add('has-snap');
      }
    });

    detailName.textContent = spirit.spirit;
    detailTags.innerHTML = `
      <span class="bp-tag">NO.${spirit.dexNo}</span>
      <span class="bp-tag">${spirit.type}</span>
      <span class="bp-tag bp-tag-owned">${foilMeta.label}</span>
    `;
    detailDesc.textContent = spirit.spiritDesc || spirit.desc || `已收录的 3D 全息精灵卡牌「${spirit.spirit}」。`;
    useBtn.textContent = '3D 本体';
    useBtn.disabled = false;
    if (roamBtn) {
      const isRoaming = getActiveShopPetId?.() === spirit.id;
      roamBtn.hidden = false;
      roamBtn.textContent = isRoaming ? '收回背包' : '放出店内';
      roamBtn.classList.toggle('is-roaming', isRoaming);
    }
  }

  function renderGrid() {
    tabBtns.forEach(b => b.classList.toggle('active', b.dataset.bpTab === activeTab));

    if (activeTab === 'packs') {
      const packsMap = getUnopenedPacks();
      const entries = [];
      for (const p of PACK_CATALOG) {
        const qty = packsMap.get(p.id) || 0;
        if (qty > 0) entries.push({ pack: p, qty });
      }
      const totalPacks = entries.reduce((acc, e) => acc + e.qty, 0);
      countPill.textContent = `${totalPacks}/100`;

      if (!entries.length) {
        selectedId = null;
        gridEl.innerHTML = `
          <div class="bp-empty">
            <div class="bp-empty-title">暂无未拆封卡包</div>
            <div class="bp-empty-sub">点击店内自动贩卖机选购卡包，选择「存入背包」或未拆完退出都会出现在这里～</div>
          </div>
        `;
        renderDetail();
        return;
      }

      if (!selectedId || !packsMap.get(selectedId)) {
        selectedId = entries[0].pack.id;
      }

      gridEl.innerHTML = entries.map(({ pack, qty }) => `
        <button class="bp-slot ${pack.id === selectedId ? 'selected' : ''}" data-id="${pack.id}" type="button">
          <img class="bp-slot-pack" src="${pack.packImg}" alt="${pack.name}" />
          <span class="bp-slot-qty">×${qty}</span>
          <span class="bp-slot-label">${pack.spirit}</span>
        </button>
      `).join('');
    } else {
      const owned = getCollectedSpirits();
      const ownedList = [];
      for (const sid of owned) {
        const sp = getSpiritById(sid);
        if (sp) ownedList.push(sp);
      }
      countPill.textContent = `${ownedList.length}/${getAllSpiritsCount()}`;

      if (!ownedList.length) {
        selectedId = null;
        gridEl.innerHTML = `
          <div class="bp-empty">
            <div class="bp-empty-title">还没有收录 3D 精灵卡牌</div>
            <div class="bp-empty-sub">前往「卡包」栏使用卡包，或在贩卖机撕开全息卡包即可收集全库 706 款 3D 精灵卡牌。</div>
          </div>
        `;
        renderDetail();
        return;
      }

      if (!selectedId || !owned.has(selectedId)) {
        selectedId = ownedList[0].id;
      }

      // Render each collected spirit as a styled mini 3D Holo Card with its rolled foil finish!
      const activeRoamId = getActiveShopPetId?.() || null;
      gridEl.innerHTML = ownedList.map(p => {
        const snap = bp3d.getSnapshot(p.id);
        const fKey = getSpiritFoil?.(p.id) || 'basic';
        const winStyle = snap ? `style="background-image:url('${snap}')"` : '';
        return `
        <button class="bp-slot bp-slot-card ${p.id === selectedId ? 'selected' : ''}" data-id="${p.id}" data-foil="${fKey}" style="--card-c:${p.color || '#2b4df0'};--card-a:${p.accent || '#76e0ff'}" type="button">
          <span class="bp-card-slot-top">${p.id === activeRoamId ? '店内' : `No.${p.dexNo}`}</span>
          <span class="bp-card-slot-win ${snap ? 'has-snap' : ''}" ${winStyle}>
            <span class="bp-card-slot-badge">3D</span>
          </span>
          <span class="bp-slot-label">${p.spirit}</span>
          <span class="foil-shine"></span>
        </button>
      `;
      }).join('');
    }

    gridEl.querySelectorAll('.bp-slot').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedId = btn.dataset.id;
        gridEl.querySelectorAll('.bp-slot').forEach(b => b.classList.toggle('selected', b.dataset.id === selectedId));
        renderDetail();
      });
    });

    renderDetail();
  }

  function open(defaultTab = null) {
    if (defaultTab) {
      activeTab = defaultTab;
    } else if (getTotalUnopenedCount() > 0) {
      activeTab = 'packs';
    } else {
      activeTab = 'spirits';
    }
    selectedId = null;
    modalEl.hidden = false;
    document.body.classList.add('modal-open');
    renderGrid();
  }

  function close() {
    bp3d.stop();
    modalEl.hidden = true;
    document.body.classList.remove('modal-open');
  }

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.bpTab;
      selectedId = null;
      renderGrid();
    });
  });

  useBtn.addEventListener('click', () => {
    if (!selectedId) return;
    if (activeTab === 'packs') {
      const packId = selectedId;
      close();
      onUsePack(packId);
    } else if (activeTab === 'spirits') {
      const spirit = getSpiritById(selectedId);
      if (spirit) {
        bp3d.stop();
        const fKey = getSpiritFoil?.(spirit.id) || 'basic';
        const fMeta = getFoilMeta(fKey);
        onInspectSpirit?.({ ...spirit, foil: fKey, foilLabel: fMeta.label });
      }
    }
  });

  roamBtn?.addEventListener('click', () => {
    if (activeTab !== 'spirits' || !selectedId) return;
    const spirit = getSpiritById(selectedId);
    if (!spirit) return;
    const willSpawn = getActiveShopPetId?.() !== spirit.id;
    onToggleShopPet?.(spirit);
    if (willSpawn) {
      close();
    } else {
      renderGrid();
    }
  });

  closeBtn.addEventListener('click', close);
  modalEl.addEventListener('click', e => {
    if (e.target === modalEl) close();
  });

  buttonEl.addEventListener('click', () => {
    if (modalEl.hidden) open();
    else close();
  });

  updateBadge();

  return {
    open,
    close,
    refresh() {
      updateBadge();
      if (!modalEl.hidden) renderGrid();
    },
    isOpen: () => !modalEl.hidden,
    pulseBadge() {
      updateBadge();
      buttonEl.classList.remove('bp-pop');
      void buttonEl.offsetWidth;
      buttonEl.classList.add('bp-pop');
    },
  };
}
