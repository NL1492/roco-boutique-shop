/**
 * 炫彩（游戏里 `MDT_GLASS`）的语义层：判据、参数兜底、uniform 打包。
 *
 * 一切的权威来源是 `src/pet/glassy.rs` + `src/pet/gpu.rs::glassy_uniform`，
 * 着色公式在 `src/pet/shader/70-glassy.wgsl`。这里只做 JS 侧的等价搬用：
 *
 * - **判据**（`isGlassyTarget`）：只刷后缀 `_by` / `_by0..by9` 的材质，且父链里要有
 *   `M_P_Object`。与 `exporter/Materials.cs::IsGlassyTarget` 是同一条。
 * - **参数**：材质实例 → 根材质 `M_P_Object` 的 `CachedExpressionData` 默认值 →
 *   硬兜底（`ROOT_PARAMS`）。这 11 个数在 dump 的 `roots["M_P_Object"].scalars` 里就有。
 * - **增益**：`GreenChannel.w` 是 `(BaseColorDetail + 1) × FlowColorIntensity`（根默认
 *   1.62），**不是** `StarIntensity`(=10)。接错那个会把整只推到过曝白。
 */

import { COLORS, PARTICLES, HIDDEN } from "./glassy_table.js";
import { hasShared } from "./glassy_assets.js";

/** 根材质 `M_P_Object` 的标量默认值（`glassy.rs` 的 `ROOT_PARAMS`）。 */
export const ROOT_PARAMS = {
  globalRefraction: 2.0,
  globalDepth: 30.0,
  flowX: 0.0,
  flowY: 0.1,
  mainTexTiling: 1.5,
  normalEffectAmount: 0.1,
  baseColorDetail: 0.35,
  flowColorIntensity: 1.2,
  starTiling: 0.4,
  starDensity: 8.0,
  starIntensity: 1.0,
};

/** 根材质 `StarStickTiling` 默认 4 —— 粒子按 `uv0 × 这个数` 采样，逐材质会覆盖。 */
export const ROOT_STAR_TILING = 4.0;

/** 常规炫彩的星贴四段色标（= 根材质的 `StickRandomColor01..04`）。 */
export const STICK_RAMP = [
  [0.9462, 0.0636, 0.0214, 1.0],
  [0.9601, 0.1603, 0.9074, 1.0],
  [0.0489, 0.1545, 0.9774, 1.0],
  [0.9253, 0.7416, 0.0273, 1.0],
];

/**
 * 炫彩那几张共享贴图放在**素材根目录的 `glassy/`** 下（不在各形态的 `tex/` 里）——
 * 粒子图与隐藏款图全库只有一份。所以取图要先判断「这张在共享目录里吗」，
 * 判断依据是 `glassy_assets.js` 的清单（构建时扫盘生成）。
 *
 * 为什么不做「先试形态目录、404 了再试共享」：粒子图 `Tex_PetGlassyStar_004` 反过来
 * **只在**形态目录里，两族的方向是相反的，靠请求失败来试，控制台会常年挂着 404。
 */
export const GLASSY_TEX_DIR = "/files/glassy";

export function glassyTexUrl(stem) {
  return stem ? `${GLASSY_TEX_DIR}/${encodeURIComponent(stem)}.png` : null;
}

/** 炫彩默认那两张（`Tex_PetGlassy_007_D` 花纹 / `Tex_PetGlassyStar_004` 粒子）。 */
export const GLASSY_TEX = { main: "Tex_PetGlassy_007_D", star: "Tex_PetGlassyStar_004" };

/** 球内星那张星场（`MI_P_Object_Trans_MatCap` 的 `StarTex` 根默认）。 */
export const INTERIOR_TEX = "T_EMeng003";

/** `loadGlassy` 用：这张贴图在共享目录里吗（决定先试哪边）。 */
export { hasShared };

/** 上限 39 组配色按名字查（界面下拉用）。 */
export function colorById(id) {
  return COLORS.find((c) => c.id === id) || null;
}

export function particleById(id) {
  return PARTICLES.find((p) => p.id === id) || null;
}

export function hiddenById(id) {
  return HIDDEN.find((h) => h.id === id) || null;
}

