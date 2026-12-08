# STATE — DBDraw

更新时间：2026-12-08 21:10

## 进度

- 当前：**Step 0 完成**（CI 远端实跑除外）；下一步 Step 1（模型、撤销、文件会话）。
- Step 0 证据与本机实测数值：
  - 工具链：`rustc 1.100.1 (20ddd0171 2026-11-25)`、`cargo 1.100.1 (3acc79c0c 2026-11-05)`；Node v26.13.0、pnpm 10.33.0。
  - `pnpm test`：1 个测试文件 / 1 个测试通过。
  - `pnpm tauri dev`：CGWindowList 读到 `owner=dbdraw title=DBDraw`，窗口为空白页；截图见会话。
  - `pnpm tauri build`：exit 0；`DBDraw.app` 3.95 MiB（`du -sh` 4.0M），`DBDraw_0.1.0_aarch64.dmg` 1.86 MiB（1.9M）。
  - 冷启动：862 ms。方法为 `open -a DBDraw.app` 到 CGWindowList 首次出现窗口；构建后首次启动，不是重启系统后的冷启动，Step 8 按正式定义重测。
  - `pnpm list --depth 0`：TypeScript 6.0.3、Vite 8.4.2、React 19.3.1、React Flow 13.0.3、dagre 3.1.4、zustand 5.1.0、Vitest 5.1.2、ESLint 10.16.0、Prettier 3.10.2、Tauri CLI 2.13.0、Tauri API 2.13.0。
  - `pnpm install --frozen-lockfile`、`pnpm lint`、`pnpm build` 均 exit 0。
  - `AGENTS.md`、`docs/PLAN.md`、`.planning/STATE.md` 复制脚手架后仍存在。
- 下一步：Step 1 —— 模型 v0、store、undo、序列化/校验/迁移骨架、Rust 文件会话。

## 决策

| 日期 | 决策 | 理由 |
|---|---|---|
| 2026-12-08 | macOS 单平台；Tauri 2 + WKWebView + React/TS | 轻、Retina 清晰；Windows 以后可复用前端 |
| 2026-12-08 | 只做 MySQL 9 方言 | 本机 9.x；NAS 版本仍待验证 |
| 2026-12-08 | 关系只做 1:N；N:M 用一键中间表 | 避免半吊子 N:M 与错误 DDL |
| 2026-12-08 | 中间表：`id` + 两侧同类型外键 + 唯一索引 + CASCADE | 关联行随父行消失；类型不写死 |
| 2026-12-08 | dagre 自动布局，不承诺零交叉 | 有环图零交叉无解 |
| 2026-12-08 | 单文件 `.erd.json`，无项目/工作区概念 | “轻”的核心 |
| 2026-12-08 | Java 三模板：plain（可 Lombok）/ JPA / MyBatis-Plus | 后端栈未定，覆盖三种用法 |
| 2026-12-08 | MIT；不抄 PDMaas（AGPL）；不做 Excel 导入、反拉、建库账号、diff、多层、分支、多 schema | 使用率为 0，保持范围锁；剪贴板粘贴保留 |
| 2026-12-08 | 画布用 `@xyflow/react`，不引入 UI 组件库与 X6 | 少依赖、可控外观 |
| 2026-12-08 | 修订：文件 IO 走 Rust 会话 token，不启用宽 scope 的 fs 插件；生产 CSP 非 null | 让“只能读写 dialog 选择路径”有可执行落点 |
| 2026-12-08 | 修订：保存原子写 + `.bak`；草稿带 `baseMtime/baseHash`；单实例 + 外部修改检测 | 单文件是唯一真相，先保证不丢数据 |
| 2026-12-08 | 修订：`schemaVersion` 开发期 0，Step 5 后冻结 1 | 避免模型缺口反复迁移 |
| 2026-12-08 | 修订：整数不输出 display width；`BOOLEAN` 逻辑类型输出 `TINYINT` | MySQL 9.7 已弃用整数 display width |
| 2026-12-08 | 修订：真库固定 `dbdraw_test` + `~/.my.cnf`；DROP 反向拓扑 | 避免 1045/1046/3730 与误写库 |
| 2026-12-08 | 修订：类型能力矩阵为 UI/DDL/Java 单一来源 | 防止 PDMaas 式 BINARY 长度错误重演 |
| 2026-12-08 | 修订：golden 用 `toMatchFileSnapshot`/`UPDATE_GOLDEN=1` + 真库第二 oracle | 普通 `-u` 不更新普通文件 |
| 2026-12-08 | 修订：实际版本以 Step 0 `pnpm list` 为准；React Flow 13 / dagre 3 / Vite 8 / Vitest 5 | 文档原版本已过期 |
| 2026-12-08 | 修订：Step 0 先 `git init`；脚手架只在 `/tmp` 生成后复制回仓库 | `create-tauri-app -f` 会删除非空目录内容 |
| 2026-12-08 | Step 0 脚手架在 `/tmp/dbdraw-scaffold` 生成后复制；根 `.gitignore` 不被覆盖 | 保护 AGENTS/docs/.planning 与自建忽略规则 |
| 2026-12-08 | 生产 CSP 非 null，另设 `devCsp` 放行 Vite HMR；删除 `opener` 依赖与权限，capabilities 仅 `core:default` | 满足安全红线且不破坏开发态 |
| 2026-12-08 | 额外安装 `typescript-eslint` / `@eslint/js` / `globals`（dev-only） | ESLint 10 无 TS 解析器；`pnpm lint` 需真实覆盖 `.ts/.tsx`。属计划清单外的 dev 依赖，待用户确认 |
| 2026-12-08 | CI 用 pnpm 10.33.0 + Node 24，步骤 `install --frozen-lockfile`/`test`/`build` | 与计划判据一致；本地无 remote，尚未在 GitHub 实跑 |

## 阻塞

- **CI 判据“PR 上绿”无法本地验证**：仓库没有 remote，全局规则又禁止推远端。需用户决定：授权建远端并推 PR，或接受“本地等价命令通过（frozen install + test + build）”作为 Step 0 CI 证据。
- **MySQL root 认证失败**：`mysql -uroot -e 'SELECT VERSION()'` → `ERROR 1045`；无 `~/.my.cnf` / `~/.mylogin.cnf`。Step 5 前需建 `dbdraw_test` 库与受限用户，凭据放 `~/.my.cnf`（600）。

## 风险

- 100 表 + React Flow 的拖动性能未实测；Step 3 用 fixture 量化，记录 FPS/p95。
- 内存 150MB 需按 app + WebContent 汇总测；只看 app RSS 会假通过。
- MySQL 9.7.4 为 innovation release；NAS 版本未验证；DDL 以 `dbdraw_test` 真库为准。
- Java 17 为生成基线；JPA/MP 编译需 test 依赖，不能只人工看。
- 类型矩阵 / Java 映射 / DDL 三处需同源；新增类型必须同时改矩阵、快照、真库测试。
- 复合 PK、无 PK、unsigned、ENUM 带逗号等边界已有规则，但需测试固化。
- `fixtures/golden/` 更新依赖 `toMatchFileSnapshot`/`UPDATE_GOLDEN=1`；手工改 golden 必须走真库验证。
- Step 0 冷启动 862 ms 为构建后首次、非系统重启后测量；Step 8 需按“重启后到首帧”正式复测。
