// Shared 16-pack catalog matching the 16 physical booster packs inside the 3D vending machine.
export const PACK_CATALOG = [
  // Shelf 4 — Classic Starters & Night
  {
    id: 'shuilanlan',
    name: '水蓝蓝全息卡包',
    spirit: '水蓝蓝',
    series: 'COBALT',
    category: 'starters',
    catLabel: '经典御三家',
    color: '#2b4df0',
    accent: '#6be2ff',
    type: '水系',
    dexNo: '008',
    rarity: 'rare',
    price: 200,
    packImg: './assets/packs/pack_01_shuilanlan.webp',
    spiritImg: './assets/spirits/shuilanlan_rocom.webp',
    desc: '魔法学院人气水系御三家主题包，内含 5 张随机精灵全息闪卡，必出「水蓝蓝」全息闪卡。',
    spiritDesc: '清澈灵动的水系御三家精灵，头戴标志性红色蝴蝶结，能在星辉水波中轻盈浮游。',
    skillName: '水波泡泡',
  },
  {
    id: 'huohua',
    name: '火花全息卡包',
    spirit: '火花',
    series: 'EMBER',
    category: 'starters',
    catLabel: '经典御三家',
    color: '#e84d27',
    accent: '#ffba5c',
    type: '火系',
    dexNo: '005',
    rarity: 'rare',
    price: 200,
    packImg: './assets/packs/pack_02_huohua.webp',
    spiritImg: './assets/spirits/huohua_nrc_00.webp',
    desc: '炽焰斗志火系御三家主题包，内含 5 张精灵闪卡，必出「火花」高光闪卡。',
    spiritDesc: '充满热情与斗志的火系御三家精灵，尾巴燃烧着永不熄灭的温暖火焰。',
    skillName: '火花爆裂',
  },
  {
    id: 'miaomiao',
    name: '喵喵全息卡包',
    spirit: '喵喵',
    series: 'PINE',
    category: 'starters',
    catLabel: '经典御三家',
    color: '#0e9975',
    accent: '#82f5b4',
    type: '草系',
    dexNo: '002',
    rarity: 'rare',
    price: 200,
    packImg: './assets/packs/pack_03_miaomiao.webp',
    spiritImg: './assets/spirits/miaomiao_nrc_00.webp',
    desc: '轻风草系御三家限定包，内含 5 张精灵闪卡，必出「喵喵」全息闪卡。',
    spiritDesc: '活泼可爱的草系御三家精灵，尾巴叶片能感知森林微风并释放治愈草能。',
    skillName: '飞叶快刀',
  },
  {
    id: 'emoding',
    name: '恶魔叮星夜卡包',
    spirit: '恶魔叮',
    series: 'NIGHT',
    category: 'starters',
    catLabel: '经典御三家',
    color: '#262b4a',
    accent: '#b48bff',
    type: '恶魔系',
    dexNo: '034',
    rarity: 'holo',
    price: 280,
    packImg: './assets/packs/pack_04_emoding.webp',
    spiritImg: './assets/spirits/emoding_nrc.webp',
    desc: '暗影调皮人气王「恶魔叮」专属星夜包，含全息炫紫闪卡保底。',
    spiritDesc: '古灵精怪的恶魔系人气精灵，总爱在星夜中挥动小恶魔尾制造恶作剧。',
    skillName: '暗影突袭',
  },

  // Shelf 3 — Dimo Specials & Evolved
  {
    id: 'dimo_fire',
    name: '圣火迪莫限定包',
    spirit: '圣火迪莫',
    series: 'SOLAR',
    category: 'dimo',
    catLabel: '迪莫限定',
    color: '#e56614',
    accent: '#ffe07d',
    type: '光 · 火',
    dexNo: '001',
    rarity: 'ultra',
    price: 380,
    packImg: './assets/packs/pack_09_dimo_fire.webp',
    spiritImg: './assets/spirits/extra_sp_26.webp',
    desc: '洛克王国首席明星「圣火迪莫」典藏包，保底开出金色超稀有 UR 闪卡！',
    spiritDesc: '沐浴圣火光辉的迪莫高阶形态，炽热星芒与光明之力在双翼间流转。',
    skillName: '圣火耀光',
  },
  {
    id: 'dimo_water',
    name: '圣水迪莫限定包',
    spirit: '圣水迪莫',
    series: 'AZURE',
    category: 'dimo',
    catLabel: '迪莫限定',
    color: '#1484de',
    accent: '#8ce8ff',
    type: '光 · 水',
    dexNo: '001',
    rarity: 'ultra',
    price: 380,
    packImg: './assets/packs/pack_10_dimo_water.webp',
    spiritImg: './assets/spirits/extra_sp_28.webp',
    desc: '纯净星辉「圣水迪莫」典藏包，保底开出金色超稀有 UR 全息闪卡！',
    spiritDesc: '凝聚纯净潮汐与星辉的迪莫高阶形态，举手投足皆泛起碧蓝圣光涟漪。',
    skillName: '圣水星澜',
  },
  {
    id: 'shuiling',
    name: '水灵进阶卡包',
    spirit: '水灵',
    series: 'SAPPHIRE',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#1854cf',
    accent: '#7cd0ff',
    type: '水系',
    dexNo: '010',
    rarity: 'holo',
    price: 320,
    packImg: './assets/packs/pack_05_shuiling.webp',
    spiritImg: './assets/spirits/shuiling_nrc.webp',
    desc: '水蓝蓝终极进化形态「水灵」主题补充包，蕴含清透水波全息工艺。',
    spiritDesc: '水蓝蓝的优雅终极进化形态，身披澄澈流光水纱，掌控深海潮汐之力。',
    skillName: '深海潮汐',
  },
  {
    id: 'huoshen',
    name: '火神炽焰卡包',
    spirit: '火神',
    series: 'INFERNO',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#c4291d',
    accent: '#ffad52',
    type: '火系',
    dexNo: '007',
    rarity: 'holo',
    price: 320,
    packImg: './assets/packs/pack_06_huoshen.webp',
    spiritImg: './assets/spirits/huoshen_rocom_07.webp',
    desc: '火花终极形态「火神」主题补充包，必出高燃全息闪卡。',
    spiritDesc: '火花历经淬炼后的终极进化形态，双肩燃起烈焰，威严霸气的火焰守护者。',
    skillName: '烈焰冲锋',
  },

  // Shelf 2 — Evolved & Rare
  {
    id: 'molimao',
    name: '魔力猫森林卡包',
    spirit: '魔力猫',
    series: 'EMERALD',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#179651',
    accent: '#9cf5a4',
    type: '草系',
    dexNo: '004',
    rarity: 'holo',
    price: 320,
    packImg: './assets/packs/pack_07_molimao.webp',
    spiritImg: './assets/spirits/molimao_rocom.webp',
    desc: '喵喵终极进化形态「魔力猫」主题补充包，生机盎然的翡翠全息卡面。',
    spiritDesc: '喵喵的终极进化形态，身披绽放繁花的翡翠叶冠，守护着整片魔法森林。',
    skillName: '阳光烈焰',
  },
  {
    id: 'bobo',
    name: '波波拉甜梦卡包',
    spirit: '波波拉',
    series: 'BUBBLEGUM',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#e04890',
    accent: '#ffc4e6',
    type: '萌系',
    dexNo: '056',
    rarity: 'holo',
    price: 280,
    packImg: './assets/packs/pack_08_bobo.webp',
    spiritImg: './assets/spirits/bobo_rocom.webp',
    desc: '水蓝蓝二阶进化「波波拉」专属收藏卡包，闪粉甜彩全息镀层。',
    spiritDesc: '水蓝蓝的二阶进化形态，俏皮灵动的水系精灵，最喜欢在清泉边嬉戏起舞。',
    skillName: '水泡连击',
  },
  {
    id: 'miaowu',
    name: '喵呜元气卡包',
    spirit: '喵呜',
    series: 'MEADOW',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#2ea644',
    accent: '#b7f57f',
    type: '草系',
    dexNo: '003',
    rarity: 'rare',
    price: 240,
    packImg: './assets/packs/pack_11_miaowu.webp',
    spiritImg: './assets/spirits/extra_sp_34.webp',
    desc: '元气进化「喵呜」主题卡包，内含 5 张魔法学院图鉴卡。',
    spiritDesc: '喵喵的二阶进化形态，灵敏矫健的森林猫精灵，尾尖巨叶能卷起青翠旋风。',
    skillName: '叶刃疾风',
  },
  {
    id: 'yanhuo',
    name: '焰火熔岩卡包',
    spirit: '焰火',
    series: 'MAGMA',
    category: 'evolved',
    catLabel: '进化稀有',
    color: '#b32f24',
    accent: '#ff9659',
    type: '火系',
    dexNo: '006',
    rarity: 'rare',
    price: 240,
    packImg: './assets/packs/pack_12_yanhuo.webp',
    spiritImg: './assets/spirits/extra_sp_50.webp',
    desc: '进阶火系「焰火」主题卡包，炽烈金属质感包装。',
    spiritDesc: '火花的二阶进化形态，头顶角冠与炽热火焰披风展现出非凡的战斗潜能。',
    skillName: '炽焰旋风',
  },

  // Shelf 1 — Boss & Special Editions (100% matched to their 3D UE models!)
  {
    id: 'shiny_huoshen',
    name: '烈火战神典藏包',
    spirit: '烈火战神',
    series: 'GOLD UR',
    category: 'limited',
    catLabel: '炫彩节日',
    color: '#c98612',
    accent: '#fff0a6',
    type: '首领 · 火',
    dexNo: '007B',
    rarity: 'ultra',
    price: 580,
    packImg: './assets/packs/pack_13_shiny_huoshen.webp',
    spiritImg: './assets/spirits/extra_sp_58.webp',
    desc: '至尊流金「烈火战神」典藏卡包，必出黄金镭射 UR 超稀有闪卡！',
    spiritDesc: '火神超进化觉醒后的烈焰战神，全身笼罩熔岩炎甲与炽金火翼，战意滔天。',
    skillName: '魔焰瞬击',
  },
  {
    id: 'crown_cat',
    name: '叶冕魔力猫典藏包',
    spirit: '叶冕魔力猫',
    series: 'FOREST UR',
    category: 'limited',
    catLabel: '炫彩节日',
    color: '#137550',
    accent: '#a8ffcf',
    type: '首领 · 草',
    dexNo: '004B',
    rarity: 'ultra',
    price: 480,
    packImg: './assets/packs/pack_14_crown_cat.webp',
    spiritImg: './assets/spirits/extra_sp_42.webp',
    desc: '森之王冠「叶冕魔力猫」限定卡包，内含超稀有星光闪卡保底。',
    spiritDesc: '头戴森之王冠的魔力猫首领形态，举手间繁花盛放，蕴含无穷自然生机。',
    skillName: '森罗花舞',
  },
  {
    id: 'hat_miaomiao',
    name: '武斗酷猫典藏包',
    spirit: '武斗酷猫',
    series: 'MINT SP',
    category: 'limited',
    catLabel: '炫彩节日',
    color: '#1a9c8c',
    accent: '#9cf5ec',
    type: '草 · 武',
    dexNo: '004M',
    rarity: 'holo',
    price: 360,
    packImg: './assets/packs/pack_15_hat_miaomiao.webp',
    spiritImg: './assets/spirits/extra_sp_32.webp',
    desc: '疾风武者「武斗酷猫」特别典藏卡包，附高燃全息闪卡。',
    spiritDesc: '喵喵系超酷武斗分支形态，身手敏捷、招式凌厉，以疾风草刃制敌于瞬间。',
    skillName: '疾风裂空斩',
  },
  {
    id: 'hat_huohua',
    name: '迪莫星光卡包',
    spirit: '迪莫',
    series: 'STAR SP',
    category: 'limited',
    catLabel: '炫彩节日',
    color: '#d94262',
    accent: '#ffadc0',
    type: '光系',
    dexNo: '001',
    rarity: 'holo',
    price: 360,
    packImg: './assets/packs/pack_16_hat_huohua.webp',
    spiritImg: './assets/spirits/extra_sp_48.webp',
    desc: '洛克王国首席人气伙伴「迪莫」星光特别包，闪耀纯净光辉。',
    spiritDesc: '洛克王国最具代表性的光系伙伴精灵，温柔勇敢，胸前星徽闪耀着希望之光。',
    skillName: '光影斩杀',
  },
];