/**
 * **赛季美术开关，当前为 `false`（有意关掉）。**
 *
 * 赛季款（`HIDDEN_GLASS_CONF.type == 2`）在客户端会把名单内宠物的 `_By` 换成
 * `MI_P_Object_SeasonMutation` 那一族，多一张 `MixMask` 花纹（`BlueChannel` 混色 + 金属区
 * + 平涂区）。这里缺两样东西，硬开就只能是猜：
 *
 * 1. `SeasonMutation` 那几个标量（`MixMask` 用的通道/幂次、金属阈值、`BlueChannel` 色）
 *    在 cooked 材质里，本地 `glassy.json` 只给了色与贴图名，没给它们；
 * 2. 本地素材里赛季名单（3182 / 3230-3233 / 3735 / 3763 / 3798）只有**加灵（3230）**
 *    一只能加载，没有第二只可对照，改不动也验不了。
 *
 * 实测按猜的口径开出来是「一片死平的粉绿」—— 比通用覆盖还差。所以：名单内外**都走通用
 * 覆盖**（`uGlassyOn = 1`，花纹仍用共享的 `Tex_PetGlassy_007_D`），色与参数照隐藏款覆盖。
 * `shader.js` 里 `uGlassyOn > 1.5` 那支（`season`）保留着，等补齐上面两样再打开这里。
 */
export const SEASON_ART = false;

/**
 * 这个隐藏款对这只宠物用不用**赛季美术**。
 *
 * 赛季款只给 `season_pets` 名单里那几只做；名单外的宠物本来就走客户端那个
 * `bSeasonButNotCustomPet` 分支 —— 色与参数照覆盖，**美术仍是通用那套**。
 *
 * `petId` 是 `dump.raw.chain.root_id`（图鉴号，迪莫 3004）。
 */
export function usesSeasonArt(hidden, petId) {
  if (!SEASON_ART || !hidden || !hidden.season) return false;
  const id = Number(petId) || 0;
  return id > 0 && (hidden.pets || []).indexOf(id) >= 0;
}

/**
 * 这个材质槽会不会被刷炫彩。判据照抄客户端
 * `PetMutationUtils.SetGlassyDiffMutation`：后缀 `_by` / `_by<数字>`，且父链有 `M_P_Object`。
 */
export function isGlassyTarget(matName, parentNames) {
  const lower = String(matName || "").toLowerCase();
  const suffixOk =
    lower.endsWith("_by") ||
    (lower.length >= 4 && /[0-9]/.test(lower[lower.length - 1]) && lower.slice(-4, -1) === "_by");
  if (!suffixOk) return false;
  return (parentNames || []).some((p) => p.toLowerCase().includes("m_p_object"));
}

/**
 * 从 dump 里读一个材质的炫彩参数。
 *
 * 名字有两套拼法（导出器与根材质不完全一致），所以每个都带一串别名。
 * `dump.scalar` 已经是「实例链 → 根默认 → 兜底」的顺序，直接用它。
 */
export function materialParams(dump, matName) {
  const pick = (fb, ...keys) => {
    for (const k of keys) {
      const v = dump.scalar(matName, k, null);
      if (typeof v === "number") return v;
    }
    return fb;
  };
  return {
    globalRefraction: pick(ROOT_PARAMS.globalRefraction, "GlobalRefraction"),
    globalDepth: pick(ROOT_PARAMS.globalDepth, "GlobalDepth"),
    flowX: pick(ROOT_PARAMS.flowX, "MainTexFlowSpeedX", "MainTexFlowX"),
    flowY: pick(ROOT_PARAMS.flowY, "MainTexFlowSpeedY", "MainTexFlowY"),
    mainTexTiling: pick(ROOT_PARAMS.mainTexTiling, "MainTexTiling"),
    normalEffectAmount: pick(ROOT_PARAMS.normalEffectAmount, "NormalEffectAmount"),
    baseColorDetail: pick(ROOT_PARAMS.baseColorDetail, "BaseColorDetail"),
    flowColorIntensity: pick(ROOT_PARAMS.flowColorIntensity, "FlowColorIntensity"),
    starTiling: pick(ROOT_PARAMS.starTiling, "StarTiling"),
    starDensity: pick(ROOT_PARAMS.starDensity, "StarDensity"),
    starIntensity: pick(ROOT_PARAMS.starIntensity, "StarIntensity"),
  };
}

/** 材质的 `StarStickTiling`（炫彩粒子平铺）。美术覆盖过就用那份，否则根默认 4。 */
export function materialStarTiling(dump, matName) {
  const v = dump.scalar(matName, "StarStickTiling", null);
  return typeof v === "number" && v > 0 ? v : ROOT_STAR_TILING;
}

/** 玻璃色的总增益 = `(BaseColorDetail + 1) × FlowColorIntensity`。 */
export function glassGain(p) {
  return (p.baseColorDetail + 1.0) * p.flowColorIntensity;
}

/** `refract()` 的 eta：原槽位的 preshader 就带这个倒数。 */
export function refractionEta(p) {
  return 1.0 / Math.max(p.globalRefraction, 1e-6);
}

