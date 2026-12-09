/**
 * 炫彩（游戏里 `MDT_GLASS`）的静态配置表。
 *
 * **本文件由 `tools/gen-glassy.py` 从 `图像素材/glassy/glassy.json` 转出，请勿手改。**
 * 那份 json 与参考项目 `rs/glassy_table.rs` 同源（都出自游戏的
 * `COLOR_RANDOM_CONF` / `PARTICLE_RANDOM_CONF` / `HIDDEN_GLASS_CONF`），
 * 本地这份更新：隐藏款 6 只（参考仓库里是 4 只）。
 *
 * 字段含义见 `js/glassy.js::uniformsFor` 与 `src/pet/shader/70-glassy.wgsl`：
 * - `red` / `green` → `RedChannel` / `GreenChannel`（**HDR 系数**，能到 1.6）
 * - `ui1` / `ui2` → 界面色块（显示用，不参与渲染）
 * - `shine` → 闪点层亮度 `StarIntensity`，常规炫彩全表恒为 10
 *   （狂欢怪谈 / 黑白覆盖成 0 ⇒ 那两款不该有亮点，实机也对得上）
 * - 隐藏款 `over` 里是**只覆盖这几个**的标量，没列到的沿用材质自己的值
 */

export const COLORS = [
  {"id": 1, "name": "亮X亮 - 蓝绿", "red": [0.1, 0.1, 1.5], "green": [0.2, 1.0, 0.2], "ui1": "#3c32cf", "ui2": "#83d256", "shine": 10},
  {"id": 2, "name": "亮X亮 - 蓝青", "red": [0.1, 0.1, 1.5], "green": [0.1, 1.0, 1.0], "ui1": "#3c32cf", "ui2": "#3ed7d7", "shine": 10},
  {"id": 3, "name": "亮X亮 - 蓝紫", "red": [0.1, 0.1, 1.5], "green": [0.5, 0.1, 1.0], "ui1": "#3c32cf", "ui2": "#b869ed", "shine": 10},
  {"id": 4, "name": "亮X亮 - 蓝红", "red": [0.1, 0.1, 1.5], "green": [1.6, 0.15, 0.3], "ui1": "#3c32cf", "ui2": "#e5576f", "shine": 10},
  {"id": 5, "name": "亮X亮 - 蓝橙", "red": [0.1, 0.1, 1.5], "green": [1.5, 0.6, 0.0], "ui1": "#3c32cf", "ui2": "#f9c924", "shine": 10},
  {"id": 6, "name": "亮X亮 - 绿青", "red": [0.2, 0.8, 0.1], "green": [0.1, 1.0, 2.0], "ui1": "#83d256", "ui2": "#3ed7d7", "shine": 10},
  {"id": 7, "name": "亮X亮 - 绿紫", "red": [0.2, 1.0, 0.2], "green": [0.5, 0.1, 1.0], "ui1": "#83d256", "ui2": "#b869ed", "shine": 10},
  {"id": 8, "name": "亮X亮 - 绿红", "red": [0.2, 1.0, 0.2], "green": [1.6, 0.15, 0.3], "ui1": "#83d256", "ui2": "#e5576f", "shine": 10},
  {"id": 9, "name": "亮X亮 - 绿橙", "red": [0.2, 1.0, 0.2], "green": [1.5, 0.6, 0.0], "ui1": "#83d256", "ui2": "#f9c924", "shine": 10},
  {"id": 10, "name": "亮X亮 - 青紫", "red": [0.1, 1.0, 1.0], "green": [0.5, 0.1, 1.0], "ui1": "#3ed7d7", "ui2": "#b869ed", "shine": 10},
  {"id": 11, "name": "亮X亮 - 青红", "red": [0.1, 1.0, 1.0], "green": [1.6, 0.15, 0.3], "ui1": "#3ed7d7", "ui2": "#e5576f", "shine": 10},
  {"id": 12, "name": "亮X亮 - 青橙", "red": [0.1, 1.0, 1.0], "green": [1.5, 0.6, 0.0], "ui1": "#3ed7d7", "ui2": "#f9c924", "shine": 10},
  {"id": 13, "name": "亮X亮 - 紫红", "red": [0.5, 0.1, 1.0], "green": [1.6, 0.15, 0.3], "ui1": "#b869ed", "ui2": "#e5576f", "shine": 10},
  {"id": 14, "name": "亮X亮 - 紫橙", "red": [0.5, 0.1, 1.0], "green": [1.5, 0.6, 0.0], "ui1": "#b869ed", "ui2": "#f9c924", "shine": 10},
  {"id": 15, "name": "亮X亮 - 红橙", "red": [1.6, 0.15, 0.3], "green": [1.5, 0.6, 0.0], "ui1": "#e5576f", "ui2": "#f9c924", "shine": 10},
  {"id": 16, "name": "亮X暗 - 浅蓝蓝", "red": [0.4, 0.5, 1.0], "green": [0.1, 0.1, 1.5], "ui1": "#bac8fb", "ui2": "#3c32cf", "shine": 10},
  {"id": 17, "name": "亮X暗 - 浅蓝绿", "red": [0.4, 1.0, 0.2], "green": [0.35, 0.8, 1.2], "ui1": "#bac8fb", "ui2": "#83d256", "shine": 10},
  {"id": 18, "name": "亮X暗 - 浅蓝青", "red": [0.4, 0.5, 1.0], "green": [0.1, 1.0, 1.0], "ui1": "#bac8fb", "ui2": "#3ed7d7", "shine": 10},
  {"id": 19, "name": "亮X暗 - 浅蓝紫", "red": [0.5, 0.1, 1.0], "green": [0.5, 0.6, 1.0], "ui1": "#bac8fb", "ui2": "#b869ed", "shine": 10},
  {"id": 20, "name": "亮X暗 - 浅蓝红", "red": [0.4, 0.5, 1.0], "green": [1.5, 0.15, 0.3], "ui1": "#bac8fb", "ui2": "#e5576f", "shine": 10},
  {"id": 21, "name": "亮X暗 - 浅蓝橙", "red": [0.4, 0.5, 1.0], "green": [1.5, 0.6, 0.0], "ui1": "#bac8fb", "ui2": "#f9c924", "shine": 10},
  {"id": 22, "name": "亮X暗 - 浅绿蓝", "red": [0.5, 1.0, 0.5], "green": [0.1, 0.1, 1.5], "ui1": "#aedfae", "ui2": "#3c32cf", "shine": 10},
  {"id": 23, "name": "亮X暗 - 浅绿青", "red": [0.1, 1.0, 1.0], "green": [0.4181, 1.0, 0.3403], "ui1": "#aedfae", "ui2": "#3ed7d7", "shine": 10},
  {"id": 24, "name": "亮X暗 - 浅绿紫", "red": [0.5, 1.0, 0.5], "green": [0.5, 0.1, 1.0], "ui1": "#aedfae", "ui2": "#b869ed", "shine": 10},
  {"id": 25, "name": "亮X暗 - 浅绿红", "red": [0.5, 1.0, 0.5], "green": [1.5, 0.15, 0.3], "ui1": "#aedfae", "ui2": "#e5576f", "shine": 10},
  {"id": 26, "name": "亮X暗 - 浅青绿", "red": [0.2, 1.0, 0.2], "green": [0.3, 1.0, 1.0], "ui1": "#a8e5e5", "ui2": "#83d256", "shine": 10},
  {"id": 27, "name": "亮X暗 - 浅青紫", "red": [0.6, 1.0, 1.0], "green": [0.5, 0.1, 1.0], "ui1": "#a8e5e5", "ui2": "#b869ed", "shine": 10},
  {"id": 28, "name": "亮X暗 - 浅青红", "red": [0.6, 1.0, 1.0], "green": [1.5, 0.15, 0.3], "ui1": "#a8e5e5", "ui2": "#e5576f", "shine": 10},
  {"id": 29, "name": "亮X暗 - 浅青橙", "red": [0.6, 1.0, 1.0], "green": [1.5, 0.6, 0.0], "ui1": "#a8e5e5", "ui2": "#f9c924", "shine": 10},
  {"id": 30, "name": "亮X暗 - 浅紫青", "red": [0.8, 0.5, 1.0], "green": [0.1, 1.0, 1.0], "ui1": "#dbbceb", "ui2": "#3ed7d7", "shine": 10},
  {"id": 31, "name": "亮X暗 - 浅紫紫", "red": [0.8, 0.5, 1.0], "green": [0.5, 0.1, 1.0], "ui1": "#dbbceb", "ui2": "#b869ed", "shine": 10},
  {"id": 32, "name": "亮X暗 - 浅紫红", "red": [0.8, 0.5, 1.0], "green": [1.5, 0.15, 0.3], "ui1": "#dbbceb", "ui2": "#e5576f", "shine": 10},
  {"id": 33, "name": "亮X暗 - 浅紫橙", "red": [0.8, 0.5, 1.0], "green": [1.5, 0.6, 0.0], "ui1": "#dbbceb", "ui2": "#f9c924", "shine": 10},
  {"id": 34, "name": "亮X暗 - 浅红蓝", "red": [1.0, 0.45, 0.5], "green": [0.1, 0.1, 1.5], "ui1": "#fdcdd3", "ui2": "#3c32cf", "shine": 10},
  {"id": 35, "name": "亮X暗 - 浅红紫", "red": [1.0, 0.45, 0.5], "green": [0.5, 0.1, 1.0], "ui1": "#fdcdd3", "ui2": "#b869ed", "shine": 10},
  {"id": 36, "name": "亮X暗 - 浅红橙", "red": [1.0, 0.45, 0.5], "green": [1.5, 0.6, 0.0], "ui1": "#fdcdd3", "ui2": "#f9c924", "shine": 10},
  {"id": 37, "name": "亮X暗 - 浅橙蓝", "red": [1.0, 0.8, 0.5], "green": [0.1, 0.1, 1.5], "ui1": "#f1d397", "ui2": "#3c32cf", "shine": 10},
  {"id": 38, "name": "亮X暗 - 浅橙绿", "red": [0.2, 1.0, 0.2], "green": [1.0, 1.0, 0.3], "ui1": "#f1d397", "ui2": "#83d256", "shine": 10},
  {"id": 39, "name": "亮X暗 - 浅橙青", "red": [1.0, 0.8, 0.5], "green": [0.1, 1.0, 1.0], "ui1": "#f1d397", "ui2": "#3ed7d7", "shine": 10},
];

