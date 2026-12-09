/**
 * 眼神 / 表情系统：`EC_Eye` / `EC_Mouth` 曲线、图集格号、网格脸卡号、morph 权重。
 *
 * 全部照参考项目：
 * - `exporter/FaceCurves.cs` —— 曲线怎么读、槽号怎么定
 * - `src/pet/persona.rs` —— 七格的名字、格号 ↔ 名字、`face_for_clip` 兜底表
 * - `src/pack.rs` —— `face_slot` 编号、`face_at` 阶梯查值、`MAX_FACE_SLOTS`
 *
 * ## 三个容易搞错的点
 *
 * 1. **眼和嘴是两条独立曲线**，逐帧、分槽。不能像旧实现那样「一个格号喂全部槽」——
 *    幽星光的 `Shock` 是眼第 3 格、嘴第 7 格。
 * 2. **曲线值 = 格号 × 100**，1..8。`1` 不是「默认那一格」，而是「用性格给的那张脸」。
 *    所以 `fromCard(1) === null`，调用方要退到用户选的那张。
 * 3. **网格脸（`M_P_Eyes_Mesh`）不偏 UV**，它是八张重叠的卡，顶点色 G 写着卡号
 *    （`floor(G × 10)`）。要按「这只真有哪些卡」退档，见 `resolveFaceCard`。
 */

/** 图集 2 列 × 4 行。 */
export const FACE_COLS = 2;
export const FACE_ROWS = 4;

/** 一个形态最多认几个脸槽（`pack::MAX_FACE_SLOTS`）。 */
export const MAX_FACE_SLOTS = 8;

/**
 * 格号 → 名字。**给用户挑的只有前七个**，第八格「晕眩」是战斗里的，
 * 桌宠没有哪段动作会用到，列出来只会让人点一个不属于这只宠物的眼神。
 */
export const EXPRESSIONS = [
  { name: "默认", cell: [0, 0] },
  { name: "微笑", cell: [1, 0] },
  { name: "惊讶", cell: [0, 1] },
  { name: "生气", cell: [1, 1] },
  { name: "困倦", cell: [0, 2] },
  { name: "哭哭", cell: [1, 2] },
  { name: "闭紧", cell: [0, 3] },
];

/** 第八格：螺旋眼。只在 `fromCard` 里认，不进挑选列表。 */
export const DIZZY = { name: "晕眩", cell: [1, 3] };

/** 槽号（定死，见 `pack::face_slot`）：0 眼、1 眼#1、2 嘴、3 嘴#1、4..7 Dynamic1..4。 */
export const SLOT_KEYS = ["eye", "eye_1", "mouth", "mouth_1", "dynamic1", "dynamic2", "dynamic3", "dynamic4"];

const SLOT_OF_KEY = Object.fromEntries(SLOT_KEYS.map((k, i) => [k, i]));

/** 格号（1..8）→ 单元坐标。`card = col + 2·row + 1`。 */
export function cellOfCard(card) {
  const c = Math.round(card);
  if (!(c >= 1 && c <= 8)) return [0, 0];
  return [(c - 1) % 2, Math.floor((c - 1) / 2)];
}

/** 单元坐标 → 格号。 */
export function cardOfCell(cell) {
  return cell[0] + cell[1] * 2 + 1;
}

/**
 * 格号 → 名字。**1 和越界都返回 null**，表示「用性格那张」。
 *
 * 目标名称从 GLB 或 dump.forms[].morph_targets 读取。
 */
export function fromCard(card) {
  const c = Math.round(card);
  if (!(c >= 1 && c <= 8)) return null;
  if (c === 1) return null;
  if (c === 8) return DIZZY;
  return EXPRESSIONS[c - 1];
}

/** 单元坐标 → 图集 UV 偏移（整格）。 */
export function uvOffsetOf(cell) {
  return [cell[0] / FACE_COLS, cell[1] / FACE_ROWS];
}

/* ------------------------------------------------------------------ */
/* 槽号：材质名后缀 + 同后缀里第几个                                    */
/* ------------------------------------------------------------------ */

/**
 * 材质名后缀 → 曲线族。`_Es` 眼、`_Mh` 嘴、`_Dynamic<n>` 各自一族
 * （全库有一个只写 `_Dynamic` 的，按 1 算）。别的后缀不是脸槽。
 */
export function faceKind(matName) {
  const name = String(matName || "").trimEnd();
  const i = name.lastIndexOf("_");
  if (i < 0) return null;
  const suffix = name.slice(i + 1).toLowerCase();
  if (!suffix) return null;
  if (suffix.startsWith("es") && /^\d*$/.test(suffix.slice(2))) return "eye";
  if (suffix.startsWith("mh") && /^\d*$/.test(suffix.slice(2))) return "mouth";
  if (suffix.startsWith("dynamic") && /^\d*$/.test(suffix.slice(7))) {
    return "dynamic" + (suffix.length > 7 ? suffix.slice(7) : "1");
  }
  return null;
}

/**
 * 给一组材质名算槽号。**顺序敏感**：同一后缀的第 k 个跟 `EC_Eye_k`
 * （游戏那边是按图层栈找的，cooked 包里读不到，所以按槽序数）。
 */
export function faceSlots(materialNames) {
  const seen = new Map();
  const out = new Map();
  for (const name of materialNames) {
    const kind = faceKind(name);
    if (!kind) continue;
    const ord = seen.get(kind) || 0;
    seen.set(kind, ord + 1);
    const key = ord === 0 ? kind : `${kind}_${ord}`;
    const slot = SLOT_OF_KEY[key];
    if (slot !== undefined) out.set(name, slot);
  }
  return out;
}

