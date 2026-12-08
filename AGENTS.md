# AGENTS.md — DBDraw

> 个人自用的 macOS 单机数据库建模工具，MIT 开源，不商业化。
> 通用条款见全局 `~/.dsh/AGENTS.md`；此处只记本项目的事实、命令、目录与红线。
> 2026-12-08 按验收意见修订；本次未纳入目标-手段/排期两项，详见 `docs/PLAN.md` §9。

## 1. 技术栈与版本

- 目标平台：macOS 27.2.1（arm64），单平台。Tauri 2 + WKWebView（系统自带，不打包 Chromium）。
- 前端：React 19 + TypeScript 6（脚手架 `~6.0.3`；7.x 未在 Tauri 模板验证）+ Vite 8；画布 `@xyflow/react` 13；状态 `zustand` 5；布局 `@dagrejs/dagre` 3；测试 Vitest 5。
- 2026-12-08 实测：`create-tauri-app` 脚手架声明 TypeScript `~6.0.3` / Vite `^8.0.16` / React `^19.1.0`，安装后为 6.0.3 / 8.4.2 / 19.3.1；npm 最新 Vite 8.4.2、Vitest 5.1.2、React Flow 13.0.3、dagre 3.1.4、TypeScript 7.0.2。React Flow 12→13、dagre 1→3 有 breaking change，升降级前先读 changelog。
- 实际版本以 Step 0 落盘的 `package.json` / `Cargo.toml` 与 `pnpm-lock.yaml` / `Cargo.lock` 为准；用 `pnpm add -E` 精确锁版本，lockfile 入库。升级大版本前先跑完 `pnpm test`。
- 数据库方言：仅 MySQL 9；客户端实测 9.7.4，服务端版本待 `SELECT VERSION()` 确认；NAS 版本未验证。
- 产物：单文件 `.erd.json`；`CREATE TABLE` 脚本；Java 实体（POJO / JPA / MyBatis-Plus）。
- 环境实测（2026-12-08）：Node v26.13.0、pnpm 10.33.0、Xcode 27.2、Java 17.0.20、MySQL 客户端 9.7.4；Rust stable 1.100.1 / cargo 1.100.1（rustup 安装）；Tauri CLI 2.13.0。Tauri 2 在 macOS 27.2.1 / Xcode 27.2 上已跑通 `pnpm tauri dev` 与 `pnpm tauri build`（Step 0 判据）。

## 2. 启动与验证命令

```bash
# 仓库（首次）：先有基线，任何脚手架/批量操作前都先提交
git init
git add AGENTS.md docs .planning
git commit -m "chore: 初始化仓库与三件套"

# 环境
pnpm install
pnpm tauri dev
pnpm test
pnpm lint
pnpm build
pnpm tauri build
cargo check --manifest-path src-tauri/Cargo.toml
```

真库验证（固定用专用 `dbdraw_test` 库；密码不入库）：

```bash
# 一次性：建库/用户（root 密码用 -p 交互输入；dbdraw 密码替换 <password>，不要写进仓库/命令历史）
# 这条只用 root 建库/授权；日常验证用 dbdraw 用户，不要用 root。
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS dbdraw_test; CREATE USER IF NOT EXISTS 'dbdraw'@'localhost' IDENTIFIED BY '<password>'; GRANT ALL PRIVILEGES ON dbdraw_test.* TO 'dbdraw'@'localhost'; FLUSH PRIVILEGES;"

# 凭据放 ~/.my.cnf（chmod 600），不要提交
# [client]
# user=dbdraw
# password=<password>

mysql --defaults-extra-file="$HOME/.my.cnf" dbdraw_test < fixtures/golden/types.sql
# 完整验证用 scripts/verify-ddl：内部 drop/recreate dbdraw_test，按 types→relations→middle-table 顺序执行，再用 information_schema 比对
```