export const PARTICLES = [
  {"id": 4, "name": "镂空五角星", "tex": "Tex_PetGlassyStar_006", "tiling": 1.0},
  {"id": 3, "name": "方块", "tex": "Tex_PetGlassyStar_001", "tiling": 2.2},
  {"id": 2, "name": "爱心", "tex": "Tex_PetGlassyStar_002", "tiling": 2.2},
  {"id": 1, "name": "四角星", "tex": "Tex_PetGlassyStar_003", "tiling": 2.2},
];

export const HIDDEN = [
  {"id": 1, "name": "暗夜拾光", "season": true, "pets": [3182], "red": [0.07, 0.03, 0.15, 1.0], "green": [0.9, 0.82, 0.3, 1.0], "mainTex": "T_PetGlassyNoiseS1_001", "starTex": "Tex_PetGlassyStarS1_001", "stick": [[1.0, 0.0, 0.7, 1.0], [0.4, 0.0, 1.0, 1.0], [0.4, 0.42, 1.0, 1.0], [1.0, 0.95, 0.45, 1.0]], "over": {"global_depth": 100.0, "global_refraction": 2.0, "main_tex_flow_x": 0.1, "main_tex_flow_y": 0.1, "normal_effect_amount": 0.5, "star_intensity": 1.0}},
  {"id": 2, "name": "狂欢怪谈", "season": true, "pets": [3735], "red": [0.4, 0.04, 0.04, 1.0], "green": [0.03, 0.01, 0.01, 1.0], "mainTex": "T_PetGlassyNoiseS2_003", "starTex": "Tex_PetGlassyStarS2_002", "stick": [[0.9462, 0.0636, 0.0214, 1.0], [0.3, 0.2, 0.2, 1.0], [0.24, 0.27, 0.3, 1.0], [0.5, 0.6, 0.8, 1.0]], "over": {"global_depth": 100.0, "global_refraction": 1.1, "main_tex_flow_x": 0.0, "main_tex_flow_y": 0.0, "star_intensity": 0.0}},
  {"id": 3, "name": "铅字幻梦", "season": true, "pets": [3230, 3231, 3232, 3233], "red": [1.0, 1.5, 0.1, 1.0], "green": [1.0, 0.16, 0.45, 1.0], "mainTex": "T_PetGlassyNoiseS3_001", "starTex": "T_PetGlassyStarS3_001", "stick": [[0.9462, 0.0636, 0.0214, 1.0], [0.67, 1.0, 0.49, 1.0], [1.0, 0.45, 0.91, 1.0], [0.55, 1.0, 0.19, 1.0]], "over": {"base_color_detail": 0.3, "global_depth": 100.0, "global_refraction": 0.0001, "main_tex_flow_y": 0.0, "main_tex_tiling": 3.0, "normal_effect_amount": 0.0}},
  {"id": 4, "name": "月涌狂想", "season": true, "pets": [3763], "red": [0.18, 0.22, 0.26, 1.0], "green": [0.5, 0.5, 0.5, 1.0], "mainTex": "T_PetGlassyNoiseS4_001", "starTex": "T_PetGlassyStarS4_001", "stick": [[0.9462, 0.0636, 0.0214, 1.0], [0.3, 0.67, 1.0, 1.0], [0.55, 0.45, 0.2, 1.0], [0.17, 0.13, 0.02, 1.0]], "over": {"base_color_detail": 0.1, "normal_effect_amount": 0.2, "star_density": 20.0, "star_intensity": 10.0, "star_tiling": 1.0}},
  {"id": 5, "name": "圣龙宝藏", "season": true, "pets": [3798], "red": [0.0, 0.02, 0.17, 1.0], "green": [0.4, 0.0, 0.0, 1.0], "mainTex": "T_PetGlassyNoiseS5_001", "starTex": "T_PetGlassyStarS5_001", "stick": [[1.0, 0.0, 0.0, 1.0], [0.2, 0.15, 0.0, 1.0], [0.55, 0.45, 0.2, 1.0], [0.95, 1.0, 0.95, 1.0]], "over": {"base_color_detail": 0.1, "global_refraction": 0.001, "main_tex_flow_y": 0.05, "main_tex_tiling": 4.0, "normal_effect_amount": 0.01, "refract_uv_mode": 1.0, "rim_color": [5.0, 0.0, 0.0, 1.0], "star_density": 5.0, "star_intensity": 0.5, "star_tiling": 1.0}},
  {"id": 1000, "name": "黑白", "season": false, "pets": [], "red": [0.6, 0.6, 0.6, 1.0], "green": [0.015, 0.015, 0.015, 1.0], "mainTex": "T_PetGlassyNoiseHB_003", "starTex": "Tex_PetGlassyStar_005", "stick": [[0.9462, 0.0636, 0.0214, 1.0], [1.0, 1.0, 1.0, 1.0], [0.5, 0.5, 0.5, 1.0], [0.01, 0.01, 0.01, 1.0]], "over": {"global_depth": 100.0, "global_refraction": 1.1, "main_tex_flow_x": 0.0, "main_tex_flow_y": 0.1, "star_intensity": 0.0}},
];
