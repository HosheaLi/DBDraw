# perf — DBDraw

> 只记录实测数值与测法；目标值来自 `docs/PLAN.md` §6。测量环境：macOS 27.2.1（arm64）、Tauri 2 dev（debug build）+ WKWebView、`pnpm tauri dev`。
> 生产构建不包含 dev-only 计时（`import.meta.env.DEV` 分支会被 Vite 剔除）。

## Step 3（2026-12-09）

### 100 表 fixture

- 生成：`pnpm gen:fixture`（`scripts/gen-fixture.ts`，固定种子 `20261208`），产物入库 `fixtures/100tables.erd.json`。
- 规模：100 张表、73 条关系（含 3 条自引用）、216,285 字节（约 216 KB）。

| 指标 | 数值 | 测法与来源 |
|---|---|---|
| 模型侧解析 + schema 校验 + 建节点/关系线 | p50 **1.2 ms**（样本 3.2 / 1.5 / 1.2 / 0.8 / 0.7 ms） | `pnpm test` → `src/canvas/perf.test.ts`，`performance.now()` 包住 `parseProject` + `buildTableNodes` + `buildRelationEdges`，5 次取 p50 |
| 真机打开（100 表）：解析 | **2 ms** | dev 状态栏：`已打开 …（解析 X ms · 到首帧 Y ms）`，截图 `/tmp/dbdraw-step3-31.png` |
| 真机打开（100 表）：到首帧 | **100 ms** | 同上；从 `parseProject` 开始到 replaceProject 后的双 `requestAnimationFrame`，不含系统文件对话框 |
| 真机打开（3 表） | 解析 0–2 ms · 首帧 23–47 ms | 同一 dev 状态栏，多次打开记录 |
| 拖动节点 FPS（100 表） | **61 FPS** | dev 徽标（拖拽期间 rAF 采样，拖拽结束显示平均帧率），截图 `/tmp/dbdraw-step3-32.png`；受 60 Hz 刷新上限约束 |
| 拖动节点 FPS（3 表） | 61 FPS | 同上，`/tmp/dbdraw-step3-22.png` |

判据对照（PLAN Step 3）：100 表打开 <1 s → 实测首帧 100 ms，通过；拖动 FPS 已记录。

### 说明与边界

- FPS 徽标只统计 `requestAnimationFrame` 回调次数，反映渲染循环是否被阻塞，不区分合成器丢帧；真实手感仍以人工拖拽为准。
- “到首帧”包含 React 提交与 React Flow 首次测量，不包含 WebView 首帧合成与系统文件选择耗时。
- 3 表项目里曾观察到 61 FPS 与 100 表相同，说明当前规模下瓶颈不在节点数量；Step 7 加 dagre 布局后需重测。
- 100 表首次打开首帧 100 ms；同会话内 3 表项目重开为 0–2 ms 解析 / 23–47 ms 首帧，反映项目规模与 JIT 状态差异，均按实测记录。