/** 槽号 → 曲线名（`eye_1` → `EC_Eye_1`）。 */
export function curveName(key) {
  const i = key.indexOf("_");
  const kind = i < 0 ? key : key.slice(0, i);
  const tail = i < 0 ? "" : key.slice(i);
  const name =
    kind === "eye" ? "Eye" : kind === "mouth" ? "Mouth" : kind[0].toUpperCase() + kind.slice(1);
  return `EC_${name}${tail}`;
}

/* ------------------------------------------------------------------ */
/* 曲线 → 每帧的格号                                                    */
/* ------------------------------------------------------------------ */

/**
 * 把一段动作的 `curves` 摊成 8 条槽的阶梯关键帧。
 *
 * dump 里的形态是 `{"EC_Eye": [[t, v], ...], ...}`（`t` 秒、`v` = 格号 × 100），
 * 与 `FaceCurves.Extract` 的输出等价（那边已经做过合并与补首帧）。
 * 返回 `[[ [t, card], ... ] × 8]`。
 */
export function tracksOfClip(clip) {
  const tracks = Array.from({ length: MAX_FACE_SLOTS }, () => []);
  const curves = (clip && clip.curves) || {};
  for (const [key, slot] of Object.entries(SLOT_OF_KEY)) {
    const raw = curves[curveName(key)];
    if (!Array.isArray(raw) || !raw.length) continue;
    for (const k of raw) {
      const t = Number(k[0]);
      const card = Math.min(8, Math.max(1, Math.round(Number(k[1]) / 100)));
      if (!Number.isFinite(t) || !Number.isFinite(card)) continue;
      tracks[slot].push([t, card]);
    }
  }
  return tracks;
}

/** 阶梯查值：返回 `time` 时刻生效的那一格；空曲线或第一帧之前返回 null。 */
export function faceAt(track, time) {
  let card = null;
  for (const [t, c] of track) {
    if (t > time) break;
    card = c;
  }
  return card;
}

/**
 * 这段动作自带的眼神 —— **只在包里没有任何曲线时用的兜底**。
 *
 * 表里每一档都是全库投票的结果（`persona.rs::face_for_clip`），不是按动作名猜的：
 * Fear 是第 7 格「闭紧」（76%）、CallOut 是「微笑」（48%）、Alert 是「生气」（40%）。
 */
export function faceForClip(clipName) {
  switch (clipName) {
    case "Anger":
      return "生气";
    case "Sad":
      return "哭哭";
    case "Fear":
      return "闭紧";
    case "Shock":
      return "惊讶";
    case "Happy":
    case "Relax":
    case "Show":
    case "CallOut":
      return "微笑";
    case "Alert":
      return "生气";
    case "SleepStart":
    case "SleepLoop":
    case "SleepStand":
    case "SleepEnd":
      return "困倦";
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ */
/* 网格脸：八张卡只画一张                                               */
/* ------------------------------------------------------------------ */

/**
 * 从几何的顶点色 G 读出「这只真有哪几张卡」。
 * 卡号 `floor(G × 10)`，八张卡是叠在同一处的独立几何，整张卡同色。
 */
export function availableCards(geometry) {
  const attr = geometry && geometry.getAttribute && geometry.getAttribute("color");
  if (!attr) return [];
  const set = new Set();
  for (let i = 0; i < attr.count; i++) {
    const g = attr.getY(i);
    const card = Math.floor(g * 10 + 0.5);
    if (card >= 1 && card <= 8) set.add(card);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * 想要的卡不在就退最近可用的（参考实现的 `util::resolve_face_card`）。
 *
 * 为什么必须退：网格脸族的「默认」不是 1 号卡 —— 觅觅蝠一/三阶压根没有 1 号卡，
 * 碎晶蝎与觅觅蝠二阶的 1 号卡只有十几个顶点（占位）。硬画 1 号会整片剔掉。
 */
export function resolveFaceCard(cards, want) {
  if (!cards || !cards.length) return want || 2;
  const w = Math.max(2, Math.round(want || 2)); // 1 号卡是眨眼/占位，默认落在 2
  let best = cards[0];
  let bestD = Infinity;
  for (const c of cards) {
    const d = Math.abs(c - w);
    if (d < bestD || (d === bestD && c > best)) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* morph 表情（blendshape）                                             */
/* ------------------------------------------------------------------ */

/**
 * 美术给八个形变目标起的名字：正/喜/惊/怒/睡/哀/收/晕。
 * 顺序与格号一一对应（格号 1 = 正，2 = 喜 … 8 = 晕），见 `persona.rs` 的注释。
 */
export const MORPH_NAMES = ["Zheng", "Xi", "Jing", "Nu", "Shui", "Ai", "Shou", "Yun"];

/**
 * 格号 → 每个形变目标的权重。
 *
 * 本地有 38 个形态包含 morph targets。运行时权重遵循 glTF 动画曲线；
 * 此辅助函数只供显式构造姿态使用，不覆盖动画。
 */
export function morphWeightsFor(card) {
  const out = new Array(MORPH_NAMES.length).fill(0);
  const c = Math.max(1, Math.min(8, Math.round(card || 1)));
  out[c - 1] = 1;
  return out;
}

/**
 * 网格 → 形变目标下标表。glTF 的 `extras.targetNames` 会落到
 * `mesh.morphTargetDictionary`，这里按名字取下标，认不出的跳过。
 */
export function morphIndexMap(mesh, targetNames = []) {
  const dict = { ...((mesh && mesh.morphTargetDictionary) || {}) };
  const count = mesh?.morphTargetInfluences?.length || 0;
  targetNames.forEach((name, i) => { if (i < count && typeof name === "string") dict[name] = i; });
  const map = new Array(MORPH_NAMES.length).fill(-1);
  MORPH_NAMES.forEach((name, i) => {
    if (typeof dict[name] === "number") map[i] = dict[name];
  });
  return map;
}
