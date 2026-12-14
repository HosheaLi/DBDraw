# DBDraw

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

macOS 单机数据库建模工具：在画布上建表、拖 1:N 关系、一键生成中间表，导出 MySQL 9 建表语句与 Java 实体。数据只存在单个 `.erd.json` 文件里，离线可用，不连数据库、不联网。

> 目标平台：macOS（arm64 实测）。Windows / Linux / 多数据库方言不在 v1 范围。
> English README: [README.en.md](README.en.md)
> GitHub: <https://github.com/HosheaLi/DBDraw>

## 功能

- **画布与关系**：自定义表节点、从右侧蓝色锚点拖到另一张表建 1:N（起点=子表，落点=父表），或从检查器「+ 添加关系」表单创建；复制父表主键类型（含 unsigned、长度、小数位、ENUM 值）、拦截无主键/复合主键父表与重复关系；删除表/字段/关系时级联清理外键列；表折叠、缩放/平移、适配窗口、`⌘F` 表名搜索（↑↓/Enter/点击外部关闭）。
- **表格编辑**：行内编辑，Enter/Tab/Esc、IME 守卫；从 Excel/TSV 剪贴板粘贴多行多列；类型能力矩阵驱动长度/精度/unsigned/自增/默认值；ENUM/SET 值编辑器（每行一个值，允许逗号）；索引（BTREE/FULLTEXT/SPATIAL、前缀长度）；实时红框 + 底部校验摘要。
- **一键中间表**：选两张单主键表 → 浮层预览（可改表名/列名/左右表）→ `id` 自增主键 + 两侧同类型外键 + 唯一索引 + 两条 CASCADE 关系；同名/超长/重名列/同表重复时禁用创建。
- **自动布局**：dagre，父表在上、子表在下，孤立表底部网格；全量重排一次 undo。
- **文件**：单文件 `.erd.json`；原子写 + `.bak`；崩溃草稿（2s 防抖）+ 恢复/丢弃；外部修改冲突提示（重新加载/覆盖/另存）；单实例；关窗/退出 dirty 拦截；最近路径配置。
- **导出**：MySQL 9 `CREATE TABLE` 脚本（可选目标库、DROP、全部表/当前表含父表）；Java `plain` / `JPA` / `MyBatis-Plus` 实体（`plain` 可选 Lombok `@Data`）。
- **桌面体验**：macOS 菜单（文件/编辑/视图/窗口/帮助）、`⌘N/⌘O/⌘S/⇧⌘S`、自绘确认/错误/多选/快捷键对话框与焦点管理、浅色/深色与「减少动态效果」适配。

## 非目标（v1 不做）

Excel **文件**导入/导出（**从 Excel 复制后粘贴到表格是支持的**）、数据库反拉与同步、建库/建账号、schema diff/ALTER、概念/逻辑/物理三层、分支/版本、多 schema、Windows、多数据库方言、复制表/字段（v1.1）、自动更新（手动下载）。`VECTOR` 不在 v1 类型目录。

## 安装与运行

### 从源码构建（当前可用）

环境：macOS（arm64）、Node 26 + pnpm 10、Rust stable（1.100 实测）、Xcode 命令行工具。

```bash
pnpm install
pnpm tauri dev      # 开发运行
PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build
```

构建产物在 `src-tauri/target/release/bundle/`：`macos/DBDraw.app` 与 `dmg/DBDraw_0.1.0_aarch64.dmg`。

### 从 Release 安装（v0.1.0）