- `mysql -uroot` 在本机实测 `ERROR 1045`，不要再用无密码 root 命令；也不要省略库名（会 `ERROR 1046`）。
- 验证脚本必须先 drop/recreate `dbdraw_test`，避免残留表导致假通过。
- 生成脚本默认不带 `DROP`；勾选后按反向拓扑删表，或临时 `SET FOREIGN_KEY_CHECKS=0` 并用 `@OLD` 恢复。

## 3. 目录职责

| 路径 | 职责 |
|---|---|
| `src/model/` | 类型定义、store、undo、序列化、迁移、校验；唯一数据真相 |
| `src/canvas/` | React Flow 封装、表节点、关系线、拖拽建关系 |
| `src/grid/` | 行内编辑网格、TSV 粘贴解析、类型/长度/unsigned 输入 |
| `src/ddl/` | MySQL 9 方言、类型能力矩阵、DDL 拼装、information_schema 比对 |
| `src/codegen/java/` | 三种 Java 模板、类型映射、命名清洗、导出 |
| `src/layout/` | dagre 自动布局 |
| `src-tauri/` | Rust 壳；窗口、dialog、文件会话（路径/token） |
| `scripts/` | 真库验证、fixture 生成、性能基准（Step 5+） |
| `fixtures/` | 100 表模型、黄金 SQL / Java 产物、生成脚本 |
| `docs/PLAN.md`、`docs/perf.md`、`.planning/STATE.md` | 阶段计划、性能记录、进度；开工前先读 |
| `.github/workflows/` | 最小 CI（install/test/build） |

## 4. 不能动的东西

