/**
 * dump.json 语义层：把 UE 材质参数按参考项目 `exporter/Materials.cs` 的规则摊成
 * 每个材质一份的 uniform 值。
 *
 * 三条与旧实现的重要差别（都是照着源码改的）：
 *
 * 1. **标量的值在 `scalar` 字段，不在 `value`**。旧实现只读 `value`（恒为 null），于是
 *    `Rim Power` / `Opacity` / `Emitter Intensity` / `SpecPow*` 这些全是兜底值 —— 自发光、
 *    边缘光、逐 MatID 高光其实一直没真正生效过。
 * 2. **根材质的默认值在 `roots` 里，且是「名字 → 值」的字典**（实例上是 `{name, value}` 数组）。
 *    `FlowColor` / `FresnelExponent` / `StarStickTiling` / `UseNoiseUV0` 这些几乎没人覆盖，
 *    必须退到根默认，否则整层门都是关的。
 * 3. **父链与「根名字」参与判定**：`M_P_Object_Trans` 无条件把 base alpha 当不透明度、
 *    `Object_Fire` 才画火系两层、直接父是 `MI_P_Object_Trans_MatCap` 才有球内星。
 */

/* ------------------------------------------------------------------ */
/* 参数读取工具                                                        */
/* ------------------------------------------------------------------ */

/** 实例列表（`[{name, value, scalar, path}]`）→ Map。标量取 `scalar`，向量取 `value`。 */
function listToMap(list) {
  const out = new Map();
  if (!Array.isArray(list)) return out;
  for (const it of list) {
    if (!it) continue;
    const name = typeof it === "string" ? it : it.name;
    if (!name) continue;
    if (typeof it === "string") {
      out.set(name, true);
      continue;
    }
    // 标量：UE 导出的字段是 `scalar`；老格式可能放在 `value`
    let v = it.scalar;
    if (typeof v !== "number") v = typeof it.value === "number" ? it.value : it.value;
    out.set(name, v);
  }
  return out;
}

/** 根材质/根默认同样是字典，但值直接就是数字/数组。 */
function dictToMap(dict) {
  const out = new Map();
  if (!dict || typeof dict !== "object") return out;
  for (const [k, v] of Object.entries(dict)) out.set(k, v);
  return out;
}

function num(m, key) {
  const v = m.get(key);
  return typeof v === "number" ? v : null;
}

function vec3of(v, fb) {
  if (!Array.isArray(v) || v.length < 3) return fb;
  return [v[0], v[1], v[2]];
}

function texStem(path) {
  if (!path) return null;
  const file = String(path).split("/").pop() || "";
  const stem = file.split(".")[0];
  return stem || null;
}

