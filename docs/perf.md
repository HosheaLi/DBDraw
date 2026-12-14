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

## Step 7（2026-12-09）

### 100 表 dagre 布局

- 测法：`pnpm test` → `src/layout/layout.test.ts`；对 `fixtures/100tables.erd.json` 调 `layoutProject` 5 次取 p50/p95，计时只含 dagre 布局与坐标计算，不含 React 渲染。
- 环境：Node 26.13.0 / arm64；jsdom 测试环境，不是 WKWebView 渲染耗时。

| 指标 | 数值 | 说明 |
|---|---|---|
| 布局耗时 p50 | **16.1 ms**（多次运行 9–16 ms） | 样本量 5；同一测试多次运行波动明显 |
| 布局耗时 p95 | **24.1 ms**（多次运行 13–24 ms） | 5 次取最大；远低于 500 ms 目标 |
| 浏览器内同 fixture | p50 **9.3 ms** / p95 **18 ms** | Chrome + Vite dev，`layoutProject` 直接调用；作为 WKWebView 的旁证 |
| 中心连线近似交叉数 | **270** | `countEdgeCrossings` 用节点中心直线近似，只作趋势基线，不承诺零交叉 |

### 布局规则

- 父表在子表上方（`rankdir=TB`，边为父→子）；自引用不参与分层。
- 节点尺寸由字段数与折叠状态计算：宽 240px，表头 31px，字段行 20px，折叠/空表摘要 26px。
- 孤立表（无任何关系）在连通分量下方按 `ceil(sqrt(n))` 列网格排列，行高取该行最高节点。
- 全量重排只改 `x/y`，一次 `updateProject` = 一条 undo；布局后自动适配窗口。

## 2026-12-14 复测（当前工作树）

- 环境：macOS 27.2.1（arm64）、Node 26.13.0、pnpm 10.33.0、Rust 1.100.1；`pnpm test`（Vitest/jsdom）。
- 100 表 dagre 布局本次输出：**p50 11.7 ms / p95 14.3 ms / crossings 270**（5 次采样，同一测试多次运行有 9–24 ms 波动；不是 WKWebView 渲染耗时）。
- 生产构建（`pnpm tauri build`，release）：`DBDraw.app` **4.49 MiB**、`DBDraw_0.1.0_aarch64.dmg` **2.23 MiB**；Vite 前端产物 JS 654.91 kB（gzip 206.25 kB）、CSS 36.07 kB（gzip 6.80 kB）。
- 启动测量（`scripts/measure-startup`，未重启系统，因此只是热启动）：**1107 ms**；正式“重启后到首帧”冷启动仍需重启复测，不能与白屏时期的 855 ms 混用。
- 说明：本次复测只记录数值，不改变 `docs/BASELINE.md` 中的布局规则与 `docs/PLAN.md` 的目标。