1. 从 [GitHub Releases](https://github.com/HosheaLi/DBDraw/releases) 下载 `DBDraw_0.1.0_aarch64.dmg`，打开后把 `DBDraw.app` 拖进「应用程序」。
2. 应用未签名；首次启动被 Gatekeeper 拦截时：右键 `DBDraw.app` →「打开」，或执行
   ```bash
   xattr -dr com.apple.quarantine /Applications/DBDraw.app
   ```
3. 没有自动更新，也没有后台联网；升级需手动下载新版本覆盖。

冷启动（定义：重启后到首帧）用 `scripts/measure-startup` 复测；热启动不等于冷启动，不要混用。

## 使用要点

- 新建/打开后 `⌘S` 保存、`⇧⌘S` 另存；关闭或退出时若有未保存修改会拦截；保存/新建/打开/退出前会先提交当前正在编辑的单元格。
- 从表节点**右侧蓝色锚点**拖到另一张表：起点是子表、落点是父表。无主键或复合主键的父表会被拒绝；也可在右侧「关系」区点「+ 添加关系」。
- 画布工具栏「中间表…」→ 依次点左表、右表 → 浮层确认/改名 → 创建。
- 「自动布局」会重排全部表（覆盖手动坐标）；「适配窗口」只调整视口。
- 导出 SQL 时目标库可选；开启 DROP 后必须填写目标库，导出对话框会显示目标库与 DROP 状态。
- 草稿与最近路径：项目文件本身是唯一真相，配置只记最近路径，不存项目内容。macOS 下位于 `~/Library/Application Support/dev.dbdraw.DBDraw/`（`draft.json`、`config.json`）。
- 快捷键：`⌘N` 新建、`⌘O` 打开、`⌘S` 保存、`⇧⌘S` 另存为、`⌘F` 查找表、`⌘Z/⇧⌘Z` 撤销/重做（输入框内保留原生撤销）、`Esc` 取消当前编辑或关闭浮层；菜单「帮助 → 键盘快捷键」可查看。

## 开发与验证

环境实测（2026-12-14）：macOS 27.2.1（arm64）、Node 26.13.0、pnpm 10.33.0、Rust 1.100.1 / cargo 1.100.1、Xcode 27.2、Java 17.0.20、MySQL 客户端/服务端 9.7.4。

```bash
pnpm install
pnpm test                         # Vitest（不依赖数据库）
pnpm lint
pnpm build                        # tsc + vite
cargo test --manifest-path src-tauri/Cargo.toml
pnpm gen:schema-validator         # 修改 fixtures/schema/v1.json 后重新生成无 eval 校验器
pnpm tauri dev
PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build
```

类型能力矩阵在 `src/ddl/types.ts`，是 UI / DDL / Java 的单一来源；数据模型已冻结 `schemaVersion: 1`。完整代码事实见 [docs/BASELINE.md](docs/BASELINE.md)。

### 真库验证（开发工具）

DDL 的最终 oracle 是本机 MySQL 9 的 `dbdraw_test` 库：

```bash
# 一次性：建库/用户（root 密码用 -p 交互输入；密码不要写进仓库）
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS dbdraw_test; CREATE USER IF NOT EXISTS 'dbdraw_test'@'localhost' IDENTIFIED BY '<password>'; GRANT ALL PRIVILEGES ON dbdraw_test.* TO 'dbdraw_test'@'localhost'; FLUSH PRIVILEGES;"

# 凭据放 ~/.my.cnf（chmod 600），不要提交
# [client]
# user=dbdraw_test
# password=<password>

scripts/verify-ddl
```

`scripts/verify-ddl` 会**清空 `dbdraw_test` 里的所有表**（受限账号无库级 DROP/CREATE 权限），按 `types.sql` → `relations.sql` → `middle-table.sql` 执行，再用 `information_schema` 与 `fixtures/golden/facts/*.json` 比对；DROP 开/关各跑两轮。**不要指向有业务数据的库。** 可用 `DBDRAW_DB` / `DBDRAW_MYSQL_CONFIG` 覆盖库名与凭据路径。

### Java 实体编译验证

```bash
scripts/verify-java
```

需要 `javac` 17；JPA / MyBatis-Plus / Lombok 优先使用 `~/.m2`，缺失时在联网环境下载到 `/tmp/dbdraw-java-deps`（可用 `DBDRAW_JPA_JAR`、`DBDRAW_MP_JAR`、`DBDRAW_MYBATIS_JAR`、`DBDRAW_LOMBOK_JAR` 预置）。当前离线环境需提前准备这些 jar。

## 目录

| 路径 | 职责 |
|---|---|
| `src/model/` | 模型、store、undo、序列化、迁移、校验、中间表、关系与表操作 |
| `src/canvas/` | React Flow 画布、节点、关系、搜索、中间表浮层 |
| `src/grid/` | 行内网格、TSV 粘贴、类型/默认值/索引/ENUM 编辑 |
| `src/ddl/` | 类型矩阵、SQL 转义、DDL 拼装、information_schema 期望事实、导出浮层 |
| `src/codegen/java/` | Java 三模板、命名清洗、导出浮层 |
| `src/layout/` | dagre 自动布局 |
| `src/lib/` | Tauri invoke 封装、弹窗焦点管理、DOM 辅助 |
| `src-tauri/` | 窗口、菜单、dialog、文件会话、原子写、SQL/Java 导出、草稿/配置 |
| `fixtures/` | 3/100 表模型、黄金 SQL/Java、schema 与迁移 fixture |
| `scripts/` | 真库验证、Java 编译验证、schema 校验器生成、fixture 生成、启动测量 |
| `docs/` | `BASELINE.md`（代码事实基线）、`PLAN.md`（范围与阶段判据）、`perf.md`（性能实测） |
| `.planning/STATE.md` | 进度、证据、决策、阻塞与风险 |

## 安全与数据

- 文件 IO 只在 Rust 侧；前端只传会话 token，不传任意路径；系统文件对话框由 Rust 调用。
- 保存为同目录临时文件 + fsync + rename，旧文件保留 `.bak`；写后回读校验。
- SQL 导出使用原子替换并保留旧 `.bak`；Java 导出暂存后逐文件 rename，失败按备份回滚并清理；同名 Java 文件先确认。
- 运行时无网络请求；生产 CSP 严格且不放开 `unsafe-eval`，JSON Schema 校验器在构建期预编译（Ajv standalone）。
- 不硬编码凭据；`.my.cnf`、`.env`、`*.local.json` 不入库；删除/覆盖等破坏性操作使用自绘确认对话框。
- `.erd.json` 当前为 `schemaVersion: 1`；未知高版本拒绝打开，v0 迁移前写 `.bak.v0`。

## 文档

- [docs/BASELINE.md](docs/BASELINE.md)：当前代码事实基线（模型、命令、交互、生成规则、验证结果与限制）
- [docs/PLAN.md](docs/PLAN.md)：范围、阶段判据与实现现状
- [docs/perf.md](docs/perf.md)：性能实测与测法
- [.planning/STATE.md](.planning/STATE.md)：阶段证据、决策、阻塞与风险
- [README.en.md](README.en.md)：English README

## 许可证

MIT，见 [LICENSE](LICENSE)。