/** 贴图槽位里可能同时挂 `_D` / `_ID` / `_M`，基色优先取 `_D`（圣火迪莫踩过）。 */
function pickStem(cands) {
  let best = null;
  for (const s of cands) {
    if (!s) continue;
    if (/_D$/.test(s)) return s;
    if (!best) best = s;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Dump                                                                */
/* ------------------------------------------------------------------ */

export class Dump {
  constructor(raw, form) {
    this.raw = raw || {};
    this.roots = raw.roots || {};
    this.forms = raw.forms || [];
    this.mats = new Map();
    this.rootName = null;
    this.setForm(form);
  }

  setForm(form) {
    let f = form;
    if (f && !f.materials && f.asset) f = this.forms.find((x) => x.asset === f.asset) || f;
    this.form = f || null;
    const src = (f && f.materials) || this.raw.materials || {};
    this.mats.clear();
    for (const [key, m] of Object.entries(src)) this.mats.set(m.name || key, m);
    // 记下每个材质走到的根（父链尽头那个不在本形态表里的名字）
    this._chains = new Map();
    return this;
  }

  has(name) {
    return this.mats.has(name);
  }

  /** 由近及远的父链（含自身），最多 12 层，末尾接上命中的根材质（若有）。 */
  chain(name) {
    if (this._chains.has(name)) return this._chains.get(name);
    const out = [];
    let cur = this.mats.get(name);
    let guard = 0;
    let root = null;
    while (cur && guard++ < 12) {
      out.push(cur);
      const p = cur.parent && cur.parent.name;
      if (!p) break;
      if (this.mats.has(p)) cur = this.mats.get(p);
      else {
        root = p;
        if (this.roots[p]) out.push(this.roots[p]);
        break;
      }
    }
    const res = { list: out, root };
    this._chains.set(name, res);
    return res;
  }

  /** 父链上的材质名（不含自身），用于「这一族」判定。 */
  parentNames(name) {
    return this.chain(name).list.slice(1).map((m) => m.name || "").filter(Boolean);
  }

  /** 直接父材质名。 */
  directParent(name) {
    const m = this.mats.get(name);
    return (m && m.parent && m.parent.name) || null;
  }

  /** 根材质名（父链尽头）。 */
  rootOf(name) {
    return this.chain(name).root;
  }

  /**
   * 混合模式：**逐层回溯，`BLEND_Opaque` 当「没写」**。
   *
   * UE 里 `BLEND_Opaque` 的枚举值就是 0，实例不勾 override 时读出来也是 0，跟「我没改」
   * 分不开。参考实现的 `Materials.cs` 为此专门兜了一层：
   *
   * > 实例没覆盖混合模式时，用根材质自己的。实例侧的 `BLEND_Opaque` 是 0，与「没写」
   * > 不可区分，所以直接挂在根材质上的材质会被一律当成不透明 —— 幽火的
   * > `M_Gho_XiaoYou_GhostFire` 就是这样，于是外层壳把里面那层小水滴整个盖住。
   *
   * 水蓝蓝的泡泡壳是同一个坑：叶子实例 `MI_Wat_ShuiLanLan1_001_Fx1` 写的是
   * `BLEND_Opaque`，而中间实例 `MI_ShuiLanLan_PP` 与根 `M_Wat_ShuiLanLan_PP` 都写着
   * `BLEND_Translucent` —— 只看叶子就会把泡泡画成实心白球。
   */
  blendMode(name) {
    for (const m of this.chain(name).list) {
      const b = m && m.blend_mode;
      if (b && b !== "BLEND_Opaque") return b;
    }
    return "BLEND_Opaque";
  }

  /** 双面：判据与 `blendMode` 同源（`TwoSided` 未勾 override 时同样读成 false）。 */
  twoSided(name) {
    for (const m of this.chain(name).list) {
      if (m && m.two_sided) return true;
    }
    return false;
  }

  /** 逐层查参数：实例链 → 根默认 → 兜底。 */
  _pick(name, kind, key, transform) {
    for (const m of this.chain(name).list) {
      if (m === this.roots[this.chain(name).root]) continue; // 根单独处理（字典形态）
      const map = listToMap(m[kind]);
      if (map.has(key)) {
        const v = transform(map.get(key));
        if (v !== null && v !== undefined) return v;
      }
    }
    // exporter MaterialInfo.RootScalar/RootVector: compiled shader defaults precede root defaults.
    const compiled = this.mats.get(name)?.shader_defaults?.[kind];
    if (compiled && Object.hasOwn(compiled, key)) {
      const v = transform(compiled[key]);
      if (v !== null && v !== undefined) return v;
    }
    const root = this.chain(name).root;
    const r = root && this.roots[root];
    if (r) {
      const map = dictToMap(r[kind]);
      if (map.has(key)) {
        const v = transform(map.get(key));
        if (v !== null && v !== undefined) return v;
      }
    }
    return null;
  }

  /** 标量：实例链 → 根默认 → 兜底。 */
  scalar(name, key, fb) {
    const v = this._pick(name, "scalars", key, (x) => (typeof x === "number" ? x : null));
    return v === null ? fb : v;
  }

  /** 只在实例链上查（不含根默认）——「美术显式设过没有」这类判据要用它。 */
  instScalar(name, key) {
    for (const m of this.chain(name).list) {
      const map = listToMap(m.scalars);
      const v = num(map, key);
      if (v !== null) return v;
    }
    return null;
  }

  /** 向量：实例链 → 根默认 → 兜底。返回长度 ≥ 3 的数组。 */
  vector(name, key, fb) {
    const v = this._pick(name, "vectors", key, (x) => (Array.isArray(x) && x.length >= 3 ? x : null));
    return v === null ? fb : v;
  }

  /** 只在实例链上查向量。 */
  instVector(name, key) {
    for (const m of this.chain(name).list) {
      const map = listToMap(m.vectors);
      const v = map.get(key);
      if (Array.isArray(v) && v.length >= 3) return v;
    }
    return null;
  }

  /** 静态开关（实例链 + 根）。缺省 = 关。 */
  hasSwitch(name, key) {
    for (const m of this.chain(name).list) {
      const map = listToMap(m.switches);
      if (map.has(key)) return map.get(key) === true || map.get(key) === 1;
    }
    return false;
  }

  /**
   * 贴图：按槽位优先顺序在实例链上找第一张。
   * 基色那一路有 `_D`/`_ID` 并存的情况，交给 `pickStem` 去选。
   */
  texture(name, ...slots) {
    const cands = [];
    for (const m of this.chain(name).list) {
      const list = Array.isArray(m.textures) ? m.textures : [];
      const bySlot = new Map();
      for (const t of list) {
        if (!t || !t.name || !t.path) continue;
        if (!bySlot.has(t.name)) bySlot.set(t.name, []);
        bySlot.get(t.name).push(texStem(t.path));
      }
      for (const slot of slots) {
        if (bySlot.has(slot)) {
          cands.push(...bySlot.get(slot));
          if (cands.length) return pickStem(cands);
        }
      }
      if (m.textures && !Array.isArray(m.textures)) {
        for (const slot of slots) {
          if (m.textures[slot]) return texStem(m.textures[slot]);
        }
      }
    }
    return null;
  }

  /** 这个形态的全部贴图清单（stem 集合），重建索引用不到，排查时有用。 */
  textureStems() {
    const set = new Set();
    for (const m of this.mats.values()) {
      for (const t of m.textures || []) if (t && t.path) set.add(texStem(t.path));
    }
    return set;
  }
}

/* ------------------------------------------------------------------ */
/* 材质语义                                                            */
/* ------------------------------------------------------------------ */

/** 描边五档色（`OutLineOtherColor` + 2..5），按 `MatID` 遮罩 alpha 挑。 */
export function outlineRamp(dump, name) {
  const keys = ["OutLineOtherColor", "OutLineOtherColor2", "OutLineOtherColor3", "OutLineOtherColor4", "OutLineOtherColor5"];
  const fallback = [0.014, 0.006, 0.036];
  return keys.map((k) => vec3of(dump.vector(name, k, null), fallback));
}

/**
 * 脸槽（`pack::face_slot` 的编号）：0 眼、1 眼#1、2 嘴、3 嘴#1、4..7 Dynamic1..4。
 * 判定照 `FaceCurves.KindOf`：材质名最后一段后缀是 `_Es` / `_Mh` / `_Dynamic<n>`，
 * 同后缀里第几个就是几号槽（同后缀最多 2~3 个）。
 */
export function faceKind(matName) {
  const name = String(matName || "").trimEnd();
  const i = name.lastIndexOf("_");
  if (i < 0) return null;
  const suffix = name.slice(i + 1).toLowerCase();
  if (!suffix) return null;
  if (suffix.startsWith("es") && /^\d*$/.test(suffix.slice(2))) return "eye";
  if (suffix.startsWith("mh") && /^\d*$/.test(suffix.slice(2))) return "mouth";
  if (suffix.startsWith("dynamic") && /^\d*$/.test(suffix.slice(7))) return "dynamic" + (suffix.length > 7 ? suffix.slice(7) : "1");
  return null;
}

const SLOT_OF_KEY = {
  eye: 0, eye_1: 1, mouth: 2, mouth_1: 3,
  dynamic1: 4, dynamic2: 5, dynamic3: 6, dynamic4: 7,
};

/**
 * 给形态里所有材质算一遍槽号。**顺序敏感**：同一后缀的第 k 个跟 `EC_Eye_k`。
 * `order` 是 glb 里材质槽的出现顺序（= 导出器的 mesh.Materials 顺序）。
 */
export function faceSlots(materialNames, faceCardsSet) {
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

/* ---- 小工具：与参考实现同名的取值规则 ---- */

/** `FirstVector(name) ?? RootVector(name) ?? fb`（实例链上找第一个）。 */
function firstVec(dump, mat, key, fb) {
  const v = dump.instVector(mat, key);
  if (v) return v;
  return dump.vector(mat, key, fb);
}

/** `FirstTexture(a, b, …)` 有就返回，否则 null（不参与判定时用）。 */
function firstTex(dump, mat, ...slots) {
  return dump.texture(mat, ...slots);
}

/**
 * 纯特效层的主色，照参考实现的 `FirstColor`：按名字顺序找**第一个非纯白**的那个。
 *
 * 为什么要跳过纯白：这些名字里靠前的往往是父材质留下的中性默认值。果冻的内胆
 * (`M_ShuiMu_ByIn`) 同时有 `MainColor = (1,1,1,1)` 与 `BaseColor = (0.117,0.283,0.054)`，
 * 按名字顺序取会拿到白色 ⇒ 内胆渲成一颗白球。全白才退回白色（至少形体在）。
 */
const EFFECT_TINT_NAMES = [
  "Color01", "MainColor", "OverAllColor", "InColor", "BaseColor", "BaseColor1",
  "Emitter Color", "FresnelColor", "PatternColor", "BackColor",
];

/**
 * 没有基色贴图时，**固有色从哪儿来**。
 *
 * 页面取不到基色就退成纯白，于是这些材质在画面上是一块死白 —— 也就是「本有的地方变白了」。
 * 根因不是贴图丢了（全库 0 张缺图，见 `tools/tex-audit.js`），而是这些材质**本来就没有
 * 基色贴图**，颜色写在颜色参数里。参考实现的 `Tint` 就是干这个的。
 *
 * 这里只用**语义明确是固有色**的那几个名字，比 `EFFECT_TINT_NAMES` 更窄：
 * `PatternColor` / `BackColor` / `FresnelColor` 是特效层自己的分层色（画精灵的花纹是
 * 近黑色、迪莫的 `FresnelColor` 是蓝），拿来当固有色会把整块染错。
 */
const ALBEDO_TINT_NAMES = ["BaseColor", "BaseColor1", "MainColor", "OverAllColor", "InColor", "Color01", "Emitter Color"];

function albedoTintOf(dump, mat) {
  let white = null;
  for (const key of ALBEDO_TINT_NAMES) {
    const v = dump.instVector(mat, key);
    if (!v) continue;
    if (v[0] < 0.99 || v[1] < 0.99 || v[2] < 0.99) return v;
    if (!white) white = v;
  }
  return white || [1, 1, 1, 1];
}

function effectTintOf(dump, mat) {
  let white = null;
  for (const key of EFFECT_TINT_NAMES) {
    // **只看实例链**（参考实现的 `Vectors` 就到根之前为止）。查根默认会取错：
    // `M_FX_Fire_Mat` 根上挂着通用 `FresnelColor`（0.087/0.353/1 的蓝），
    // 一旦退到根，迪莫的水形态那层就被染成蓝色。
    const v = dump.instVector(mat, key);
    if (!v) continue;
    if (v[0] < 0.99 || v[1] < 0.99 || v[2] < 0.99) return v;
    if (!white) white = v;
  }
  return white || [1, 1, 1, 1];
}

/**
 * 一个材质的全部 uniform。
 *
 * `ctx` 需要：
 * - `bounds`：该形态的包围盒尺寸（米，`[x,y,z]`），球内星要用
 * - `faceSlot`：脸槽号（没有就是 null）
 * - `meshFace`：是不是网格脸（`M_P_Eyes_Mesh`，八张卡只画一张）
 */
export function analyzeMaterial(dump, matName, ctx) {
  const o = ctx || {};
  const parents = dump.parentNames(matName);
  const parentChain = [matName, ...parents];
  const directParent = dump.directParent(matName);
  const blend = dump.blendMode ? dump.blendMode(matName) : ((dump.mats.get(matName) || {}).blend_mode || "BLEND_Opaque");
  const translucent = blend === "BLEND_Translucent" || blend === "BLEND_AlphaComposite";
  const twoSided = dump.twoSided ? dump.twoSided(matName) : false;

  const has = (s) => (s ? 1 : 0);
  const inChain = (s) => parents.some((p) => p.toLowerCase().includes(s.toLowerCase()));
  const exact = (s) => parents.some((p) => p.toLowerCase() === s.toLowerCase());

  const baseParam = firstTex(dump, matName, "BaseTex")
    ? "BaseTex"
    : firstTex(dump, matName, "EyeTex")
      ? "EyeTex"
      : firstTex(dump, matName, "Base Color")
        ? "Base Color"
        : firstTex(dump, matName, "BaseMap")
          ? "BaseMap"
          : null;
  const baseStem = baseParam ? firstTex(dump, matName, baseParam) : null;

  const isFacePatch = baseParam === "EyeTex";
  // **没有基色贴图 = 没有「alpha 当不透明度」这回事**：那条路会把白色常量图的 alpha(=1)
  // 当成不透明度，于是玻璃壳（罗达械手里那几颗球 `M_FairyBall_BallFront`，`Opacity` 根默认
  // 是 0）被画成实心白球。参考实现对此的原话是「兜 1 就把玻璃壳画成了实心：沙漏成了一坨白」。
  // 这些材质改走 `Opacity` 标量（见 shader 的玻璃分支 `alpha = uStar.w`）。
  const alphaOpacity = !!baseStem
    && (dump.hasSwitch(matName, "Opacity or OpacityMask") || inChain("Object_Trans"));
  const cutout = isFacePatch;

  // ── 纯特效层（`95-effect.wgsl::fs_effect`）───────────────────────────
  // 材质根名是**宠物定制**的一套，不在 `M_P_Object*` 体系里，**没有基色贴图**，
  // 固有色全是 shader 用颜色参数算的。参考实现的原话：
  //
  // > 纯特效层(火焰 / 水壳 / 光晕)：材质里没有 BaseTex/EyeTex，固有色是 shader 算的。
  // > 火花 `M_FX_Fire_Mat` 给 Color01=(6,0.8,0)(R>1 的 HDR 橙，说明是加色)+ Mask/Noise + 流速;
  // > 水蓝蓝 `M_Wat_ShuiLanLan_PP` 给 MainColor 浅蓝 + Opacity=0.8 + MatCap(当遮罩用)。
  //
  // 判据只认**已验证过的那两族**，不按「没有基色贴图」一刀切 —— 全库 6850 份材质里有
  // 704 份没有基色（`M_P_Eyes` 那类父材质就在里面），一刀切会把它们全变成特效层。
  // 别的定制族（幽火 `M_Gho_XiaoYou_GhostFire`、假流体 `M_P_FakeFulid`、
  // 背板 `M_P_BackRenderEmissive`）各有各的分支，还没验，不能一律当特效层。
  //
  // 不接的代价就是「本有的地方变白了」：
  // - 水蓝蓝的泡泡壳带着 `_By_D` 基色贴图走本体那条路，alpha 恒 1 ⇒ 一只实心白球把身体盖住；
  // - 火花的火焰壳（发冠 + 两只拳头上的火）**压根没有基色贴图**，取不到图就退成
  //   `solidTexture([1,1,1])` 的纯白 ⇒ 实心上白，一坨白塑像（这次反馈的就是它）。
  const rootName = (dump.rootOf && dump.rootOf(matName)) || "";
  const isEffect = /^M_(Wat_ShuiLanLan_PP|FX_Fire_Mat)$/i.test(rootName);
  // 遮罩槽顺序照抄参考实现的 `MaskTexture`：`Mask` 在前、`MatCap` 在后。
  // 水蓝蓝实例链的 `MatCap` 是 Matcap18_1；按 fs_effect 只用其 alpha 做遮罩，
  // 火花根上是 `Mask`（`T_Mask_Cxy_02` / `T_Mask_CZ_013`，火焰的形状）。
  const EFFECT_MASK_SLOTS = ["FuildMask", "Mask", "MaskTex", "BaseMap", "Base Color", "MatCap", "MatCapTex"];
  const effectMaskSlot = isEffect
    ? EFFECT_MASK_SLOTS.find((s) => firstTex(dump, matName, s)) || null
    : null;
  const effectMaskStem = effectMaskSlot ? firstTex(dump, matName, effectMaskSlot) : null;
  // 遮罩是球面反射查找表（MatCap）时必须按**视空间法线**采样，不是网格 UV。
  const effectMaskMatcap = effectMaskSlot === "MatCap" || effectMaskSlot === "MatCapTex";
  const effectNoiseStem = isEffect ? firstTex(dump, matName, "Noise", "NoiseTex", "Flow") : null;

  // 固有色：按参考实现的 `Tint` 顺序挑**第一个非纯白**的颜色参数。
  // 火花的火焰是 `Color01`（一阶 (6, 0.8, 0)、三阶 (10, 2.49, 0) 的 HDR 橙）；
  // 水蓝蓝是 `MainColor`（0.19/0.65/1.0 的浅蓝；二阶 0.18/0.68/0.90）。
  // **不能取 `Color1`** —— 那是水蓝蓝 caustics 那层的色，和这一层用的不是同一个参数。
  const effectTint = isEffect
    ? effectTintOf(dump, matName)
    : [0, 0, 0, 0];
  // 加色 = 主色任一通道 > 1（HDR）。这是参考实现的判据，**不是看混合模式** ——
  // 火花的 `_Fx` 写的是 `BLEND_Translucent`，靠混合模式根本分不出它要加色。
  const effectAdditive = effectTint[0] > 1 || effectTint[1] > 1 || effectTint[2] > 1;
  // `glow` 取 `Glow Intensity`，**只在实例链上找、找不到就 1**（`Scalar` 不查根默认）。
  // 这里必须照抄：`M_FX_Fire_Mat` 根默认写着 `Glow Intensity = 0`，那是「这个通用根不发光」，
  // 查根默认会把整团火焰乘成 0 —— 什么都不画。
  const effectGlow = isEffect ? (dump.instScalar(matName, "Glow Intensity") ?? 1) : 1;
  // `[Opacity, Glow, 加色, 有没有噪声贴图]` —— 逐位对应参考实现的 `MaterialUniform.params`
  // （`gpu.rs` 里写的是 `[opacity, glow, has(additive), has(effect.noise)]`）。
  // 第四位**不是**「这层是特效层吗」：参考实现靠**换一条管线 + 换一个片元入口**来区分，
  // 没有这个开关；把两件事挤进一位的结果是「没噪声的加色层」被判成非特效层。
  const effectParams = isEffect
    ? [dump.scalar(matName, "Opacity", 1), effectGlow, effectAdditive ? 1 : 0, effectNoiseStem ? 1 : 0]
    : [0, 0, 0, 0];
  // 第四位是「遮罩按视空间法线（MatCap UV）采吗」—— 参考实现就是这么用那张图的。
  const effectShape = [effectTint[0], effectTint[1], effectTint[2], effectMaskMatcap ? 1 : 0];

  // 噪声卷动：**平铺就是参考实现 `Materials.cs::Flow` 的那四个标量**
  // `[Flow_U_Speed, Flow_V_Speed, Flow_U_Tiling, Flow_V_Tiling]`（平铺默认 1）。
  //
  // 火焰族实例会写全四个（火花 0.1/1/3/0.8、三阶 0.1/1/2.5/0.5）；水壳族一个都不写
  // ⇒ 走默认的 1×1，整张噪声铺满壳面。**平铺这一条是上一版最大的错**：
  // 曾经拿根上的 `FlowUVScale = 150` 当平铺，把 256px 的细胞噪声压成一层细密颗粒，
  // 于是壳上永远是一片白噪点、看不见实机那种拳头大的圆斑水膜。
  // `FlowUVScale` 是 `M_Wat_ShuiLanLan_PP` 上另一个用途的参数，跟噪声平铺无关。
  //
  // 与参考 Effect::Flow 一致：只读实例链，不从 SpeedR 或根默认猜测速度。
  const effectFlow = [
    (dump.instScalar(matName, "Flow_U_Speed") ?? 0), (dump.instScalar(matName, "Flow_V_Speed") ?? 0),
    (dump.instScalar(matName, "Flow_U_Tiling") ?? 1), (dump.instScalar(matName, "Flow_V_Tiling") ?? 1),
  ];

  // ── 星点层 ────────────────────────────────────────────────────────
  // 「假半透」族：`..._FakeTrans*`，用 NoiseTex + HDR Color02，走相机空间坐标。
  const fakeTrans = inChain("FakeTrans");
  const useNoiseUv0 = dump.scalar(matName, "UseNoiseUV0", 1);
  const transStarGate = !inChain("Object_Trans") || dump.scalar(matName, "RampID", 0) >= 0.4;
  // 星贴层的门：半透族要 `RampID >= 0.4`；不透明族靠「美术显式设了向量 StarStickTiling」
  const starStem =
    !transStarGate ? null
      : dump.instVector(matName, "StarStickTiling") ? firstTex(dump, matName, "StarStickTex", "ShinyStarTex", "StarTex")
        : fakeTrans ? firstTex(dump, matName, "NoiseTex", "Noise")
          : null;

  // 平铺：标量优先，其次向量，其次根默认（Materials.cs StarTiling）
  const tilingScalar = dump.instScalar(matName, "StarStickTiling");
  const tilingVec = dump.instVector(matName, "StarStickTiling");
  const tilingRoot = dump.scalar(matName, "StarStickTiling", 0);
  let starTiling = [1, 1];
  if (tilingScalar && tilingScalar > 0) starTiling = [tilingScalar, tilingScalar];
  else if (tilingVec && tilingVec[0] > 0) starTiling = [tilingVec[0], tilingVec[1]];
  else if (tilingRoot > 0) starTiling = [tilingRoot, tilingRoot];
  else if (fakeTrans) {
    const nt = dump.instVector(matName, "NoiseTilingSpeed");
    if (nt && nt[0] > 0) starTiling = [nt[0], nt[1]];
  }

  // 星点着色：假半透族用 HDR 的 Color02（**不归一化**，强度 0.05 是配着它用的）
  const starColorVec = firstVec(dump, matName, "StarColor", null) || firstVec(dump, matName, "StarStickColor", null);
  const color02 = fakeTrans ? firstVec(dump, matName, "Color02", null) : null;
  const starColor = starColorVec || color02 || null;

  // ── 卷动色带 / 加性流动层 ──────────────────────────────────────────
  const flowSpeed = [(dump.instScalar(matName, "Flow_U_Speed") ?? 0), (dump.instScalar(matName, "Flow_V_Speed") ?? 0)];
  const flowTexSlot = firstTex(dump, matName, "FlowTexture");
  const flowBandOn =
    (inChain("XingGuang_UVFlow") || dump.hasSwitch(matName, "是否需要BaseColor流动")) &&
    (flowSpeed[0] !== 0 || flowSpeed[1] !== 0);
  const flowBandTex = flowBandOn ? flowTexSlot : null;
  // 加性流动层：根图 M_P_Object 的公共件，实例自己给了 FlowTexture 且不是色带那一支
  const isObjectRoot = exact("M_P_Object");
  const uvFlowTex = isObjectRoot && !flowBandOn ? flowTexSlot : null;

  const flowColor = firstVec(dump, matName, "FlowColor", [1, 1, 1, 0]);
  const uvFlowColor = [flowColor[0], flowColor[1], flowColor[2], dump.scalar(matName, "FlowInt", 1)];
  const uvFlowShape = [
    dump.scalar(matName, "FlowPower", 1),
    dump.scalar(matName, "InverVertexColor", 0),
    dump.scalar(matName, "Inv Or Not", 0),
    dump.scalar(matName, "OpenRadialUV", 0),
  ];
  const uvFlowRadial = [
    dump.scalar(matName, "RadialCenterOffsetX", 0.5),
    dump.scalar(matName, "RadialCenterOffsetY", 0.5),
    Math.min(Math.max(dump.scalar(matName, "UV Number", 0), 0), 1),
    Object.values(dump.form?.textures || {}).some(t =>
      t.file?.split("/").pop() === uvFlowTex + ".png" && t.srgb) ? 1 : 0,
  ];

  // ── 菲涅尔发光 ────────────────────────────────────────────────────
  const fresnelIntensity = dump.scalar(matName, "FresnelIntensity", 0);
  const fresnelOn = isObjectRoot && fresnelIntensity > 0;
  const fresnelColor = firstVec(dump, matName, "FresnelColor", [1, 1, 1, 0]);
  const fresnel = fresnelOn ? [fresnelColor[0], fresnelColor[1], fresnelColor[2], fresnelIntensity] : [0, 0, 0, 0];
  const fresnelShape = [
    dump.scalar(matName, "FresnelExponent", 8),
    dump.scalar(matName, "FresnelBoost", 20),
    dump.scalar(matName, "FresnelBaseMin", 0.4),
    dump.scalar(matName, "FresnelSoftTohard", 1),
  ];
  const hardCol = firstVec(dump, matName, "HardLineCol", [1, 1, 1, 1]);
  const fresnelHard = [hardCol[0], hardCol[1], hardCol[2], dump.scalar(matName, "HardLineColMul", 1)];

  // ── 火系两层 ──────────────────────────────────────────────────────
  const isFire = inChain("Object_Fire");
  const fire1 = [...vec3of(firstVec(dump, matName, "Color1", [1, 1, 1, 1]), [1, 1, 1]), dump.scalar(matName, "FresnelPower", 1)];
  const fire2 = [...vec3of(firstVec(dump, matName, "Color2", [1, 1, 1, 1]), [1, 1, 1]), dump.scalar(matName, "FresnelInt", 1)];
  const fire3 = [...vec3of(firstVec(dump, matName, "Color", [1, 1, 1, 1]), [1, 1, 1]), dump.scalar(matName, "Int", 0)];
  const fire4 = [...vec3of(firstVec(dump, matName, "Color02", [1, 1, 1, 1]), [1, 1, 1]), dump.scalar(matName, "UseVertexColorG", 0)];
  const fireShape = [
    dump.scalar(matName, "Range", 0),
    dump.scalar(matName, "Soft", 0.5),
    dump.scalar(matName, "Use Opacity as Mask", 0),
    isFire ? 1 : 0,
  ];

  // ── 球内星（玻璃族子集）──────────────────────────────────────────
  const interiorOn = directParent === "MI_P_Object_Trans_MatCap";
  const crossStar = firstVec(dump, matName, "CrossStarColor", null) || firstVec(dump, matName, "StarColor", null);
  const interior = [
    dump.scalar(matName, "GlobalRefraction", 1),
    dump.scalar(matName, "GlobalDepth", 0),
    dump.scalar(matName, "FlickerSpeed", 0.3),
    interiorOn ? 1 : 0,
  ];
  const interiorColor = [
    crossStar ? crossStar[0] : 0.5, crossStar ? crossStar[1] : 0.1, crossStar ? crossStar[2] : 0.8,
    dump.scalar(matName, "FlickerPower", 5),
  ];

  // ── 玻璃族 / MatCap ───────────────────────────────────────────────
  const matcapOn = dump.hasSwitch(matName, "是否使用MatCap");
  const matcapStem = matcapOn ? firstTex(dump, matName, "MatCap", "MatCapTex") : null;
  const matcapColor = firstVec(dump, matName, "MatCapColor", [1, 1, 1, 1]);
  const rimLight = firstVec(dump, matName, "Rim LightColor", null) || firstVec(dump, matName, "RimLightColor", null) || firstVec(dump, matName, "FresnelColor", [1, 1, 1, 1]);
  const rimIntensity = dump.instScalar(matName, "Rim Intensity") ?? dump.instScalar(matName, "RimIntensity") ?? 0;
  const rimPower = dump.scalar(matName, "Rim Power", dump.scalar(matName, "RimPower", 0.4));
  const rimSoft = dump.scalar(matName, "Rim Soft Edge", 0.5);

  // 自发光：水体链里 `Emitter Intensity` 是别的东西，这一支不收（照 Materials.cs）
  const isWater = inChain("Water");
  const emissiveInt = isWater ? 1 : dump.scalar(matName, "Emitter Intensity", 0);
  const emissiveColor = firstVec(dump, matName, "Emitter Color", [1, 1, 1, 1]);

  // ── 逐 MatID 高光 ─────────────────────────────────────────────────
  const specSlots = [2, 3, 4, 5].map((n) => [
    dump.scalar(matName, `SpecPow${n}`, 1),
    dump.scalar(matName, `SpecIntensity${n}`, 0),
    dump.scalar(matName, `SpecRadius${n}`, 0.5),
  ]);
  const specOn = specSlots.some((s) => s[1] !== 0);
  const specColor = firstVec(dump, matName, "SpecColor", [1, 1, 1, 0]);

  // ── 幻星族那两颗球的菲涅尔换色（借 family0..3 / family6.y）──────────
  // 字段定义照 `exporter/MaterialFamilies.cs` 的 `XingGuangColor / Tint02 / Alpha / Shape`：
  // 判据是 `ParentChain.Any(p => p.Contains("XingGuang_Fresnel"))`（含自身）。
  const xingOn = [matName, ...parents].some((p) => p.toLowerCase().includes("xingguang_fresnel"));
  const xingColor = firstVec(dump, matName, "Color", [1, 1, 1, 1]);
  const xingColor02 = firstVec(dump, matName, "Color02", [1, 1, 1, 1]);
  const family0 = xingOn
    ? [xingColor[0], xingColor[1], xingColor[2], dump.scalar(matName, "Int", 1)]
    : [0, 0, 0, 0];
  const family1 = xingOn
    ? [xingColor02[0], xingColor02[1], xingColor02[2], dump.scalar(matName, "OpenEmissiveBlend", 0)]
    : [0, 0, 0, 0];
  // [Range, Soft, UseVertexColorG, BottomLayer Opaciy or TopLayer Opacity]
  const family2 = xingOn
    ? [
      dump.scalar(matName, "Range", 15),
      dump.scalar(matName, "Soft", 0.5),
      dump.scalar(matName, "UseVertexColorG", 0),
      dump.scalar(matName, "BottomLayer Opaciy or TopLayer Opacity", 1),
    ]
    : [0, 0, 0, 0];
  // [OpenOpacityAdd, UseOpacityMask, InversionMask, ForceUseDefOpacity]
  const family3 = xingOn
    ? [
      dump.scalar(matName, "OpenOpacityAdd", 0),
      dump.scalar(matName, "UseOpacityMask", 0),
      dump.scalar(matName, "InversionMask", 0),
      dump.scalar(matName, "ForceUseDefOpacity", 0),
    ]
    : [0, 0, 0, 0];

  // ── 水体预设（`ML_P_StylizedWater` 图层）────────────────────────────
  // 判据照 `exporter/Materials.cs::IsWater`：父链里有 "Water"（水蓝蓝 `_Fx` 的父
  // `MI_P_Object_Water_NoMetal`）。**不能按名字判** —— 一阶的 `_Fx` 是泡泡壳、
  // 二阶的 `_Fx` 才是水体，两只的 `_Fx`/`_Fx1` 是反的。
  //
  // 六个参数槽照 `40-layers.wgsl::water_layer` 的 `family0..5` 一一对应：
  //   family0 = Color1(+a = `Emitter Intensity`，这一族里它是这一层的增益，不是自发光)
  //   family1 = Color2
  //   family2 = Main Color(+a = 焦散贴图是不是 sRGB 资源)
  //   family3 = 焦散那一路的 [u平铺, v平铺, u速度, v速度]
  //   family4 = 扰动那一路的 [u平铺, v平铺, u速度, v速度]（**和焦散那组不是同一组**）
  //   family5 = [CausticsInt, FlowDistort, FresnelInt, FresnelPower]（后两个名字是反的）
  //
  // 兜底值取自 cooked shader 的参数默认表（`PROBE_SHADER_DETAILS`），不是随手填的：
  // 这一族的参数来自材质**图层**，`RootDefaults` 里根本没有，实例又只覆盖一部分。
  // 参数来源就是这层材质自己。判据只有「父链里有 Water」这一条（照 `Materials.cs::IsWater`），
  // 全库命中 008-水蓝蓝的 `_Fx`（每形态 1 个）与 244-翡翠水母的 `_Fx`。
  //
  // 曾经把水带（`_By`，父链是 `MI_P_Object_UVFlow_WPO_NoMetal`）也接进这一族，
  // 想在带子上画焦散 —— 那是**误判**：焦散本来就长在身体上，带子上那层白色渐变走的是
  // `uv_flow_layer`（见 README 4.10.3），两套机制不要混。
  const waterSrc = isWater ? matName : null;
  const waterColor1 = waterSrc ? firstVec(dump, waterSrc, "Color1", [0, 0, 0, 0]) : [0, 0, 0, 0];
  const waterColor2 = waterSrc ? firstVec(dump, waterSrc, "Color2", [0, 0, 0, 0]) : [0, 0, 0, 0];
  const waterMain = waterSrc ? firstVec(dump, waterSrc, "Main Color", [0, 0, 0, 0]) : [0, 0, 0, 0];
  // 0 = 不是水系、1 = 水体预设（`_Fx`，父链含 Water）
  const waterOn = isWater ? 1 : 0;
  // 焦散贴图有**自己的槽**。以前借 `uFlowTex`，而那个槽对有基色的材质绑的是色带图、
  // 没有色带就绑黑图 ⇒ c1/c2 恒 0，整层画不出来（`T_Wat_ShuiLanLan1_001_Fx_D` 就是它）。
  //
  // 槽名核实（曾误判这里取不到图）：水体网格实例（`MI_Wat_*_Fx1` 一阶 / `MI_Wat_*_Fx`
  // 二阶起）**自己就挂着 `Noise` 槽** → `T_Wat_*_Fx_D`，绑定一直是通的。
  // 全库 10 份水体材质里没有 `Noise` 槽的 5 份全是链中间层 `MI_P_Object_Water_NoMetal`
  // 本身（不落网格），所以不需要任何兜底 —— 别给这里加 `Flow` 兜底（PP 壳根上的
  // `Flow → T_Noise_BJ_006` 属于泡泡壳链，且色带家族的 `Flow` 是真色带图，会绑错）。
  const waterCausticsStem = waterSrc ? firstTex(dump, waterSrc, "Noise", "NoiseTex") : null;
  const waterFamily3 = waterSrc
    ? [
      dump.scalar(waterSrc, "U_Tiling_Caustics", 1),
      dump.scalar(waterSrc, "V_Tiling_Caustics", 0.8),
      dump.scalar(waterSrc, "U_Speed_Caustics", 0.1),
      dump.scalar(waterSrc, "V_Speed_Caustics", -0.5),
    ]
    : [0, 0, 0, 0];
  const waterFamily4 = waterSrc
    ? [
      dump.scalar(waterSrc, "U_Tiling_Flow", 1),
      dump.scalar(waterSrc, "V_Tiling_Flow", 0.8),
      dump.scalar(waterSrc, "U_Speed_Flow", 0.1),
      dump.scalar(waterSrc, "V_Speed_Flow", -0.5),
    ]
    : [0, 0, 0, 0];
  const waterFamily5 = waterSrc
    ? [
      dump.scalar(waterSrc, "CausticsInt", 1),
      dump.scalar(waterSrc, "FlowDistort", 0.2),
      dump.scalar(waterSrc, "FresnelInt", 1),
      dump.scalar(waterSrc, "FresnelPower", 1.771117),
    ]
    : [0, 0, 0, 0];

  // ── 脸 ────────────────────────────────────────────────────────────
  let faceFlags = 0;
  if (o.meshFace) faceFlags = 2;
  else if (o.faceSlot !== null && o.faceSlot !== undefined) faceFlags = 10 + o.faceSlot;
  // 网格脸才做剔除；图集脸没有卡号，顶点色 G 里没有它
  const faceCards = !!o.meshFace;

  // `normal_map = [has(MaskTex), 1.0, 0, 0]`：有这张图才做法线图、才有 MatID
  const maskStem = baseStem ? firstTex(dump, matName, "MaskTex", "Mask") : null;

  return {
    name: matName,
    blend,
    translucent,
    // 没有基色贴图时的固有色（页面拿它做成 1×1 常量图，别再用纯白 —— 见 `albedoTintOf`）
    albedo: baseStem ? [1, 1, 1] : albedoTintOf(dump, matName).slice(0, 3),
    stems: {
      base: baseStem,
      mask: maskStem,
      matcap: matcapStem,
      star: starStem,
      effectMask: effectMaskStem,
      effectNoise: effectNoiseStem,
      interior: interiorOn ? (dump.roots["MI_P_Object_Trans_MatCap"]?.textures?.StarTex ? texStem(dump.roots["MI_P_Object_Trans_MatCap"].textures.StarTex) : "T_EMeng003") : null,
      flowBand: flowBandTex,
      // 水体焦散**独占一个槽**（`uCauTex`）。借 `flowBand`/`uFlowTex` 会拿到色带图或黑图。
      water: waterCausticsStem,
      uvFlow: uvFlowTex,
      outlineId: firstTex(dump, matName, "MaskTex", "Mask"),
    },
    fx: inChain("Object_Trans") || true, // 供外部按名字再判
    uniforms: {
      uParams: [has(cutout), 0, has(alphaOpacity), has(fakeTrans)],   // .y = LINE_BOOST，实测 0
      uFlags: [faceFlags, has(translucent), has(starStem), has(matcapStem)],
      uStar: [starTiling[0], starTiling[1], rimIntensity, dump.scalar(matName, "Opacity", 1)],
      uStarColor: [starColor ? starColor[0] : 0, starColor ? starColor[1] : 0, starColor ? starColor[2] : 0, dump.scalar(matName, "Stick_Intensity", 1.5)],
      uMatcapColor: [matcapColor[0], matcapColor[1], matcapColor[2], 1],
      uEmissive: [emissiveColor[0], emissiveColor[1], emissiveColor[2], emissiveInt],
      uRimColor: [rimLight[0], rimLight[1], rimLight[2], 0],
      uExtra: [rimPower, flowBandOn ? dump.scalar(matName, "FlowPower", 1) : 0, rimSoft, has(flowBandOn)],
      uFlow: [flowSpeed[0], flowSpeed[1], (dump.instScalar(matName, "Flow_U_Tiling") ?? 1), (dump.instScalar(matName, "Flow_V_Tiling") ?? 1)],
      uMaskId: [
        dump.scalar(matName, "MaskID Min", 0),
        dump.scalar(matName, "MaskID Max", 1),
        has(flowBandOn || uvFlowTex),
        0,
      ],
      uNoiseUv: [
        dump.scalar(matName, "Mat_NoiseSpeedX", 0),
        dump.scalar(matName, "Mat_NoiseSpeedY", 0),
        dump.scalar(matName, "Mat_NoiseIntensity", 1),
        useNoiseUv0,
      ],
      uInterior: interior,
      uInteriorColor: interiorColor,
      uUvFlowColor: uvFlowColor,
      uUvFlowShape: uvFlowShape,
      uUvFlowRadial: uvFlowRadial,
      uFresnel: fresnel,
      uFresnelShape: fresnelShape,
      uFresnelHard: fresnelHard,
      uFire1: fire1,
      uFire2: fire2,
      uFire3: fire3,
      uFire4: fire4,
      uFireShape: fireShape,
      // 水体族与幻星族共用 `uFamily0..3`，两族**互斥**（水体的父链里没有
      // `XingGuang_Fresnel`），所以按判据二选一，不是叠加。
      uFamily0: waterOn ? [waterColor1[0], waterColor1[1], waterColor1[2], dump.scalar(waterSrc, "Emitter Intensity", 1)] : family0,
      uFamily1: waterOn ? waterColor2 : family1,
      // `Main Color` 的 a 让给「焦散贴图是不是 sRGB 资源」——这一族的 caustics 实测是 sRGB，
      // 而运行时统一按 `Rgba8Unorm` 上传、没有硬件解码那一步；不解码整层强 9 倍。
      uFamily2: waterOn ? [waterMain[0], waterMain[1], waterMain[2], 1] : family2,
      uFamily3: waterOn ? waterFamily3 : family3,
      uFamily4: waterFamily4,
      uFamily5: waterFamily5,
      // `.x` = 水体开、`.y` = 幻星开（`.x` 让给水体了，所以幻星只能借 `.y`）
      uFamily6: [waterOn, xingOn ? 1 : 0, 0, 0],
      uSpecColor: [specColor[0], specColor[1], specColor[2], has(specOn)],
      uSpecSlots: specSlots.map((s) => [s[0], s[1], s[2], 0]),
      uTint: [1, 1, 1, 1],
      uEffect: effectParams,
      uEffectShape: effectShape,
      uEffectFlow: effectFlow,
      uEffectOn: isEffect ? 1 : 0,
    },
    hasMask: !!maskStem,
    faceCards,
    glass: translucent,
    isEffect,
    twoSided,
    isFacePatch,
  };
}
