import { NATIVE_DECL, NATIVE_FRAG } from "./families.js";
/**
 * 着色器：把参考项目 `src/pet/shader/*.wgsl` 的通用分支 + 八层材质层 + 炫彩层
 * 移植到 three.js 的 GLSL1。
 *
 * 对照关系：
 * - 顶点/片元骨架、两段明暗、alpha 三种含义        → `80-main.wgsl` 的 `shade_main`
 * - 星贴 / 色带 / 加性流动 / 菲涅尔 / 幻星 / 火系 / 球内星 / 水体 → `40-layers.wgsl`
 * - 闪点层 + 整层替换                              → `70-glassy.wgsl`
 * - 逐 MatID 高光、法线图                          → `90-outline.wgsl`
 * - MatCap / 反色调映射 / 输出编码                  → `50-encode.wgsl`
 *
 * GLSL 与 WGSL 的几处硬性差异（都踩过）：
 * 1. **隐式导数的采样必须在一致控制流里**。所以所有贴图采样一律提到 `main` 开头无条件做，
 *    之后才 `discard`。参考实现为此把 `glassy_layer` 里的早返回也删掉了（Tint 会整份拒编）。
 * 2. 没有 `select`，用 `mix` / 三元。
 * 3. 没有 `inverse()`，物体空间的视线方向由 CPU 逐帧算好传进来（`uViewO`）。
 * 4. `view_direction()` = 由表面指向相机。本项目里 `uCamDir` 是**由相机射向场景**，
 *    所以 `viewDir() = -normalize(uCamDir)`，而 `camera_forward_direction()` 就是
 *    `+normalize(uCamDir)` —— 炫彩层那两处符号别搞反（③ 法线扰动用的正是 forward）。
 */

/* ------------------------------------------------------------------ */
/* 常量（20-consts.wgsl）                                              */
/* ------------------------------------------------------------------ */

export const CONSTS = {
  AMBIENT: 1.5,
  EXPOSURE: 0.4816,
  SHOULDER: 1.5,
  DECODE_GAMMA: 2.2,
  SHADE_TERM_LO: 0.0,
  SHADE_TERM_HI: 0.2,
  GLASS_MATCAP_GAIN: 1.0,
  GLASS_RIM_GAIN: 0.0532,
  NORMAL_MAP_GREEN: -1.0,
  STICK_BLEND_FLOOR: 0.0,
  STAR_PHASE_SPEED: 0.25,
  SCREEN_REF: 2.0,
  STICK_RAMP: [
    [0.9462, 0.0636, 0.0214],
    [0.9601, 0.1603, 0.9074],
    [0.0489, 0.1545, 0.9774],
    [0.9253, 0.7416, 0.0273],
  ],
  INTERIOR_GAIN: 1.0,
  INTERIOR_UV_SCALE: 3.0,
  INTERIOR_DEPTH: 15.0,
  STAR_TRIPLANAR_BLEND: 2.0,
  GLASSY_MIN_ID: 0.4,
  GLASSY_STICK_INTENSITY: 1.5,
  GLASSY_STICK_BIAS: 0.0,
  GLASSY_BLEND_WEIGHT: 1.0,
  GLASSY_SPARKLE_DRIFT: 0.0056,
  GLASSY_SPARKLE_DIST: 0.3,
};

/**
 * 参考项目的网页版（`rs/web.rs`）把 `high_material_quality` 写死成 **false**，
 * 也就是走 ES3.1/Low 那套排列。这条旗标有两个消费点：
 * 1. `stick_layer`：半透族（`flags.y`）用 `StarStickTex` 时 Low 排列直接返回空层；
 * 2. 主链：`alpha = max(alpha, stick.cover)` 只在高质量时做。
 * 我们要对着 rkpet.whoisnian.com 比，所以同样取 false。
 */
export const HIGH_MATERIAL_QUALITY = false;

const f = (x) => Number(x).toFixed(6);
const v3 = (a) => `vec3(${f(a[0])}, ${f(a[1])}, ${f(a[2])})`;

/* ------------------------------------------------------------------ */
/* 顶点着色器                                                          */
/* ------------------------------------------------------------------ */

export const VERT = `
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>

#ifdef HAS_COLOR
#ifdef HAS_COLOR_ALPHA
attribute vec4 color;
#else
attribute vec3 color;
#endif
#endif

uniform vec3 uViewO;      // 物体空间的视线方向（CPU 逐帧算好）

varying vec2 vUv;
varying vec2 vUv1;
varying vec2 vUv2;
varying vec3 vNormalW;
varying vec3 vNormalO;
varying vec3 vViewO;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec4 vColor;
varying vec2 vNdc;

void main() {
  vUv = uv;
  #ifdef HAS_UV2
    vUv2 = uv2;
  #else
    vUv2 = vec2(0.0);
  #endif
  // model.rs exports the selected alternate coordinate, not necessarily UV1.
  #ifdef ALT_UV2
    vUv1 = uv2;
  #elif defined(HAS_UV1)
    vUv1 = uv1;
  #else
    vUv1 = uv;
  #endif
  #ifdef HAS_COLOR_ALPHA
    vColor = color;
  #elif defined(HAS_COLOR)
    vColor = vec4(color, 1.0);
  #else
    vColor = vec4(1.0);
  #endif

  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>

  // 物体空间（预蒙皮）量：球内星必须在这个空间里折射
  vLocalPos = position;
  vNormalO = normalize(normal);
  vViewO = uViewO;

  vNormalW = normalize(mat3(modelMatrix) * objectNormal);
  vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNdc = gl_Position.xy / max(gl_Position.w, 1e-6);
}
`;

/* ------------------------------------------------------------------ */
/* 片元着色器                                                          */
/* ------------------------------------------------------------------ */

