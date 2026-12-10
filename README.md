# 洛克王国：世界 · 精品卡包概念店

一个基于 Three.js 的 3D 概念店互动站点：在复古商店街场景里拆卡包、集图鉴、召唤宠物、黑胶点歌。

**在线体验：<https://nl1492.github.io/roco-boutique-shop/>**

> 国内网络访问时，若页面长时间停在 `LOADING` 或提示 `Failed to fetch`，通常是 CDN/边缘节点被阻断所致，可切换网络重试。

## 功能

- **3D 商店街**：Toon/Cel 风格渲染、动态光照、屏幕空间描边、后期处理。
- **拆卡包**：卡包开封动画、全息卡片展示、稀有度与箔面效果。
- **图鉴收集**：706 只宠物图鉴、背包管理、卡组与藏品浏览。
- **宠物召唤**：UE 风格宠物模型（骨骼、材质、描边）在店内实时渲染与跟随。
- **黑胶点歌**：内置曲目清单与播放器，支持切歌与试听。
- **照片墙**：场景内拍照与展示。

## 技术栈

- 原生 ES Modules + Three.js（`lib/GLTFLoader.js` 等）
- 无构建步骤，静态托管即可运行
- 资源保护：Cloudflare Worker 鉴权 + AES-256-GCM 加密容器（`.rkbin`）
- 对象存储：Backblaze B2 私有桶

## 架构

```text
浏览器 (GitHub Pages 静态前端)
        │  1. GET /api/session  → 短期会话 token + 会话掩码密钥
        │  2. GET /api/asset/*.rkbin?t=token
        ▼
Cloudflare Worker (vault.rocodrawer.dpdns.org)
        │  校验 Origin 白名单 / token / 限流 / 扩展名
        │  边缘缓存 (Cache API, 5 分钟)
        ▼
Backblaze B2 私有桶 (model-glb)
        │  S3 兼容 API + SigV4 签名
        ▼
浏览器内存中解密 (AES-256-GCM) → Three.js GLTFLoader.parseAsync()
```

- 前端只持有短期 token 与会话掩码密钥，仓库中不包含任何明文密钥。
- 模型与贴图在构建期加密为 `.rkbin`，公开仓库里只有代码与 UI 资源。
- 静态资源走 GitHub Pages，敏感资产走 Worker + B2，两者解耦。

## 本地开发

```powershell
# Python 3
python server.py
# 打开 http://127.0.0.1:8788
```

或双击 `启动网页.cmd`。

本地开发时 `deploy-config.js` 的 `workerBaseUrl` 留空即可，前端会直接读取本地 `assets/` 下的普通 `.glb` 与图片：

```js
export const DEPLOY_CONFIG = {
  workerBaseUrl: '',
};
```

## 部署配置

线上环境在 [`deploy-config.js`](deploy-config.js) 中指定 Worker 入口：

```js
export const DEPLOY_CONFIG = {
  workerBaseUrl: 'https://vault.rocodrawer.dpdns.org',
};
```

Worker 侧配置位于 `../deploy/cloudflare-worker/`：

- `wrangler.toml`：`ALLOWED_ORIGINS`、`B2_BUCKET`、`B2_ENDPOINT`
- Secrets（`wrangler secret put`）：`ASSET_ENC_KEY`、`SESSION_SECRET`、`B2_KEY_ID`、`B2_APP_KEY`

## 资源更新流程

1. 原始模型放入 `assets/` 对应目录。
2. 用加密工具生成 `.rkbin`：

   ```powershell
   node ../tools/encrypt-assets.mjs
   ```

3. 上传到 B2 私有桶（断点续传、已存在对象自动跳过）：

   ```powershell
   node ../tools/upload-b2.mjs
   ```

4. 推送前端代码，GitHub Pages 自动重建。

B2 凭据保存在本地 `../deploy/.b2-keys.secret`，不会进入仓库。

## 目录结构

```text
web/
├─ index.html            # 页面骨架与加载层
├─ main.js               # 场景装配、交互主逻辑
├─ asset-vault.js        # 会话、解密、加密资产加载
├─ spirit-3d.js          # 宠物模型加载与材质/描边
├─ backpack-ui.js        # 图鉴与背包界面
├─ holo-opener/          # 卡包开封与全息卡展示
├─ pack-catalog.js       # 卡包、图鉴、稀有度数据
├─ music-player.js       # 黑胶播放器
├─ photo-wall.js         # 照片墙
├─ shop-pet.js           # 店内宠物行为
├─ lib/                  # Three.js 与加载器
├─ assets/               # 场景清单、UI 资源（模型不入库）
└─ server.py             # 本地静态服务器 (8788)
```

## 说明

- 仓库仅包含前端代码与 UI 资源；`*.glb`、`*.rkbin`、`assets/models/`、`assets/spirits_3d/` 已在 `.gitignore` 中排除。
- 站点中的宠物名称、图鉴数据等仅用于个人学习与同人展示，相关版权归原权利人所有。