/**
 * 隐藏款覆盖：**没列到的沿用材质自己的值，不是回根默认**（lua 的 `num_param` 只写清单里
 * 那几个名字 —— 狂欢怪谈就没列 `MainTexTiling`，回根默认会把加油海葵那种 0.2 冲掉）。
 *
 * 键是 `glassy.json` 里 `params` 的原样拼法（snake_case）。`glassy.rs::with()` 那份快照
 * 没有覆盖 `star_density` / `star_tiling`，但本地配置里月涌狂想明写了它们（20 / 1.0），
 * 数据意图很明确，所以这里照数据办。
 */
export function applyOverrides(p, over) {
  const o = over || {};
  const take = (cur, name) => (o[name] == null ? cur : o[name]);
  return {
    globalRefraction: take(p.globalRefraction, "global_refraction"),
    globalDepth: take(p.globalDepth, "global_depth"),
    flowX: take(p.flowX, "main_tex_flow_x"),
    flowY: take(p.flowY, "main_tex_flow_y"),
    mainTexTiling: take(p.mainTexTiling, "main_tex_tiling"),
    normalEffectAmount: take(p.normalEffectAmount, "normal_effect_amount"),
    baseColorDetail: take(p.baseColorDetail, "base_color_detail"),
    starTiling: take(p.starTiling, "star_tiling"),
    starDensity: take(p.starDensity, "star_density"),
    starIntensity: take(p.starIntensity, "star_intensity"),
    // 这一项隐藏款会覆盖（`FlowColorIntensity` 配置表里没有这个名字，恒为材质值）
    flowColorIntensity: p.flowColorIntensity,
    rimColor: o.rim_color || null,
  };
}

/**
 * 打包成着色器要的那几个 uniform。
 *
 * `selection` 三选一：`null`（不刷炫彩）| `{color, particle}`（常规）|
 * `{hidden, particle}`（隐藏款）。
 * `rim` 是材质自己的 `[RimColor.rgb, RimIntensity]` —— 炫彩边缘光用它，不是写死的灰。
 */
export function uniformsFor({ selection, params, starTiling, rim }) {
  const off = {
    on: 0,
    red: [0, 0, 0, 0],
    green: [0, 0, 0, 0],
    p0: [1, 0, 1, 0],
    p1: [0, 0, starTiling || ROOT_STAR_TILING, 0],
    stick: STICK_RAMP.map((c) => c.slice()),
    sparkle: [0, 0, 0, 0],
    rim: [0, 0, 0, 0],
    mainTex: GLASSY_TEX.main,
    starTex: GLASSY_TEX.star,
  };
  if (!selection) return off;

  const hidden = selection.hidden || null;
  const color = selection.color || null;
  const particle = selection.particle || null;
  if (!hidden && !color) return off;

  const p = hidden ? applyOverrides(params, hidden.over) : params;
  // 赛季美术只在名单内：`seasonArt` 由调用方按 `usesSeasonArt(hidden, root_id)` 算好传进来
  const seasonArt = !!(hidden && selection.seasonArt);
  const mode = seasonArt ? 2 : 1;
  const red = hidden ? hidden.red : color.red;
  const green = hidden ? hidden.green : color.green;
  const ramp = hidden && hidden.stick ? hidden.stick : STICK_RAMP;
  // 闪点层亮度：常规炫彩取配置表的 shine（全表 10），隐藏款按覆盖走
  const shine = hidden ? p.starIntensity : color.shine;
  // 隐藏款可以自带边缘光色（圣龙宝藏写了 rim_color）
  const rimOut = p.rimColor ? p.rimColor.slice() : rim || [0, 0, 0, 0];

  return {
    on: mode,
    red: [red[0], red[1], red[2], mode],
    green: [green[0], green[1], green[2], glassGain(p)],
    p0: [refractionEta(p), p.globalDepth, p.mainTexTiling, p.normalEffectAmount],
    p1: [p.flowX, p.flowY, starTiling || ROOT_STAR_TILING, p.baseColorDetail],
    stick: ramp.map((c) => [c[0], c[1], c[2], c[3] == null ? 1 : c[3]]),
    sparkle: [p.starTiling, p.starDensity, shine, 0],
    rim: rimOut,
    // 名单外的赛季款不换花纹图（赛季那张是给 SeasonMutation 那一族配的）
    mainTex: seasonArt ? hidden.mainTex : GLASSY_TEX.main,
    starTex: particle ? particle.tex : seasonArt ? hidden.starTex : GLASSY_TEX.star,
  };
}