// Direct mapping from the 16 starter/featured pack IDs to their real 706-library { dir, asset }
// so featured hero cards load directly from /pet-files/ (local) or Cloudflare Worker B2 Vault (GitHub Pages)
// without ever needing the legacy assets/spirits_3d/ fallback directory!
const PACK_HERO_MODEL_MAP = {
  shuilanlan:    { dir: '008-水蓝蓝', asset: 'Wat_ShuiLanLan1_001' },
  huohua:        { dir: '005-火花',   asset: 'Fir_XiaoHuoMiao1_001' },
  miaomiao:      { dir: '002-喵喵',   asset: 'Gra_MiaoMiao1_001' },
  emoding:       { dir: '030-恶魔叮', asset: 'Dem_EMoDing1_001' },
  dimo_fire:     { dir: '001-迪莫',   asset: 'Fir_DiMo2_001' },
  dimo_water:    { dir: '001-迪莫',   asset: 'Wat_DiMo2_001' },
  shuiling:      { dir: '008-水蓝蓝', asset: 'Wat_ShuiLanLan3_001' },
  huoshen:       { dir: '005-火花',   asset: 'Fir_XiaoHuoMiao3_001' },
  molimao:       { dir: '002-喵喵',   asset: 'Gra_MiaoMiao3_001' },
  bobo:          { dir: '008-水蓝蓝', asset: 'Wat_ShuiLanLan2_001' },
  miaowu:        { dir: '002-喵喵',   asset: 'Gra_MiaoMiao2_001' },
  yanhuo:        { dir: '005-火花',   asset: 'Fir_XiaoHuoMiao2_001' },
  shiny_huoshen: { dir: '005-火花',   asset: 'Fir_XiaoHuoMiaoBo_001' },
  crown_cat:     { dir: '002-喵喵',   asset: 'Gra_MiaoMiaoBo_001' },
  hat_miaomiao:  { dir: '002-喵喵',   asset: 'Gra_MiaoMiao3_002' },
  hat_huohua:    { dir: '001-迪莫',   asset: 'Lig_DiMo1_001' },
};
for (const p of PACK_CATALOG) {
  const m = PACK_HERO_MODEL_MAP[p.id];
  if (m) {
    p.dir = m.dir;
    p.asset = m.asset;
  }
}

