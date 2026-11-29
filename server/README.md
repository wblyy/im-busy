# 生成服务：接一个图像编辑模型

## 为什么线上会失败

页面里 `camera-capture.js` 调的是自己域名下的 `POST /api/generate`：

```js
const GENERATE_ENDPOINT = import.meta.env?.VITE_GENERATE_ENDPOINT || '/api/generate'
```

而线上是 GitHub Pages，**纯静态托管，没有任何服务端**。所以这个请求被 CDN 直接拒掉：

```
POST https://wblyy.github.io/im-busy/api/generate  → 405
GET  https://wblyy.github.io/im-busy/api/generate  → 404
```

不是模型挂了，是"模型那一层"从来没被部署上去。年初能跑，是在 Capy 的 sandbox 里跑着
一个 `server.js`（它才是 `/api/generate` 的实现），本地预览有后端；一旦发布成静态站点，
那条链路就断了。

## 三种接法

| 方案 | 密钥放哪 | 适合 | 成本 |
| --- | --- | --- | --- |
| **Cloudflare Worker**（本目录 `worker.js`） | Worker 环境变量 | 推荐，免费额度够个人产品 | 免费额度 10 万次/天 |
| Vercel / Netlify Function | 平台环境变量 | 已有这些账号 | 免费额度 |
| 直接前端调 provider | 前端打包进去 | ❌ 仅供本地验证，绝不能上线 | — |

`worker.js` 是标准 Web 标准写的，Vercel/Netlify 稍微包一层也能用。

## 支持的模型

| PROVIDER | 模型 | 单价 | 开通 |
| --- | --- | --- | --- |
| `fal` | FLUX.1 Kontext [pro] | $0.04 / 张 | fal.ai 注册，绑卡 |
| `gemini` | Gemini Flash Image（nano banana） | ~$0.04–0.06 / 张（1K） | Google AI Studio 拿 key |
| `ark` | 火山方舟 Seedream 4.0 | ~¥0.2–0.3 / 张 | 火山引擎实名 + 充值 |
| `mock` | 回显上传图 | 0 | 本地联调用 |

三家里 **Seedream 4.0 / nano banana 的"保持人物、换场景"效果最好**，Kontext 最便宜且 API 最简单。
国内支付方便的是 `ark`，海外卡方便的是 `fal` / `gemini`。

## 本地验证（不用部署）

```bash
# 1) 用真 key 起代理（端口 8787，和 mock 一致）
PROVIDER=fal FAL_KEY=xxxx node server/live.mjs

# 2) 另一端起前端
npm run dev        # http://127.0.0.1:5173/im-busy/

# 3) 页面里点「做个自己的」→ 上传/拍照 → 看生成结果
```

没有 key 时用 `PROVIDER=mock`，链路一样能走通（回显上传图），用来验证 UI 和保存流程。

## 部署 Worker

```bash
cd server
npx wrangler login
npx wrangler deploy
npx wrangler secret put FAL_KEY          # 或 GEMINI_API_KEY / ARK_API_KEY
```

`wrangler.toml` 里改三处：

- `PROVIDER`：`fal` / `gemini` / `ark`
- `ALLOWED_ORIGINS`：加上你的 Pages 域名（默认已含 `https://wblyy.github.io`）
- `DAILY_LIMIT`：每 IP 每天次数，防跑飞（默认 30）

部署完会得到 `https://im-busy-gen.<subdomain>.workers.dev`。然后构建时指过去：

```bash
VITE_GENERATE_ENDPOINT="https://im-busy-gen.<subdomain>.workers.dev/generate" npm run build
./scripts/publish.sh "wire the image model"
```

## 接口契约

前端发送：

```json
{
  "image": "data:image/jpeg;base64,…",
  "sceneId": "meeting",
  "sceneName": "In a Meeting",
  "sceneCategory": "work",
  "hint": "拍一下你们公司的会议室"
}
```

Worker 返回：

```json
{ "image": "data:image/jpeg;base64,…", "provider": "fal" }
```

失败时返回 `{ "error": "…" }` 和 4xx/5xx。前端对 404/405 会显示"生成服务还没接上"，
其它错误显示"生成失败，点击重试"。

**必须返回 data URL**，不能返回远程图片链接：页面要把它画进 canvas 才能写 EXIF，
跨域图片会污染 canvas，保存会失败。Worker 里已经把 provider 返回的 URL 下载并转成 base64。

## 提示词

`worker.js` 里的 `SCENE_PROMPTS` 给 24 个场景各写了一句英文场景描述，`buildPrompt()`
再拼上"保持人物身份不变 / 只改环境与光线 / 像手机实拍 / 不要文字水印"。

测试 `tests/worker.test.js` 会检查 24 个场景都有提示词，加场景时不会漏。
