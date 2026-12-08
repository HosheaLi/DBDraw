# STATE — DBDraw

更新时间：2026-12-08

## 进度

- 当前：**Step 0 未开始**（环境与仓库基线）。
- 已完成：设计定稿；按 2026-12-08 验收意见修订 `AGENTS.md` / `docs/PLAN.md`（C1–C3、H2–H15、M1、M3–M17、L1–L8）；H1（目标-手段/砍范围）与 M2（排期）未纳入。
- 下一步：`git init` + 基线提交 → 装 rustup → 在 `/tmp/dbdraw-scaffold` 生成脚手架并复制回仓库（**禁止在仓库根用 `-f`**）→ 跑 Step 0 判据，结果写回本文件。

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

## 阻塞

- **Rust 未安装**：`rustc: command not found`，`~/.cargo` 与 `~/.rustup` 均不存在。Step 0 第一件事装 rustup stable。
- **MySQL root 认证失败**：`mysql -uroot -e 'SELECT VERSION()'` → `ERROR 1045`；无 `~/.my.cnf` / `~/.mylogin.cnf`。需建 `dbdraw_test` 库与受限用户，凭据放 `~/.my.cnf`（600）。
- **Tauri 2 在 macOS 27.2.1 / Xcode 27.2 的构建未验证**：Rust 装完后跑 `pnpm tauri build`；失败把原始报错写进本文件。
- **版本漂移**：文档原 Vite 7 / Vitest 3 / React Flow 12 / dagre 1 / TypeScript 5 已过期；Step 0 以 `pnpm list --depth 0` 落盘为准。
- **脚手架删除风险**：`create-tauri-app -f` 在非空目录会删除 AGENTS/docs/.planning（/tmp 实测）；已改为 `/tmp` 生成 + 复制回仓库，Step 0 前先 `git init` 基线。

## 风险

- 100 表 + React Flow 的拖动性能未实测；Step 3 用 fixture 量化，记录 FPS/p95。
- 内存 150MB 需按 app + WebContent 汇总测；只看 app RSS 会假通过。
- MySQL 9.7.4 为 innovation release；NAS 版本未验证；DDL 以 `dbdraw_test` 真库为准。
- Java 17 为生成基线；JPA/MP 编译需 test 依赖，不能只人工看。
- 类型矩阵 / Java 映射 / DDL 三处需同源；新增类型必须同时改矩阵、快照、真库测试。
- 复合 PK、无 PK、unsigned、ENUM 带逗号等边界已有规则，但需测试固化。
- `fixtures/golden/` 更新依赖 `toMatchFileSnapshot`/`UPDATE_GOLDEN=1`；手工改 golden 必须走真库验证。
