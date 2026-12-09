# DBDraw

macOS 单机数据库建模工具：在画布上建表、拖 1:N 关系、一键生成中间表，导出 MySQL 9 建表语句与 Java 实体。数据只存在单个 `.erd.json` 文件里，离线可用，不连数据库、不联网。

> 目标平台：macOS（arm64 实测）。Windows / Linux / 多数据库方言不在 v1 范围。

## 功能

- **画布与关系**：自定义表节点、拖右侧锚点建 1:N（起点=子表，落点=父表）、复制父表主键类型（含 unsigned）、无主键/复合主键父表拦截、级联删除、表折叠、缩放/平移/适配窗口、`Cmd+F` 表名搜索。
- **表格编辑**：行内编辑，Enter/Tab/Esc、IME 守卫；从 Excel/TSV 剪贴板粘贴多行多列；类型能力矩阵驱动长度/精度/unsigned/自增/默认值；ENUM/SET 值编辑器；索引（BTREE/FULLTEXT/SPATIAL、前缀长度）。
- **一键中间表**：选两张单主键表 → 浮层预览（可改表名/列名）→ `id` 自增主键 + 两侧同类型外键 + 唯一索引 + 两条 CASCADE 关系；同名/超长/同表重复时禁用创建。
- **自动布局**：dagre，父表在上、子表在下，孤立表底部网格；全量重排一次 undo。
- **文件**：单文件 `.erd.json`；原子写 + `.bak`；崩溃草稿（2s 防抖）+ 恢复/丢弃；外部修改冲突提示；单实例；关窗/退出 dirty 拦截。
- **导出**：MySQL 9 `CREATE TABLE` 脚本（可选目标库、DROP、全部表/当前表含父表）、Java `plain` / `JPA` / `MyBatis-Plus` 实体（可选 Lombok）。

## 非目标（v1 不做）

Excel **文件**导入/导出（**从 Excel 复制后粘贴是支持的**）、数据库反拉与同步、建库/建账号、schema diff/ALTER、概念/逻辑/物理三层、分支/版本、多 schema、Windows、多数据库方言、复制表/字段（v1.1）、自动更新（手动下载）。

## 安装（未签名）

1. 下载 `DBDraw_<version>_aarch64.dmg`，打开后把 `DBDraw.app` 拖进「应用程序」。
2. 首次启动被 Gatekeeper 拦截时：右键 `DBDraw.app` →「打开」，或执行
   ```bash
   xattr -dr com.apple.quarantine /Applications/DBDraw.app
   ```
3. 没有自动更新，也没有后台联网；升级需手动下载新版本覆盖。

冷启动（重启后到首帧）用 `scripts/measure-startup` 复测；热启动不等于冷启动，不要混用。

## 使用要点

- 新建/打开后 `Cmd+S` 保存、`Cmd+Shift+S` 另存；关闭或退出时若有未保存修改会拦截。
- 从表节点**右侧蓝色锚点**拖到另一张表：起点是子表、落点是父表。无主键或复合主键的父表会被拒绝。
- 画布工具栏「中间表…」→ 依次点左表、右表 → 浮层确认/改名 → 创建。
- 「自动布局」会重排全部表（覆盖手动坐标）；「适配窗口」只调整视口。
- 导出 SQL 时目标库可选；开启 DROP 后必须填写目标库，导出前浮层会显示目标库与 DROP 状态。
- 草稿与最近路径：`~/Library/Application Support/dev.dbdraw.DBDraw/draft.json`、`config.json`。项目文件本身是唯一真相，配置只记最近路径，不存项目内容。

## 开发

环境实测：macOS 27.2.1（arm64）、Node 26.13.0、pnpm 10.33.0、Rust 1.100.1、Xcode 27.2、Java 17.0.20、MySQL 客户端/服务端 9.7.4。

```bash
pnpm install
pnpm tauri dev        # 开发运行
pnpm test             # Vitest（不依赖数据库）
pnpm lint
pnpm build            # tsc + vite
pnpm gen:schema-validator  # schema 变更后重新生成无 eval 的校验器
PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build
cargo test --manifest-path src-tauri/Cargo.toml
```

## 真库验证（开发工具）

DDL 的最终 oracle 是本机 MySQL 9 的 `dbdraw_test` 库：

```bash
# 一次性：建库/用户（root 密码用 -p 交互输入；密码不要写进仓库）
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS dbdraw_test; CREATE USER IF NOT EXISTS 'dbdraw_test'@'localhost' IDENTIFIED BY '<password>'; GRANT ALL PRIVILEGES ON dbdraw_test.* TO 'dbdraw_test'@'localhost'; FLUSH PRIVILEGES;"

# 凭据放 ~/.my.cnf（600），不要提交
# [client]
# user=dbdraw_test
# password=<password>

scripts/verify-ddl
```

`scripts/verify-ddl` 会清空 `dbdraw_test` 里的所有表，按 `types.sql` → `relations.sql` → `middle-table.sql` 执行，再用 `information_schema` 比对；DROP 开/关各跑两轮。**不要指向有业务数据的库。**

Java 实体编译验证：

```bash
scripts/verify-java
```

需要 `javac` 17；JPA 依赖缺失时会下载 `jakarta.persistence-api` 到 `/tmp`（可用 `DBDRAW_JPA_JAR` 预置），MyBatis-Plus/Lombok 优先用 `~/.m2`。

## 目录

| 路径 | 职责 |
|---|---|
| `src/model/` | 模型、store、undo、序列化、迁移、中间表 |
| `src/canvas/` | React Flow 画布、节点、关系、搜索、中间表浮层 |
| `src/grid/` | 行内网格、TSV 粘贴、类型/默认值/索引编辑 |
| `src/ddl/` | 类型矩阵、SQL 转义、DDL 拼装、导出浮层 |
| `src/codegen/java/` | Java 三模板、命名清洗、导出浮层 |
| `src/layout/` | dagre 自动布局 |
| `src-tauri/` | 窗口、dialog、文件会话、原子写、导出 |
| `fixtures/` | 100 表 fixture、黄金 SQL/Java、schema |
| `scripts/` | 真库验证、Java 编译验证、fixture 生成 |
| `docs/PLAN.md`、`docs/perf.md`、`.planning/STATE.md` | 计划、性能记录、进度 |

## 安全与数据

- 文件 IO 只在 Rust 侧；前端只传会话 token，不传任意路径。
- 保存为同目录临时文件 + fsync + rename，旧文件保留 `.bak`；写后回读校验。
- SQL/Java 导出不覆盖用户目录中的其他文件；同名文件先确认，失败回滚已写文件。
- 运行时无网络请求；`lsof -i` 实测 app 与 WebContent 均无外联。
- JSON Schema 校验器在构建期预编译（Ajv standalone），生产 CSP 不放开 `unsafe-eval`。
- 不硬编码凭据；`.my.cnf`、`.env`、`*.local.json` 不入库。

## 许可证

MIT，见 [LICENSE](LICENSE)。