export function getPackById(id) {
  return PACK_CATALOG.find(p => p.id === id) || PACK_CATALOG[0];
}

// Full 706-model library indexed from 图像素材/
let allSpiritsList = [];
const allSpiritsMap = new Map();
let allSpiritsPromise = null;

export async function loadAllSpirits(assetsBase = './assets/') {
  if (allSpiritsPromise) return allSpiritsPromise;
  allSpiritsPromise = fetch(`${assetsBase}all_spirits_catalog.json?v=1`)
    .then(r => (r.ok ? r.json() : []))
    .then(list => {
      if (Array.isArray(list)) {
        allSpiritsList = list;
        allSpiritsMap.clear();
        for (const item of list) allSpiritsMap.set(item.id, item);
      }
      return allSpiritsList;
    })
    .catch(() => []);
  return allSpiritsPromise;
}

export function getAllSpiritsCount() {
  return allSpiritsList.length || PACK_CATALOG.length;
}

export function getSpiritById(id) {
  if (allSpiritsMap.has(id)) return allSpiritsMap.get(id);
  const p = PACK_CATALOG.find(x => x.id === id);
  return p || null;
}

// Probability-based Holographic Foil Finishes (No N/R/SR/UR rank labels!)
//   50%   basic         — 柔和反光
//   20%   cosmos-holo   — 星云视差闪
//   20%   radiant-holo (10%) / v-full-art (10%) — 钻石光栅 / 压纹满画
//    5%   shiny-vmax    — 冷银浮雕
//    5%   secret-rare (2.5%) / rainbow-holo (2.5%) — 黄金浮雕 / 彩虹幻彩
export const FOIL_EFFECTS = {
  basic:          { key: 'basic',        label: '柔和反光',   weight: 50,  rank: 1, cardClass: 'common' },
  'cosmos-holo':  { key: 'cosmos-holo',  label: '星云视差闪', weight: 20,  rank: 2, cardClass: 'rare'   },
  'radiant-holo': { key: 'radiant-holo', label: '钻石光栅',   weight: 10,  rank: 3, cardClass: 'rare'   },
  'v-full-art':   { key: 'v-full-art',   label: '压纹满画',   weight: 10,  rank: 3, cardClass: 'rare'   },
  'shiny-vmax':   { key: 'shiny-vmax',   label: '冷银浮雕',   weight: 5,   rank: 4, cardClass: 'ultra'  },
  'secret-rare':  { key: 'secret-rare',  label: '黄金浮雕',   weight: 2.5, rank: 5, cardClass: 'ultra'  },
  'rainbow-holo': { key: 'rainbow-holo', label: '彩虹幻彩',   weight: 2.5, rank: 5, cardClass: 'ultra'  },
};