export const FRAG = `
precision highp float;

// three 只在**顶点**着色器里自动注入这三个矩阵；片元里默认只有 viewMatrix
// 与 cameraPosition。炫彩要算屏幕空间 UV，得自己声明（渲染器会把值填进来）。
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;

/* ---- 贴图 ---- */
uniform sampler2D map;          // 基色（BaseTex / EyeTex）
uniform sampler2D uMask;        // MaskTex：RG 法线、A 是 MatID（也是炫彩区域门）
uniform sampler2D uMatcap;
uniform sampler2D uStarTex;     // 星贴 / 假半透的噪声
uniform sampler2D uInteriorTex; // 球内四角星场（T_EMeng003）
uniform sampler2D uFlowTex;     // 色带 / 加性流动（**不含水体焦散**，那条有独立槽）
uniform sampler2D uCauTex;      // 水体焦散（「MI_P_Object_Water_NoMetal」 的 「Noise」 槽）
uniform sampler2D uGlassyMain;  // 炫彩花纹（Tex_PetGlassy_007_D）
uniform sampler2D uGlassyStar;  // 炫彩粒子（Tex_PetGlassyStar_004）
uniform sampler2D uEffectMask;  // 纯特效层的遮罩（水蓝蓝泡泡壳：MatCap 槽那张 ID 图）
uniform sampler2D uEffectNoise; // 纯特效层的噪声/焦散（同材质 「Noise」 槽）

/* ---- 材质参数 ---- */
uniform vec4 uTint;
uniform vec4 uParams;          // [镂空, 线条提亮(实测 0), alpha=不透明度, 假半透族]
uniform vec4 uFlags;           // [脸种类, 玻璃, 有星点, 有 MatCap]
uniform vec4 uStar;            // [平铺u, 平铺v, 边缘光强度, 不透明度]
uniform vec4 uStarColor;       // rgb + Stick_Intensity
uniform vec4 uMatcapColor;
uniform vec4 uEmissive;
uniform vec4 uRimColor;
uniform vec4 uExtra;           // [RimPower, FlowPower, RimSoft, 有色带]
uniform vec4 uFlow;            // [speedU, speedV, tilingU, tilingV]
uniform vec4 uMaskId;
uniform vec4 uNoiseUv;
uniform vec4 uInterior;        // [折射率, GlobalDepth, 闪烁速度, 有内部层]
uniform vec4 uInteriorColor;
uniform vec4 uUvFlowColor;
uniform vec4 uUvFlowShape;     // [FlowPower, InverVertexColor, InvOrNot, OpenRadialUV]
uniform vec4 uUvFlowRadial;    // [centerX, centerY, UV集, 贴图是 sRGB]
uniform vec4 uFresnel;
uniform vec4 uFresnelShape;
uniform vec4 uFresnelHard;
uniform vec4 uFire1;
uniform vec4 uFire2;
uniform vec4 uFire3;
uniform vec4 uFire4;
uniform vec4 uFireShape;
// 「uFamily0..5」 **两族共用**（水体 / 幻星，互斥）：水体是 「Color1(+增益) / Color2 / Main Color(+sRGB) /
// 焦散平铺速度 / 扰动平铺速度 / [CausticsInt, FlowDistort, FresnelInt, FresnelPower]」，
// 幻星是 「Color / Color02 / [Range, Soft, UseVertexColorG, LayerOpacity] / […]」。
uniform vec4 uFamily0;
uniform vec4 uFamily1;
uniform vec4 uFamily2;
uniform vec4 uFamily3;
uniform vec4 uFamily4;         // 水体：扰动那一路 [uTiling, vTiling, uSpeed, vSpeed]
uniform vec4 uFamily5;         // 水体：[CausticsInt, FlowDistort, FresnelInt, FresnelPower]
uniform vec4 uFamily6;         // [水体开, 幻星开, -, -]
uniform vec4 uSpecColor;
uniform vec4 uSpecSlots[4];
uniform vec4 uBoundsSize;
uniform float uHasMask;        // 有 MaskTex 才做法线图与 MatID（normal_map.x）

/* ---- 纯特效层（「95-effect.wgsl::fs_effect」）---- */
uniform vec4 uEffect;          // = 参考实现的 「params」：[Opacity, Glow, 加色, 有没有噪声贴图]
uniform vec4 uEffectShape;     // [tint.rgb, 遮罩按 MatCap UV 采吗]
uniform vec4 uEffectFlow;      // = 参考实现的 「flow」：[speedU, speedV, tilingU, tilingV]
uniform float uEffectOn;       // 这层是纯特效层吗（参考实现用**另一个管线**表达，我们只能给个标量）

/* ---- 炫彩（选择后由 CPU 覆盖）---- */
uniform float uGlassyOn;       // 0 = 不画、1 = 常规、2 = 赛季/隐藏
uniform vec4 uGlassyRed;
uniform vec4 uGlassyGreen;
uniform vec4 uGlassyP0;        // [eta, GlobalDepth, MainTexTiling, NormalEffectAmount]
uniform vec4 uGlassyP1;        // [flowX, flowY, StarStickTiling, BaseColorDetail]
uniform vec4 uGlassyStick0;    // rgb = StickRandomColor01（赛季时是 BlueChannel / FlowMaskInt）
uniform vec4 uGlassyStick1;    // rgb = 02（赛季时是 MetalColor / FlowMaskPow）
uniform vec4 uGlassyStick2;
uniform vec4 uGlassyStick3;
uniform vec4 uGlassySparkle;   // [StarTiling, StarDensity, StarIntensity, -]
uniform vec4 uGlassyRim;       // [RimColor.rgb, RimIntensity]

/* ---- 帧常量 ---- */
uniform vec3 uCamDir;          // 世界空间、由相机射向场景
uniform float uTime;
uniform vec4 uFaceUv[4];       // 每个脸槽的图集偏移（两个槽挤一个 vec4）
uniform float uFaceCard;       // 网格脸画第几张卡（0 = 不剔）
uniform vec4 uObjCenter;       // 物体包围盒中心（物体空间），炫彩屏幕 UV 用

varying vec2 vUv;
varying vec2 vUv1;
varying vec2 vUv2;
varying vec3 vNormalW;
varying vec3 vNormalO;
varying vec3 vViewO;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec4 vColor;
varying vec2 vNdc;

const float AMBIENT = ${f(CONSTS.AMBIENT)};
const float EXPOSURE = ${f(CONSTS.EXPOSURE)};
const float SHOULDER = ${f(CONSTS.SHOULDER)};
const float DECODE_GAMMA = ${f(CONSTS.DECODE_GAMMA)};
const float SHADE_TERM_LO = ${f(CONSTS.SHADE_TERM_LO)};
const float SHADE_TERM_HI = ${f(CONSTS.SHADE_TERM_HI)};
const float GLASS_MATCAP_GAIN = ${f(CONSTS.GLASS_MATCAP_GAIN)};
const float GLASS_RIM_GAIN = ${f(CONSTS.GLASS_RIM_GAIN)};
const float NORMAL_MAP_GREEN = ${f(CONSTS.NORMAL_MAP_GREEN)};
const float STICK_BLEND_FLOOR = ${f(CONSTS.STICK_BLEND_FLOOR)};
const float STAR_PHASE_SPEED = ${f(CONSTS.STAR_PHASE_SPEED)};
const float SCREEN_REF = ${f(CONSTS.SCREEN_REF)};
const float INTERIOR_GAIN = ${f(CONSTS.INTERIOR_GAIN)};
const float INTERIOR_UV_SCALE = ${f(CONSTS.INTERIOR_UV_SCALE)};
const float INTERIOR_DEPTH = ${f(CONSTS.INTERIOR_DEPTH)};
const float STAR_TRIPLANAR_BLEND = ${f(CONSTS.STAR_TRIPLANAR_BLEND)};
const float GLASSY_MIN_ID = ${f(CONSTS.GLASSY_MIN_ID)};
const float GLASSY_STICK_INTENSITY = ${f(CONSTS.GLASSY_STICK_INTENSITY)};
const float GLASSY_STICK_BIAS = ${f(CONSTS.GLASSY_STICK_BIAS)};
const float GLASSY_BLEND_WEIGHT = ${f(CONSTS.GLASSY_BLEND_WEIGHT)};
const float GLASSY_SPARKLE_DRIFT = ${f(CONSTS.GLASSY_SPARKLE_DRIFT)};
const float GLASSY_SPARKLE_DIST = ${f(CONSTS.GLASSY_SPARKLE_DIST)};
const vec3 LIGHT_DIR = vec3(-0.397359, 0.794718, 0.596039);
const vec3 STICK_RAMP_0 = ${v3(CONSTS.STICK_RAMP[0])};
const vec3 STICK_RAMP_1 = ${v3(CONSTS.STICK_RAMP[1])};
const vec3 STICK_RAMP_2 = ${v3(CONSTS.STICK_RAMP[2])};
const vec3 STICK_RAMP_3 = ${v3(CONSTS.STICK_RAMP[3])};

${NATIVE_DECL}

/* ---- 小工具 ---- */
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 sat3(vec3 x) { return clamp(x, vec3(0.0), vec3(1.0)); }
float smoothc(float t) { return t * t * (3.0 - 2.0 * t); }

// 50-encode.wgsl srgb_to_linear。运行时贴图统一按 Rgba8Unorm 上传，没有硬件解码那一步，
// 所以需要逐指令对齐的地方自己解。
vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow(max((c + vec3(0.055)) / 1.055, vec3(0.0)), vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}
// MF_ToneMapInverse
vec3 tonemapInv(vec3 c) {
  vec3 root = sqrt(max(c * c * -0.2072 + c * 0.70896 + vec3(0.002209), vec3(0.0)));
  vec3 num = c * -0.56 + vec3(0.047) - root;
  vec3 den = (c * 0.93 - vec3(1.36)) * 2.0;
  return num / den;
}

vec3 viewDir() { return -normalize(uCamDir); }          // 表面 → 相机
vec3 forwardDir() { return normalize(uCamDir); }        // 相机 → 场景
float facingRatio(vec3 n) { return 1.0 - abs(dot(n, viewDir())); }

// 30-common.wgsl trans_spec_coverage
float transSpecCoverage(vec3 n) {
  vec3 halfDir = normalize(viewDir() + LIGHT_DIR);
  float b = pow(max(dot(n, halfDir), 0.0), max(1.0, 1e-4));
  float t = sat((b - 0.4) * 10.0);
  return smoothc(t);
}
// 30-common.wgsl trans_rim_coverage
float transRimCoverage(vec3 n, float power, float softEdge) {
  vec3 view = viewDir();
  float ndv = sat(dot(view, n));
  float width = max(0.4 * (1.0 - abs(view.y)), 1e-4);
  float g = sat((ndv - 0.05) / width);
  float gate = 1.0 - smoothc(g);
  float base = (1.0 - ndv) * gate;
  float shaped = base > 0.0 ? pow(max(base, 1e-6), max(power, 1e-4)) - 0.5 : -0.5;
  float c = sat(shaped / max(softEdge, 1e-4));
  return smoothc(c);
}

// 90-outline.wgsl mapped_normal。切线空间法线由调用方从已采到的 MaskTex 传进来
// （采样必须在 main 里无条件做）。「normal_map = [hasMask, 1.0, 0, 0]」，强度恒 1。
vec3 mappedNormal(vec2 tNormal, vec3 geoN, vec2 uv, vec3 worldPos) {
  if (uHasMask < 0.5) return geoN;
  vec2 t = tNormal;
  vec3 dp1 = dFdx(worldPos);
  vec3 dp2 = dFdy(worldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, geoN);
  vec3 dp1perp = cross(geoN, dp1);
  vec3 tanv = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 bitv = dp2perp * duv1.y + dp1perp * duv2.y;
  float inv = inversesqrt(max(max(dot(tanv, tanv), dot(bitv, bitv)), 1e-20));
  float nz = sqrt(max(1.0 - dot(t, t), 0.0));
  vec3 mapped = tanv * (t.x * inv) + bitv * (t.y * inv * NORMAL_MAP_GREEN) + geoN * nz;
  return dot(mapped, mapped) > 1e-12 ? normalize(mapped) : geoN;
}

/**
 * 纯特效层（「95-effect.wgsl::fs_effect」）。
 *
 * 参考实现的注释把这一族的判据与用量写得很清楚：
 * > 纯特效层(火焰 / 水壳 / 光晕)：材质里没有 BaseTex/EyeTex，固有色是 shader 算的。
 * > 有基色的半透材质不走这里 …… 水蓝蓝 「M_Wat_ShuiLanLan_PP」 给 MainColor 浅蓝 +
 * > Opacity=0.8 + MatCap(当遮罩用)。
 *
 * ┌──
 * mask_uv = flags.x ? matcap_uv(n) : uv
 * mask    = tex(遮罩, mask_uv)            // 水蓝蓝用的是 ID 图（a 恒 1）
 * flow    = tex(noise, uv×tiling + speed×t).r
 * rim     = mix(0.35, 1.0, 1 − |N·V|)     // EFFECT_RIM_FLOOR = 0.35
 * strength= mask.a × flow × rim
 * 加色：  rgb = tint × glow × strength, a = 0
 * 半透：  a   = sat(strength × Opacity)，rgb = tint × a      // 预乘，且**不再乘 glow**
 * └──
 *
 * 最后那步「不再乘 glow」是原样照抄：非加色分支返回的是 「tint × alpha」，「color」 那个
 * 变量只给加色用。这一层整条链一直留在显示空间（主通道早搬进线性了），所以**不再编码**。
 */
vec4 effectLayer(vec3 n, vec4 maskTexel, vec4 noiseTexel) {
  float facing = facingRatio(n);
  float rim = mix(0.35, 1.0, facing);
  // 噪声**只做乘性调制**，没有噪声贴图的那一层恒为 1（参考实现里 flow_amount 的初值就是 1，
  // 只有 has_noise 时才去采那张图）。
  float flowAmount = uEffect.w > 0.5 ? noiseTexel.r : 1.0;
  // 遮罩形状**照参考源码用 alpha**（fs_effect：strength = mask.a × flow × rim）。
  // 这里曾经把 MatCap 例外成「拿 RGB 当形状」，理由是 MatCap 的 alpha 只是覆盖框、
  // 拿它当强度会得到一层铺满的膜 —— 但那层膜**正是实机有的东西**：
  // docs_shader.md 量过，实机的 PP 壳比「壳 tint 与基色 0.5 混合」更亮、整体发白发淡。
  // 拿 RGB 当形状后壳中心 alpha≈0，圣水守护那层水膜几乎消失，翅膀/body 整体暗一档
  // （实测翅膀中位 G 114 vs 实机 174）。已撤销，回归参考公式。
  // 参考 fs_effect 没有额外的 MatCap RGB 发光项。
  float maskAmt = maskTexel.a;
  float strength = maskAmt * flowAmount * rim;
  if (uEffect.z > 0.5) return vec4(uEffectShape.rgb * uEffect.y * strength, 0.0);
  float alpha = sat(strength * uEffect.x);
  return vec4(uEffectShape.rgb * alpha, alpha);
}

// 90-outline.wgsl matid_specular
vec3 matidSpecular(float id, vec3 n) {
  float slotf = floor(min((1.0 - id) * 5.0 + 1.0, 5.0));
  vec3 s = slotf <= 1.0 ? vec3(0.35, 0.001, 0.5) : uSpecSlots[int(clamp(slotf, 2.0, 5.0)) - 2].xyz;
  vec3 halfDir = normalize(viewDir() + LIGHT_DIR);
  float ndh = sat(dot(n, halfDir));
  float a = s.x * s.x;
  float denom = ndh * ndh * (a * a - 1.0) + 1.0;
  float d0 = a / max(denom, 1e-6);
  float d = min(d0 * d0, 2048.0);
  float k = 0.25 * s.x + 0.25;
  float kd = k * d;
  float v = mix(sat(kd), kd, s.z * s.z);
  float edge = sat((sat((kd + 0.5) * 0.5) - (0.49 - s.z)) / max(2.0 * s.z, 1e-6));
  return uSpecColor.w > 0.5 ? uSpecColor.rgb * s.y * v * edge : vec3(0.0);
}

/* ------------------------------------------------------------------ */
/* 七层                                                               */
/* ------------------------------------------------------------------ */

/**
 * ① 星贴层（40-layers.wgsl stick_layer）。返回 rgb = 颜色、a = 混合覆盖率。
 * 两族的着色、遮罩、增益**都不一样**，不能共用一套（踩过：三只假半透族的宠物退步）。
 */
vec4 stickLayer(vec2 uv0, vec2 ndc, vec4 tex) {
  if (uFlags.z < 0.5) return vec4(0.0);
  // 半透族 + StarStickTex，在 Low 排列里压根没有这一层
  bool transStarStick = uFlags.y > 0.5 && uNoiseUv.w > 0.5;
  if (transStarStick && ${HIGH_MATERIAL_QUALITY ? 0 : 1} > 0) return vec4(0.0);

  float theta = fract(uTime * STAR_PHASE_SPEED) * 6.2831855;
  bool starStickTex = uNoiseUv.w > 0.5;   // 坐标用 UV0（StarStickTex 族）
  float k = 1.1 * mix(abs(sin(theta)), abs(cos(theta)), tex.g);
  float ks = sat(k);

  vec3 c = uStarColor.rgb;
  if (uParams.w < 0.5) {
    c = mix(STICK_RAMP_0, STICK_RAMP_1, min(ks * 3.0, 1.0));
    c = mix(c, STICK_RAMP_2, sat(ks * 3.0 - 1.0));
    c = mix(c, STICK_RAMP_3, max(ks * 3.0 - 2.0, 0.0));
  }

  float m;
  if (starStickTex) {
    // 这张贴图不是成品星场，是噪声图（r = 阈值、g = 相位、b = 幅度）
    float x = sat((tex.b * (k - tex.r) - 0.01) * 25.0);
    m = smoothc(x);
  } else {
    // 假半透族：贴图本身就是成品星场，只把星芯收进来（否则身上一片灰）
    m = smoothstep(0.5, 1.0, max(tex.r, max(tex.g, tex.b)));
  }

  // 增益也分族：假半透族是 Mat_NoiseIntensity，StarStickTex 族是 Stick_Intensity
  float gain = starStickTex ? uStarColor.w : uNoiseUv.z;
  vec3 litC = starStickTex ? c : tex.rgb * c;
  // 强度只进颜色，**不进混合系数**（cover 用裸 m）
  return vec4(litC * m * gain, sat(m + STICK_BLEND_FLOOR));
}

/** ② 卷动色带（flow_band）。色带是混色不是相乘；黑的地方不混。 */
vec3 flowBand(vec3 albedo, vec4 bandTexel, float id) {
  if (uExtra.w < 0.5) return albedo;
  if (uMaskId.z > 0.5 && (id < uMaskId.x || id > uMaskId.y)) return albedo;
  vec3 band = bandTexel.rgb;
  float bandLit = max(band.r, max(band.g, band.b));
  return mix(albedo, band, uExtra.y * step(0.05, bandLit));
}

/** ③ 加性流动层（uv_flow_layer）。贴图可能是 sRGB 资源，旗标逐材质。 */
vec3 uvFlowLayer(vec2 uv0, vec2 uv1, float vertexB, float m, vec4 sampledTexel) {
  if (uUvFlowColor.w <= 0.0) return vec3(0.0);
  vec2 src = mix(uv0, uv1, uUvFlowRadial.z);
  if (uUvFlowShape.w > 0.5) {
    vec2 d = src - uUvFlowRadial.xy;
    src = vec2(fract(atan(d.y, d.x) * 0.15915494), length(d));
  }
  vec3 sampled = sampledTexel.rgb;
  vec3 raw = uUvFlowRadial.w >= 0.5 ? srgbToLinear(sampled) : sampled;
  // 汇编 「movc(raw <= 0, 0, exp(log(raw) × FlowPower))」
  vec3 shaped = vec3(
    raw.r <= 0.0 ? 0.0 : pow(max(raw.r, 1e-6), uUvFlowShape.x),
    raw.g <= 0.0 ? 0.0 : pow(max(raw.g, 1e-6), uUvFlowShape.x),
    raw.b <= 0.0 ? 0.0 : pow(max(raw.b, 1e-6), uUvFlowShape.x));
  float vb = vertexB + uUvFlowShape.y * (1.0 - 2.0 * vertexB);
  float w = m + uUvFlowShape.z * (1.0 - 2.0 * m);
  return w * vb * shaped * uUvFlowColor.rgb * uUvFlowColor.w;
}

/** ④ 菲涅尔发光（fresnel_layer）。N 用**顶点法线**，不是贴图法线。 */
vec3 fresnelLayer(vec3 vertexNormal) {
  if (uFresnel.w <= 0.0) return vec3(0.0);
  float fr = pow(max(1.0 - sat(dot(vertexNormal, viewDir())), 1e-4), uFresnelShape.x) * uFresnelShape.y;
  vec3 c = fr * uFresnel.rgb * uFresnel.w;
  float g = uFresnel.w * (uFresnelShape.z - 1.0) + 1.0;
  vec3 hard = smoothstep(0.99, 1.0, c.r * g) * uFresnelHard.rgb * uFresnelHard.w;
  return mix(hard, c * g, uFresnelShape.w);
}

/** ⑤ 幻星族两颗球的菲涅尔覆盖度（xing_fresnel_coverage）。注意乘的是 family0.w = Int。 */
float xingFresnelCoverage(vec3 vertexNormal) {
  float ndv = max(dot(vertexNormal, viewDir()), 0.0);
  float shaped = pow(max(1.0 - ndv, 1e-4), max(uFamily2.x, 1e-4)) * 0.96 - 0.46;
  float c = sat(shaped / max(uFamily2.y * 0.1, 1e-4));
  return smoothc(c) * uFamily0.w;
}

/** ⑥ 火系两层（fire_layers）。加性发光，自己反色调映射。 */
vec3 fireLayers(vec3 vertexNormal, vec3 baseTex, float vertexG, float m) {
  if (uFireShape.w < 0.5) return vec3(0.0);
  vec3 base = tonemapInv(srgbToLinear(baseTex));
  float ndv = dot(vertexNormal, viewDir());
  float lit = max(ndv, 0.0);
  float f1 = ndv <= 0.0 ? 0.0 : pow(max(ndv, 1e-6), uFire1.w);
  vec3 layer1 = base * mix(uFire1.rgb, uFire2.rgb, f1) * uFire2.w;

  float inv = max(abs(1.0 - lit), 1e-4);
  float raw = pow(inv, uFireShape.x) * 0.96 - 0.46;
  float t = sat(raw / max(uFireShape.y * 0.1, 1e-6));
  float band = smoothc(t) * uFire3.w;
  vec3 tint2 = uFire4.w >= 0.5 ? mix(uFire4.rgb, uFire3.rgb, vertexG) : uFire3.rgb;
  vec3 layer2 = base * tint2 * band;

  layer1 = mix(layer1, layer1 * m, uFireShape.z);
  layer2 = mix(layer2, layer2 * m, uFireShape.z);
  return layer1 + layer2;
}

/** ⑦ 玻璃内部那颗星（interior_star）。三向投影 + 「闪」而不是「飘」。 */
float interiorStar(vec4 s) {
  if (uInterior.w < 0.5) return 0.0;
  float phase = fract(uInterior.z * uTime + s.g);
  float twinkle = -1.2 * pow(abs(sin(phase * 6.28318548)), uInteriorColor.w);
  return sat((s.b + twinkle) * s.a * INTERIOR_GAIN);
}

/**
 * ⑧ 水体预设（「MI_P_Object_Water_NoMetal」，逐指令见 「40-layers.wgsl::water_layer」）。
 *
 * **只取 layer1（焦散）这一半，而且按「加一层白流」用，不按「替换固有色」用。**
 * 这是本轮唯一一处**故意偏离汇编**的地方，理由与代价都量过：
 *
 * - 汇编第 342 行 「max r3.xyz, r4, 0」 把这一层写进反照率 「r3」，也就是**替换**固有色；
 *   参考实现也曾把它整层接进发光累加器，四版都比基线差（水灵 0.106 → 0.293、亮度比 0.85 → 1.17）。
 * - 我们照汇编整层替换试过（water_layer 全式）：水蓝蓝一阶整只变成暗青、
 *   二阶身体压到深蓝 —— 因为 layer2 = tonemapInv(基色) × lerp(Color1, Color2, …) × FresnelInt，
 *   而水蓝蓝这几个实例的 FresnelPower 只有 0.277，pow(N·V, 0.277) 在正面就 ≈1 ⇒ 整只乘上
 *   Color2（0.30 的灰），再乘我们的 shade（2~3）也没能补回来。
 * - 实机那条链的「固有色 × 色带」里色带恒 1、没有我们这套两段明暗，所以它能直接替换；
 *   我们这套管线替换就会压暗 —— 参考实现记的「要动 shade 就得连这一层一起动」说的就是这件事。
 *
 * 结论：**保留基色，只把焦散当一层会流动的白纹叠上去**，不改这一族的固有色。
 * 注意它落的是**身体**（_Fx，父链含 Water）：汇编里这一层本来就在身体上，
 * 实机也能看到身体上有圆斑/流纹。带子（_By）上的白色渐变是另一套机制 ——
 * uv_flow_layer，见下面的 uvFlowLayer。
 *
 * 焦散公式照抄汇编（这一半是逐指令的，没有近似）：
 *   c1 = 焦散图.g × CausticsInt      （sRGB 资源自己解码，不解码强 9 倍）
 *   c2 = 采样(同一张图, 卷动 uv + 扰动).r
 *   焦散 = (c1 × c2 + c2) × 0.5
 */
float waterCaustics(vec4 cau, vec4 cau2) {
  if (uFamily6.x < 0.5) return 0.0;
  bool srgb = uFamily2.w >= 0.5;
  float c1 = (srgb ? srgbToLinear(cau.ggg).g : cau.g) * uFamily5.x;
  float c2 = srgb ? srgbToLinear(cau2.rrr).r : cau2.r;
  return (c1 * c2 + c2) * 0.5;
}

/**
 * 炫彩闪点层（70-glassy.wgsl glassy_sparkle）。
 * p 恒小于 1 ⇒ 闵可夫斯基单位球是**凹的四角星**，实机那些亮点不是 bloom。
 */
float glassySparkle(vec2 uv, float patternR, float normalProj) {
  float intensity = uGlassySparkle.z;
  if (intensity <= 0.0) return 0.0;
  float p = sat(2.0 * (patternR - normalProj * uGlassyP0.w)) * GLASSY_SPARKLE_DIST + 0.1;
  vec3 cell = vec3(uv * 20.0 * uGlassySparkle.x, fract(uTime * GLASSY_SPARKLE_DRIFT)) * uGlassySparkle.y;
  vec3 inner = fract(cell);
  vec3 baseCell = floor(cell);
  float best = 1e9;
  for (int z = -1; z <= 1; z++) {
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec3 offset = vec3(float(x), float(y), float(z));
        vec3 cellId = baseCell + offset;
        vec3 hash = fract(sin(vec3(
          dot(cellId, vec3(1.0, 57.0, 113.0)),
          dot(cellId, vec3(57.0, 113.0, 1.0)),
          dot(cellId, vec3(113.0, 1.0, 57.0))
        )) * 43.0);
        vec3 delta = pow(abs(offset - inner + hash), vec3(p));
        best = min(best, min(pow(delta.x + delta.y + delta.z, 1.0 / p), 1.0));
      }
    }
  }
  return max((1.0 - best) * intensity, 0.0);
}

vec2 glassyUv(vec3 n) {
  // ① 折射：原式 「cb6[58].z」 是 「1 / GlobalRefraction」，CPU 侧已算好 eta
  vec3 incident = -viewDir();
  vec3 refracted = refract(incident, n, uGlassyP0.x);
  vec3 hit = vWorldPos + refracted * (uGlassyP0.y * 0.01);

  // ② 屏幕空间 UV，**相对物体中心、不做透视除法**
  vec4 hitClip = projectionMatrix * viewMatrix * vec4(hit, 1.0);
  vec4 centerClip = projectionMatrix * viewMatrix * modelMatrix * vec4(uObjCenter.xyz, 1.0);
  vec2 guv = (hitClip.xy - centerClip.xy) * 0.25 * uGlassyP0.z + vec2(0.5);
  guv += fract(uTime * uGlassyP1.xy);
  // ③ 法线扰动：法线在**相机前向**上的分量
  float normalProj = dot(n, forwardDir());
  guv -= normalProj * uGlassyP0.w;

  return guv;
}

/**
 * 炫彩整层（70-glassy.wgsl glassy_layer）。**整层替换**（BlendWeight = 1）。
 * 「idAlpha」 是 MaskTex.a：门外保持原着色（区域门是「只给部位上色」的来源）。
 */
vec3 glassyLayer(vec3 base, vec3 shaded, vec3 n, float idAlpha, vec4 pattern, vec4 starTexel) {
  if (uGlassyOn < 0.5) return shaded;
  bool season = uGlassyOn > 1.5;
  bool gated = idAlpha >= GLASSY_MIN_ID;

  float normalProj = dot(n, forwardDir());

  // ④ 着色：RedChannel × 花纹.r + GreenChannel × 花纹.g，乘 (BaseColorDetail+1)×FlowIntensity
  vec3 glass = uGlassyRed.rgb * pattern.r + uGlassyGreen.rgb * pattern.g;
  glass *= uGlassyGreen.w;

  // ④′ 赛季那一族（MI_P_Object_SeasonMutation）：BlueChannel 混色 + 金属区
  float seasonMetalZone = 0.0;
  if (season) {
    float curve = pattern.b * uGlassyStick0.w;                 // MixMask 在花纹槽里
    float mm = curve <= 0.0 ? 0.0 : min(pow(max(curve, 0.0), uGlassyStick1.w), 1.0);
    glass = mix(glass, uGlassyStick0.rgb, mm);
    seasonMetalZone = pattern.a >= 0.79 ? 1.0 : 0.0;
  }

  // ⑤ 按固有色亮度调制 —— 炫彩还看得出原宠物明暗结构全靠这一步
  float mean = (base.r + base.g + base.b) * 0.3333;
  float detail = mean <= 0.0 ? 0.0 : min(pow(max(mean, 0.0), uGlassyP1.w), 1.0);
  // ⑤′ 闪点层：加性、不吃亮度门
  glass = glass * detail + glassySparkle(vUv, pattern.r, normalProj);

  // ⑥ 星点层：k 既当覆盖率阈值，又当取色位置 ⇒ 一边涨缩一边换色
  vec4 star = season ? vec4(0.0) : starTexel;
  float theta = fract(uTime * STAR_PHASE_SPEED) * 6.2831855;
  float k = 1.1 * mix(abs(sin(theta)), abs(cos(theta)), star.g);
  float t = sat((star.b * (k - star.r) - 0.01) * 25.0);
  float cover = smoothc(t);
  float ks = sat(k);
  vec3 starColor = mix(uGlassyStick0.rgb, uGlassyStick1.rgb, min(ks * 3.0, 1.0));
  starColor = mix(starColor, uGlassyStick2.rgb, sat(ks * 3.0 - 1.0));
  starColor = mix(starColor, uGlassyStick3.rgb, max(ks * 3.0 - 2.0, 0.0));
  // cover 在原式里乘两次：目标色一次、混合系数一次
  glass = mix(glass, GLASSY_STICK_INTENSITY * cover * starColor, sat(cover + GLASSY_STICK_BIAS));

  // ⑦ 边缘光：花纹的 R 也拌进来，所以那圈光跟着花纹流
  float ndl = dot(LIGHT_DIR, n);
  float rimFresnel = pow(max(1.0 - dot(n, viewDir()), 0.0), 3.0);   // 不取绝对值
  float rimPattern = (2.0 * (pattern.r - 0.5) * ndl + 1.0) * 0.5;
  float halfLambert = (ndl + 1.0) * 0.5;
  float rimLight = ndl <= -1.0 ? 0.02 : (halfLambert * halfLambert * halfLambert - 1.0) * 0.98 + 1.0;
  glass += uGlassyRim.rgb * uGlassyRim.w * rimFresnel * rimPattern * rimLight;

  // ⑧ 玻璃层是显示尺度的值，进来要除以曝光；赛季族本身就是显示尺度，不再除
  float gain = season ? 1.0 : (1.0 / EXPOSURE);
  vec3 outColor = gated ? mix(shaded, glass * gain, GLASSY_BLEND_WEIGHT) : shaded;

  // ⑨ 赛季金属区画在门外面：平涂，但要把光照乘回去（否则一圈死白）
  if (seasonMetalZone > 0.5) {
    float lumBase = max(dot(base, vec3(0.3, 0.59, 0.11)), 1e-3);
    float lumLit = dot(shaded, vec3(0.3, 0.59, 0.11));
    float relight = clamp(lumLit / lumBase, 0.0, 4.0);
    outColor = mix(outColor, uGlassyStick1.rgb * gain * relight, seasonMetalZone);
  }
  return outColor;
}

/* ------------------------------------------------------------------ */
/* 主链（80-main.wgsl shade_main）                                     */
/* ------------------------------------------------------------------ */

${NATIVE_FRAG}

// 脸的种类由 uFlags.x 区分：0 = 不是脸、2 = 网格脸（挑一张卡）、10 + 槽号 = 图集脸（偏 UV）
vec2 faceUvOffset() {
  if (uFlags.x < 9.5) return vec2(0.0, 0.0);
  int slot = int(uFlags.x - 10.0);
  vec4 pair = uFaceUv[slot / 2];
  return (slot & 1) == 0 ? pair.xy : pair.zw;
}

void main() {
  #if NATIVE_FAMILY > 0
    gl_FragColor = nativeShade();
    return;
  #endif
  // ---- 所有采样提到最前面（一致控制流）----
  vec2 uv = vUv + faceUvOffset();
  vec4 tBase = texture2D(map, uv);
  vec4 tMask = texture2D(uMask, vUv);

  vec3 nGeom = normalize(vNormalW);
  vec3 n = mappedNormal(tMask.rg * 2.0 - 1.0, nGeom, vUv, vWorldPos);
  if (!gl_FrontFacing) n = -n;

  // 星贴层：坐标系由 UseNoiseUV0 定（假半透族走相机空间 NDC，再乘屏幕参考尺度）
  vec2 starBase = (uNoiseUv.w > 0.5) ? vUv : (vNdc * 0.5 + vec2(0.5)) * SCREEN_REF;
  vec4 tStar = texture2D(uStarTex, starBase * uStar.xy + uNoiseUv.xy * uTime);

  // 卷动色带
  vec2 bandUv = vUv * uFlow.zw + vec2(uFlow.x, uFlow.y) * uTime;
  vec4 tBand = texture2D(uFlowTex, bandUv);

  // 加性流动层：独立的 UV 与滚动式（fract 包住的是速度那一项）
  vec2 flowSrc = mix(vUv, vUv1, uUvFlowRadial.z);
  if (uUvFlowShape.w > 0.5) {
    vec2 d = flowSrc - uUvFlowRadial.xy;
    flowSrc = vec2(fract(atan(d.y, d.x) * 0.15915494), length(d));
  }
  vec2 flowUv = flowSrc * uFlow.zw + fract(uTime * vec2(uFlow.x, uFlow.y));
  vec4 tUvFlow = texture2D(uFlowTex, flowUv);

  // 水体焦散三次采样。**一律无条件做**（GLSL1 的隐式导数必须在一致控制流里），
  // 并且**不能借 「uFlowTex」** —— 那个槽对有基色的材质绑的是色带图、没色带就绑黑图，
  // c1/c2 会恒为 0，整层等于没画。
  // 第二次采的是**未卷动**的 uv，只取 alpha 当扰动量（alpha 不是颜色，不解码）。
  vec4 tCau1 = texture2D(uCauTex, vUv * uFamily3.xy + fract(uTime * uFamily3.zw));
  vec4 tCauRaw = texture2D(uCauTex, vUv);
  vec4 tCau2 = texture2D(uCauTex, vUv * uFamily4.xy
                         + fract(uTime * vec2(uFamily4.z, uFamily4.w))
                         + vec2(tCauRaw.a * uFamily5.y * 0.5));

  // 球内星：位置在物体空间算（折射），三向投影三次采样
  mat3 toUe = mat3(1.0, 0.0, 0.0,
                   0.0, 0.0, 1.0,
                   0.0, 1.0, 0.0);   // (x,y,z) → (x,z,y)
  vec3 startUe = toUe * vLocalPos;
  vec3 nUe = normalize(toUe * vNormalO);
  vec3 fwdUe = normalize(toUe * vViewO);
  float eta = 1.0 / max(uInterior.x, 0.001);
  vec3 refrDir = refract(fwdUe, nUe, eta);
  float halfExtent = 0.5 * length(uBoundsSize.xyz);
  float march = halfExtent * 0.01 * INTERIOR_DEPTH;
  vec3 pInt = (startUe + refrDir * march) * (INTERIOR_UV_SCALE / max(halfExtent, 0.0001));
  vec3 triBlend = sat3(abs(nUe) * (2.0 * STAR_TRIPLANAR_BLEND + 1.0) - STAR_TRIPLANAR_BLEND);
  vec4 i0 = texture2D(uInteriorTex, pInt.xz);
  vec4 i1 = texture2D(uInteriorTex, pInt.yz);
  vec4 i2 = texture2D(uInteriorTex, pInt.xy);
  vec4 tInterior = mix(mix(i0, i1, triBlend.y), i2, triBlend.z);

  // MatCap（视空间法线查表）。**无条件算**：纯特效层的遮罩也按这套 UV 采。
  vec3 nvView = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  vec2 matcapUv = vec2(nvView.x, -nvView.y) * 0.5 + vec2(0.5);
  float mcStrength = 0.0;
  if (uFlags.w > 0.5) {
    mcStrength = srgbToLinear(vec3(texture2D(uMatcap, matcapUv).r)).r;
  }

  // 纯特效层（水蓝蓝泡泡壳）：遮罩按 MatCap UV 采，噪声**也按同一个 UV** 卷动。
  // 参考实现就是这么写的（「uv = mask_uv * flow.zw + …」）—— 两处 UV 不一致时，壳上的
  // 水流花纹会跟球面的明暗脱开，看着像贴在网格上的一张贴纸。
  vec2 effectUv = uEffectShape.w > 0.5 ? matcapUv : vUv;
  vec4 tEffectMask = texture2D(uEffectMask, effectUv);
  vec4 tEffectNoise = texture2D(uEffectNoise, effectUv * uEffectFlow.zw + uEffectFlow.xy * uTime);

  // 炫彩：花纹 UV 依赖折射落点，先用未扰动的近似采一次；粒子按 UV0 平铺
  vec4 tGlassyMain = texture2D(uGlassyMain, glassyUv(n));
  vec4 tGlassyStar = texture2D(uGlassyStar, vUv * max(uGlassyP1.z, 1e-3));

  // ---- 剔除（采样之后）----
  // 纯特效层到此为止：固有色全是算出来的，不走本体那条光照/编码链。
  // 输出已经是**显示空间 + 预乘 alpha**，所以直接返回，不参与下面的 encode。
  if (uEffectOn > 0.5) {
    gl_FragColor = effectLayer(n, tEffectMask, tEffectNoise);
    return;
  }

  // 网格脸只画卡号等于 uFaceCard 的那一张，其余七张整片剔掉
  if (uFlags.x > 1.5 && uFlags.x < 2.5 && uFaceCard > 0.5) {
    if (abs(floor(vColor.g * 10.0 + 0.5) - uFaceCard) > 0.5) discard;
  }
  bool cutout = uParams.x > 0.5;
  if (cutout && tBase.a < 0.35) discard;

  bool alphaIsOpacity = uParams.z > 0.5;
  // alpha 有三种含义：镂空遮罩 / 不透明度 / 线条遮罩（后者不能剔像素，只能提亮）
  float line = (cutout || alphaIsOpacity) ? 0.0 : tBase.a;
  float detailMask = sat((line - 0.04) * 1.1111);

  // ---- 法线与光照 ----
  float ndl = dot(n, LIGHT_DIR);
  float lit = smoothstep(SHADE_TERM_LO, SHADE_TERM_HI, ndl);
  float shade = mix(0.5, 1.5, lit) + AMBIENT;
  float facing = facingRatio(n);
  float rim = pow(facing, 3.0) * 0.13;
  float genericRim = uFlags.y > 0.5 ? 0.0 : rim;

  // ---- 固有色：色带 → gamma 解码 → 两段明暗 ----
  vec3 albedo = flowBand(tBase.rgb, tBand, tMask.a);
  albedo = pow(max(albedo, vec3(0.0)), vec3(DECODE_GAMMA));

  vec3 glow = vec3(genericRim + uParams.y * detailMask);
  vec3 emissiveLayer = uEmissive.w > 0.0 ? uEmissive.rgb * uEmissive.w * detailMask : vec3(0.0);

  // 加性流动层带一道 ID 门；和自发光层进同一个累加器、末尾一起 saturate
  vec3 uvFlow = uvFlowLayer(vUv, vUv1, vColor.b, detailMask, tUvFlow);
  bool flowGated = uMaskId.z > 0.5 && (tMask.a < uMaskId.x || tMask.a > uMaskId.y);
  vec3 flowLayer = flowGated ? vec3(0.0) : uvFlow;
  glow += (uUvFlowColor.w > 0.0) ? sat3(emissiveLayer + flowLayer) : emissiveLayer;

  // 菲涅尔在 saturate 之后、火系在同一累加器
  glow += fresnelLayer(nGeom);
  glow += fireLayers(nGeom, tBase.rgb, vColor.g, detailMask);
  // 参考 80-main.wgsl 有意关闭水体额外合成；保留已存在的 UVFlow。

  float alpha = alphaIsOpacity ? sat((tBase.a - 0.04) * 1.1111) : 1.0;

  // ---- 玻璃 / 薄纱族 ----
  if (uFlags.y > 0.5) {
    float specCoverage = transSpecCoverage(n);
    float rimCoverage = transRimCoverage(n, uExtra.x, uExtra.z);
    float rimStrength = rimCoverage * uStar.z;
    vec3 specLight = alphaIsOpacity ? uRimColor.rgb * max(specCoverage, 0.0) : vec3(0.0);
    // 几层光是 max 合的，不是相加
    glow += max(specLight,
                max(uMatcapColor.rgb * mcStrength * GLASS_MATCAP_GAIN,
                    uRimColor.rgb * rimStrength * GLASS_RIM_GAIN));
    if (alphaIsOpacity) {
      float covered = max(alpha, specCoverage);
      alpha = mix(covered, alpha, sat(uRimColor.w));
    }
    // rim 与 MatCap 也顶不透明度（不接这行，那两颗球的 alpha 中位 0.000 ⇒ 整个消失）
    alpha = max(alpha, max(rimCoverage, sat(mcStrength)));

    // 幻星族那两颗球：多一层菲涅尔换色，**替换**发光累加器
    if (uFamily6.y > 0.5) {
      float cov = xingFresnelCoverage(nGeom);
      vec3 col = uFamily2.z >= 0.5 ? mix(uFamily1.rgb, uFamily0.rgb, vColor.g) : uFamily0.rgb;
      float w = mix(alpha, sat(cov), uFamily2.w);
      w = mix(w, sat(cov), uFamily3.y);
      w = w + uFamily3.z * (1.0 - 2.0 * w);
      glow = mix(glow, cov * col, sat(uFamily1.w * w));
      alpha = sat(alpha + uFamily3.x * w);
    }

    // 球内那颗星是「混进固有色」，不是加在上面
    albedo = mix(albedo, uInteriorColor.rgb, sat(interiorStar(tInterior)));

    if (!alphaIsOpacity) alpha = clamp(uStar.w, 0.0, 1.0);
  }

  // ---- 星贴层 ----
  vec4 stick = stickLayer(vUv, vec2(0.0), tStar);
  bool fakeTrans = uNoiseUv.w < 0.5;
  // 高质量排列才拿星贴覆盖率顶不透明度；Low 排列在 stick_layer 里已返回空层
  if (alphaIsOpacity && uFlags.y > 0.5 && !fakeTrans && ${HIGH_MATERIAL_QUALITY ? 1 : 0} > 0) {
    alpha = max(alpha, stick.a);
  }
  // 星贴混的是**固有色**（跟着光照一起变），不是已经着色的颜色
  vec3 surfaceAlbedo = fakeTrans ? albedo : mix(albedo, stick.rgb, stick.a);

  // 水体的固有色已经是实机的反照率；焦散那一层是**加性的白纹**（见 waterCaustics），
  // 不再替换固有色，所以 」shade」 保持原样 —— 折半是整层替换时代的老补丁，已经删掉。
  float bodyShade = shade;
  vec3 body = surfaceAlbedo * bodyShade
            * (1.0 + matidSpecular(tMask.a, n));
  // 假半透族那层是加光，不是 lerp 替换（它的星点色比自己身体还暗）
  vec3 stickAdd = fakeTrans ? stick.rgb : vec3(0.0);

  vec3 combined = body + glow + stickAdd;
  // 炫彩整层盖在最后：替换而不是叠加
  combined = glassyLayer(surfaceAlbedo, combined, n, tMask.a, tGlassyMain, tGlassyStar);

  vec3 lin = max(combined, vec3(0.0)) * EXPOSURE;
  float w2 = SHOULDER * SHOULDER;
  lin = lin * (1.0 + lin / w2) / (1.0 + lin);
  vec3 encoded = sqrt(sat3(lin));
  gl_FragColor = vec4(encoded * alpha, alpha);
}
`;