- 不引入 Electron、应用内 Node 运行时、**运行时**网络请求；开发/构建期安装依赖与 rustup 下载除外；应用离线可用。
- 不引入 UI 组件库（Ant Design / MUI 等）与 X6；画布只用 `@xyflow/react`。
- 文件 IO 只走 Rust command：Rust 侧持有 dialog 返回的路径/会话 token，前端不得传任意路径；`src-tauri/capabilities/` 不得启用宽 scope 的 `fs` 权限；生产 CSP 不得为 null；未使用的 `opener` 权限删掉。dialog/fs 优先从 Rust 调用，不开放 JS 侧宽权限。
- 不做：概念/逻辑/物理三层、分支/版本、多 schema、Excel 文件导入/导出、数据库反拉、建库建账号、schema diff、Windows 适配、复制表/字段（v1.1）、自动更新（手动下载）。**剪贴板粘贴（从 Excel 复制）在范围内**，与“Excel 文件导入”分开。
- 不复制 PDMaas（AGPL-3.0）的代码或模板；交互可参考，落笔必须重写。
- `.erd.json`：开发期 `schemaVersion: 0`，Step 5 真库通过后冻结为 1；冻结后只增不改，破坏性变更必须带迁移函数、迁移前备份与测试；未知高版本拒绝打开。
- `fixtures/golden/` 只能通过 `pnpm test -u`（`toMatchFileSnapshot`）或 `UPDATE_GOLDEN=1` 更新；更新后必须人工 diff + 真库验证。普通 `readFileSync + toBe` 不会被 `-u` 更新。
- 生成脚本默认不带 `DROP`；勾选后才加，且导出/执行前显示目标库并二次确认；DROP 使用反向拓扑或 `SET FOREIGN_KEY_CHECKS=0`，不得按 CREATE 顺序删父表。
- 类型规则：整数类型不暴露 display width；`BOOLEAN` 为逻辑类型，DDL 输出 `TINYINT`（不写 `TINYINT(1)`）；`BINARY/VARBINARY/CHAR/VARCHAR` 长度必填；`TEXT/BLOB/JSON/GEOMETRY` 不允许字面量默认值；`TEXT/BLOB` 普通索引必须带前缀；`ENUM/SET` 用值数组建模。
- Java：包名/类名/字段名先做白名单清洗与冲突检测；导出路径必须落在用户选定目录内；Javadoc 转义 `*/`；JPA 用 `GenerationType.IDENTITY` + 显式 `@Table/@Column(name)`；MyBatis-Plus 用 `IdType.AUTO` + 显式 `@TableField`。
- 持久化：保存必须临时文件 + fsync + rename，保留 `.bak`；草稿带 `filePath/baseMtime/baseHash`，只在新于文件且 base 匹配时提示恢复；单实例；关窗/退出 dirty 拦截；保存前检测外部修改。
- 安全：SQL 字符串/注释/ENUM/SET 统一走 `quoteSqlString()`（处理 `'`、`\`、NUL、换行）；日志与错误信息不输出敏感内容；不硬编码凭据；反引号转义标识符。

## 5. 踩过的坑（带证据）

1. **PDMaas 的 BINARY 长度**：其 MySQL 模板 `getDataType` 对 BINARY 走通用分支，`dataLen` 有值就会输出 `BINARY(n)`，但类型配置 `requireLen:0`、`lenMax:"0"`，UI 不给该类型长度输入（证据：本机 `~/Downloads/pdmaas/PDMaas-master/src/lib/default_profile.json` 的 `getDataType` else 分支与 BINARY 定义）。→ 我们的类型目录逐类型声明 `len/precision/unsigned/default/autoInc/index` 能力，不靠模板兜底。
2. **PDMaas 是 AGPL-3.0**（证据：同目录 `LICENSE` 首行）。只可读交互，不可抄实现。
3. **MySQL 客户端 9.7.4，不是 8.x**（证据：`mysql --version`）；服务端版本待连库确认。类型与默认字符集按 9 验证，不照抄 8.0 教程里的 `utf8mb3`。
4. **Rust 曾未安装**（证据：`rustc: command not found`；`~/.cargo`、`~/.rustup` 不存在）。2026-12-08 已装 rustup stable 1.100.1；换机时先装 rustup。
5. **`create-tauri-app -f` 会删非空目录内容**（证据：/tmp 实验，`AGENTS.md`、`docs/PLAN.md` 被删除）。脚手架必须在 `/tmp/dbdraw-scaffold` 生成后复制回仓库；仓库根禁止 `-f`；Step 0 前先 `git init` 基线。
6. **`vitest -u` 不更新普通 golden 文件**（证据：/tmp 实验，`readFileSync + toBe` 仍为 OLD，`toMatchFileSnapshot` 才更新）。黄金文件测试必须用 `toMatchFileSnapshot` 或 `UPDATE_GOLDEN=1`。
7. **`mysql -uroot` 在本机 1045**（证据：`ERROR 1045 (28000)`；无 `~/.my.cnf`/`~/.mylogin.cnf`）。用 `dbdraw_test` + `--defaults-extra-file`；不要写无密码 root 命令。
8. **DROP 父表被 FK 引用报 3730**（证据：MySQL 错误参考 `ER_FK_CANNOT_DROP_PARENT`）。DROP 必须反向拓扑或关闭 FK 检查。
9. **macOS `lower_case_table_names` 默认 2**（证据：MySQL 9.7 标识符大小写文档）。`User` 与 `user` 是同一张表；表/列名按大小写不敏感去重。
10. **整数 display width 在 MySQL 9.7 已弃用**（证据：MySQL 9.7 数字类型属性文档）；`TINYINT(1)` 同样带宽度。→ 整数不暴露长度，`BOOLEAN` 逻辑类型输出 `TINYINT`。
11. **`pnpm create tauri-app .` 的包名是 `tauri-app`**（证据：/tmp 实验 `package.json`）。Step 0 显式设置包名、`productName`、`identifier`、窗口标题。
12. **脚手架默认 `csp: null` 且带 `opener:default`**（证据：生成的 `tauri.conf.json` / `capabilities/default.json`）。生产 CSP 必须设置，未用的 opener 权限删掉。