export function getFoilMeta(key) {
  return FOIL_EFFECTS[key] || FOIL_EFFECTS.basic;
}

export function rollFoilEffect() {
  const r = Math.random() * 100;
  if (r < 50)   return FOIL_EFFECTS.basic;
  if (r < 70)   return FOIL_EFFECTS['cosmos-holo'];
  if (r < 80)   return FOIL_EFFECTS['radiant-holo'];
  if (r < 90)   return FOIL_EFFECTS['v-full-art'];
  if (r < 95)   return FOIL_EFFECTS['shiny-vmax'];
  if (r < 97.5) return FOIL_EFFECTS['secret-rare'];
  return FOIL_EFFECTS['rainbow-holo'];
}

// Build a 5-card booster draw: ALL 5 cards are randomly drawn from the FULL 706-spirit library.
// The pack's themed spirit is NOT guaranteed anymore; it only has a small bonus chance
// (PACK_HERO_BONUS_CHANCE) to replace one random slot, so every pack feels different!
// Each card independently rolls its holographic foil finish by the 50/20/20/5/5 probability table.
const PACK_HERO_BONUS_CHANCE = 0.10;

export function drawPackCards(packId) {
  const hero = getPackById(packId);
  const pool = allSpiritsList.length >= 8 ? allSpiritsList : PACK_CATALOG;

  // Pick 5 distinct random spirits (by spirit name) across the full library
  const picks = [];
  const usedNames = new Set();
  let guard = 0;
  while (picks.length < 5 && guard < 400 && pool.length > 0) {
    guard++;
    const cand = pool[Math.floor(Math.random() * pool.length)];
    if (!cand || usedNames.has(cand.spirit)) continue;
    usedNames.add(cand.spirit);
    picks.push(cand);
  }
  while (picks.length < 5) {
    picks.push(PACK_CATALOG[Math.floor(Math.random() * PACK_CATALOG.length)]);
  }

  // Small bonus chance: the pack's themed spirit replaces one random slot
  let heroSlot = -1;
  if (hero && Math.random() < PACK_HERO_BONUS_CHANCE) {
    heroSlot = Math.floor(Math.random() * 5);
    picks[heroSlot] = hero;
  }

  const withFoil = (item, featured = false) => {
    const f = rollFoilEffect();
    return {
      ...item,
      foil: f.key,
      foilLabel: f.label,
      tier: f.cardClass,
      label: f.label,
      featured,
    };
  };

  return picks.map((p, i) => withFoil(p, i === heroSlot));
}