/* ------------------------------------------------------------------ */
/* 描边（90-outline.wgsl 的背扩 + 五档色）                             */
/* ------------------------------------------------------------------ */

export const OUTLINE_VERT = VERT.replace(
  "#include <project_vertex>",
  "transformed += normalize(objectNormal) * uWidth;\n  #include <project_vertex>"
).replace("uniform vec3 uViewO;", "uniform float uWidth;\nuniform vec3 uViewO;");

export const OUTLINE_FRAG = `
precision highp float;
uniform sampler2D map;
uniform sampler2D uOutlineId;
uniform sampler2D uGlassyMain;
uniform float uOutlineRamp;
uniform vec3 uOl0; uniform vec3 uOl1; uniform vec3 uOl2; uniform vec3 uOl3; uniform vec3 uOl4;
uniform vec4 uFlags;
uniform vec4 uParams;
uniform vec4 uFaceUv[4];
uniform float uFaceCard;
uniform float uTime;
uniform float uGlassyOn;
uniform vec4 uGlassyRed;
uniform vec4 uGlassyGreen;
varying vec2 vUv;
varying vec4 vColor;
uniform vec4 uNative[12];
uniform sampler2D uNative0;
uniform vec3 uCamDir;
varying vec3 vNormalW;
void main() {
  vec2 offset = vec2(0.0);
  if (uFlags.x > 9.5) {
    int slot = int(uFlags.x - 10.0);
    vec4 pair = uFaceUv[slot / 2];
    offset = (slot & 1) == 0 ? pair.xy : pair.zw;
  }
  vec4 base = texture2D(map, vUv + offset);
  #if NATIVE_FAMILY == 3
    vec3 n = normalize(vNormalW);
    float ndv = clamp(dot(n,-uCamDir),0.0,1.0);
    vec3 nv = normalize((viewMatrix*vec4(n,0.0)).xyz);
    vec3 mc = texture2D(uNative0,vec2(nv.x,-nv.y)*0.5+0.5).rgb;
    mc = mix(mc/12.92,pow((mc+0.055)/1.055,vec3(2.4)),step(vec3(0.04045),mc));
    if (max(dot(mc,vec3(.3,.59,.11)),pow(max(1.0-ndv,1e-4),max(uNative[5].w,1e-4))) < .3333) discard;
    base.rgb = sqrt(clamp(uNative[0].rgb,0.0,100.0)*0.4816);
  #elif NATIVE_FAMILY == 7
    base.rgb = sqrt(clamp(mix(uNative[0].rgb,uNative[1].rgb,clamp(1.0-vColor.g,0.0,1.0)),0.0,100.0)*0.4816);
  #endif
  float id = texture2D(uOutlineId, vUv).a;
  vec3 pat = texture2D(uGlassyMain, vUv + fract(uTime * vec2(0.08))).rgb;
  if (uParams.x > 0.5 && base.a < 0.35) discard;
  if (uFlags.x > 1.5 && uFlags.x < 2.5 && abs(floor(vColor.g * 10.0 + 0.5) - uFaceCard) > 0.5) discard;
  float slotf = floor(min((1.0-id)*5.0+1.0,5.0));
  vec3 c = uOl0;
  if (slotf > 1.5) c = uOl1;
  if (slotf > 2.5) c = uOl2;
  if (slotf > 3.5) c = uOl3;
  if (slotf > 4.5) c = uOl4;
  vec3 encoded = uOutlineRamp > 0.5 ? sqrt(clamp(c,0.0,100.0)*0.4816) : base.rgb*0.8;
  if (uGlassyOn > 0.5 && uGlassyOn < 1.5 && id >= 0.4) {
    vec3 glass = mix(uGlassyRed.rgb*pat.r,uGlassyGreen.rgb,pat.g);
    encoded = sqrt(max(mix(glass,vec3(1.0),pat.b),vec3(0.0)));
  }
  gl_FragColor = vec4(encoded,1.0);
}
`;
