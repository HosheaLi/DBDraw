# PLAN — DBDraw

> 状态以 `.planning/STATE.md` 为准。每阶段结束跑完判据命令，把结果（通过/失败、数值）写回 STATE，再进下一阶段。
> 2026-12-08 按验收意见修订：C1–C3、H2–H15、M1、M3–M17、L1–L8 已纳入；H1（目标-手段/砍范围）与 M2（排期）未纳入，Java 三模板、100 表性能、中间表保持原范围，§7 排期不变。
> 2026-12-14 复核：代码事实以 `docs/BASELINE.md` 为准；本文记录范围与阶段判据（含历史计划），当前实现与差异见 §10。

## 0. 阶段状态（2026-12-14）

| 阶段 | 状态 | 说明 |
|---|---|---|
| Step 0 环境/脚手架 | 完成 | 工具链、骨架、CI、基线均已落盘 |
| Step 1 模型/撤销/文件 | 完成 | 模型已冻结为 v1；Rust 原子写/草稿/冲突/单实例有测试 |
| Step 2 表格与字段 | 完成 | 行内编辑、TSV 粘贴、校验、ENUM/索引、删除级联 |
| Step 3 画布与关系 | 完成 | 拖拽与关系表单、校验、级联、搜索、100 表性能已记录 |
| Step 4 一键中间表 | 完成 | 预览/命名/校验/撤销一条 |
| Step 5 MySQL 9 DDL | 完成 | 黄金文件 + `scripts/verify-ddl` 通过；schema v1 已冻结 |
| Step 6 Java 实体 | 完成 | 三模板 + Lombok + `scripts/verify-java` 通过 |
| Step 7 自动布局 | 完成 | dagre 零重叠、性能记录在 `docs/perf.md` |
| Step 8 打包与发布 | 部分完成 | 白屏已修复并可渲染；正式“重启后到首帧”冷启动未复测；GitHub 公开仓库已推送，Release v0.1.0 已发布（含 DMG），本机安装验证通过 |

## 1. 目标与非目标

**目标**：macOS 单机应用，画布建表 + 拖拽 1:N 外键 + 行内表格编辑 + MySQL 9 建表语句 + Java 实体生成 + 自动布局；单文件保存，离线可用。

**质量目标**（先于功能数量）：

- 生成的 DDL 在本机 MySQL 9（客户端 9.7.4；服务端版本以 `SELECT VERSION()` 记录到 STATE）的 `dbdraw_test` 库执行成功，`information_schema` 与模型一致；DROP 开/关都跑两次。
- Java `plain` 产物在 Java 17 下 `javac -encoding UTF-8` 编译通过；`jpa`/`mybatis-plus` 用测试依赖编译通过。
- 保存/迁移不丢数据：原子写、`.bak`、草稿冲突规则、单实例、外部修改检测都有测试。
- 编辑流程不弹模态框；系统文件对话框与破坏性确认除外。

**非目标**（写进 README，不做）：Excel 文件导入/导出（**剪贴板粘贴在范围内**）、数据库反拉与同步、建库/建账号、schema diff/ALTER、概念/逻辑/物理三层、分支与版本、多 schema、Windows、多数据库方言、复制表/字段（v1.1）、自动更新（手动下载）。`VECTOR` 不在 v1 类型目录（MySQL 9.0+ 已有；需要时 v1.1 加）。

## 2. 架构与数据流

```
React 视图（画布 / 网格）
      │ dispatch
zustand store（唯一真相；快照式 undo，按提交合并）
      │ 纯函数
DDL / Java / dagre / 粘贴解析 / 类型能力矩阵
      │ Tauri command（Rust 持有会话路径）
.erd.json（schemaVersion=1，已冻结）
```

- 视图不直接改 JSON；所有变更走 store 的 action，便于 undo 与测试。
- DDL、Java、布局、粘贴解析、类型校验都是纯函数，输入模型输出字符串/坐标，单测覆盖。
- Tauri 侧只做窗口、dialog、文件读写；**Rust 侧持有 dialog 返回的路径/会话 token，前端只传 token，不传任意路径**；不启用宽 scope 的 `fs` 插件。无网络、无数据库连接。
- 保存：同目录临时文件 + fsync + rename，旧文件保留 `.bak`；写后 `JSON.parse` 校验，失败不替换原文件。
- 单实例：第二次启动聚焦已有窗口；保存前比较打开时的 `mtime`+size/hash，冲突时提示“重新加载/覆盖/另存”。
- 草稿：appData 下 `Draft { filePath, baseMtime, baseHash, contentHash, content }`；只有草稿比文件新且 base 匹配时才提示恢复。
- 生产 CSP 非 null；不使用 `opener`；日志不输出 schema 内容或完整路径。

## 3. 数据模型（schemaVersion = 1，已冻结；历史开发期为 0）

- `Project { schemaVersion, name, tables[], relations[] }`
- `Table { id, name, comment, x, y, fields[], indexes[] }`（`collapsed` 移到 UI store，不进模型/undo）
- `Field { id, name, type, len?, scale?, unsigned?, notNull, pk, autoInc, default?, defaultKind: 'string' | 'number' | 'expression', comment?, enumValues?: string[] }`
- `Index { id, name, columns: { fieldId, prefixLength? }[], unique, type?: 'BTREE' | 'FULLTEXT' | 'SPATIAL' }`
- `Relation { id, childTable, childField, parentTable, parentField, onDelete, onUpdate }`

约定与约束：

- **起点（拖拽源）= 子表，落点 = 父表**；FK 列加在 `childTable`。
- `onDelete/onUpdate` 取值 `RESTRICT | CASCADE | SET NULL | NO ACTION`；`SET NULL` 要求 FK 列可空。
- `type` 为逻辑类型；`BOOLEAN` 是独立逻辑类型，DDL 输出 `TINYINT`（不写 display width），Java 映射 `Boolean`。
- `unsigned` 只对整数类型有效；FK 复制类型时连同 `unsigned`、`len`、`scale` 一起复制。
- `defaultKind='string'` 走 `quoteSqlString()` 加单引号；`defaultKind='number'` 只接受数字字面量、不加引号；`defaultKind='expression'` 按类型族限定（时间类型 `CURRENT_*`、`BIT` 的 `b'0'/b'1'`、其他仅 `NULL`）。
- ID 用 UUID，重命名不改 ID；坐标只存在 `Table` 上；`collapsed` 只存在 UI store。
- 迁移：`migrateProject(raw)` 按 `schemaVersion` 升级；当前 v0→v1 仅提升版本号，未知高版本拒绝打开；Rust 侧迁移前写 `.bak.v<旧版本>`（已存在不覆盖），失败不阻断打开；未来破坏性扩展需 v2 迁移与测试。
- 文件校验：打开前做 JSON Schema/运行时校验（结构、重复 ID、字段类型、大小上限）；损坏文件给错误对话框，不崩溃。
- 2026-12-09 真库通过后已冻结为 `schemaVersion=1`；之后只增不改，破坏性变更必须带迁移、迁移前备份与测试。

## 4. 交互规格（验收即按此逐条过）

**表格**

- 行内编辑，无模态框；`Enter` 确认下移，`Tab` 确认右移，`Esc` 取消；末行 `Enter` 新增字段；IME `compositionstart/end` 期间不处理 Enter/Tab/Esc。
- 从 Excel 粘贴多行多列：TSV 状态机解析（双引号包裹、`""` 转义、引号内 `\t`/`\n`、CRLF、末尾换行）；从当前单元格开始填充；列数与表格列对齐，越界忽略。
- 类型：可输入过滤的下拉；类型能力矩阵（§5.1）驱动长度/精度/unsigned/自增/默认值是否可用；`BINARY/VARBINARY/CHAR/VARCHAR` 长度必填，空值红框拦下，不静默补默认值；整数类型不显示长度输入；`BOOLEAN` 为独立类型。
- 主键 / 非空 / 自增为行内单键切换；每表最多一个自增，自增必须是整数且为主键或唯一键；自增隐含非空。
- ENUM/SET：行内值列表编辑器（每行一个值，允许逗号/引号/反斜杠）；保存为 `enumValues: string[]`；ENUM ≤65535 个值，SET ≤64 个值；单值长度按 MySQL 限制校验。
- 索引编辑：名称、列、唯一、类型（BTREE/FULLTEXT/SPATIAL）、TEXT/BLOB 列的前缀长度；索引名 ≤64、大小写不敏感唯一。
- 标识符：表/列/FK 列/索引名 ≤64，大小写不敏感去重（macOS `lower_case_table_names=2`），反引号转义；表注释 ≤2048、列注释 ≤1024。
- 焦点可见，Tab 顺序合理；键盘可完成建表/编辑/保存主流程。

**画布**

- 从表节点右侧锚点拖到另一张表，生成 1:N：**起点表是子表，落点表是父表**；复制父表主键类型到子表（含 unsigned），字段名 `<父表>_<主键名>`，重复列名（大小写不敏感）拦截；自引用允许（FK 指向本表）；无主键或复合主键的父表禁止拖拽并提示；重复关系拦截。
- 删表级联删关系；确认后同时删除子表中的 FK 列（撤销可恢复）。删字段级联删关系、从索引中移除、删除子表对应 FK 列（确认后）。
- 表可折叠为标题条（UI 状态，不写模型、不产生 undo）；缩放/平移/适配窗口；`Cmd+F` 打开表名搜索并定位；输入态下不抢 `Cmd+F`。
- 不做小地图、不多画布。

**一键中间表**

- 选两张表 → 浮层预览（可改表名/列名）→ 创建。
- 表名 `<左表>_<右表>`（点击顺序）；超过 64 字符或与现有表同名（大小写不敏感）时**禁用创建**，不只提示；列：`id` 自增主键 + `<左表>_id` + `<右表>_id`，外键列类型复制被引用主键（含 unsigned）；唯一索引 `uk_<中间表>_<左>_<右>`；外键 `fk_<中间表>_<左>` / `fk_<中间表>_<右>`，`ON DELETE CASCADE ON UPDATE CASCADE`；两侧都必须是单列主键，否则禁用；同一张表选两次拒绝。
- 索引/FK 名 ≤64，超长用截断+短 hash；同名冲突禁用创建。

**文件**

- 单文件 `.erd.json`；`Cmd+S` 保存、`Cmd+Shift+S` 另存；保存原子写，旧文件 `.bak`。导出 `.sql` 时可填目标库；DROP 开启时目标库必填，确认框显示目标库名。
- 2 秒防抖草稿到 appData，带 `filePath/baseMtime/baseHash/contentHash`；启动时只有草稿比文件新且 base 匹配才提示“恢复/丢弃”；保存成功后清草稿。
- 单实例；保存前检测外部修改（mtime+size/hash），冲突时提示“重新加载/覆盖/另存”；关窗/退出 dirty 时拦截。
- 不做最近项目列表（只在配置记最近文件路径）；项目文件是唯一真相，草稿只用于恢复，最近路径只存路径不存内容；配置位置写进 README；打开损坏/高版本文件给错误对话框，不崩溃。

## 5. 生成规则

**MySQL 9 DDL**

- 标识符用反引号转义（反引号写成两个反引号）；字符串/注释/ENUM/SET 统一 `quoteSqlString()`：`'`→`''`、`\`→`\\`、NUL/`\r`/`\n`/Ctrl-Z 转义；不依赖 `NO_BACKSLASH_ESCAPES`。
- 默认值：`string` 加引号并转义；`number` 必须匹配数字正则、不加引号；`expression` 按类型族限定——时间类型允许 `CURRENT_TIMESTAMP`/`CURRENT_TIMESTAMP(n)`/`CURRENT_DATE`/`CURRENT_TIME`，`BIT` 允许 `b'0'`/`b'1'`，其他类型只允许 `NULL`；`TEXT/BLOB/JSON/GEOMETRY` v1 禁止默认值（含表达式）；`NULL` 不写成 `'NULL'`。
- `CREATE TABLE` 含 PK / FK / UNIQUE / INDEX / COMMENT / `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`。
- 类型能力矩阵见 §5.1：整数不输出 display width；`BOOLEAN`→`TINYINT`；`BINARY/VARBINARY/CHAR/VARCHAR` 长度必填；`BIT(1..64)`；`DECIMAL(p,s)` p≤65、s≤30、s≤p；`DATETIME/TIMESTAMP/TIME(fsp)` 0..6；`YEAR`；`ENUM`/`SET` 值数组；`JSON`；几何；不含 `VECTOR`。
- 自增：仅整数、每表一个、必须是主键或唯一键；`AUTO_INCREMENT` 列隐含 `NOT NULL`。
- 索引：TEXT/BLOB 普通索引必须带前缀长度；`FULLTEXT` 只允许 TEXT/CHAR/VARCHAR；`SPATIAL` 只允许几何且 `NOT NULL`；FK 列没有索引时显式建普通索引，避免 `SHOW CREATE` 自动索引造成比对差异。
- 命名：索引 `idx_/uk_/ft_/sp_`，FK `fk_<child>_<parent>_<n>`；≤64，超长截断+短 hash；大小写不敏感唯一。
- 表按 FK 依赖拓扑排序；有环时 `SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS; SET FOREIGN_KEY_CHECKS=0; ...; SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;`。
- `DROP TABLE IF EXISTS` 由勾选框控制，默认关；DROP 按**反向拓扑**排序，或同样关闭 FK 检查；导出/执行前显示目标库并二次确认。**产品导出脚本不硬编码测试库名**：导出对话框可填目标库，填了则脚本首行加 `USE <目标库>;`；DROP 开启时目标库必填，否则禁止导出；未填时头部注释提示“先选目标库”。验证包装脚本固定用 `dbdraw_test`。
- 复制单表：默认递归带上被引用的父表；关闭“包含父表”时明确警告缺表。
- 验收：`SHOW CREATE TABLE` 不直接字符串比对；用 `information_schema.COLUMNS / STATISTICS / KEY_COLUMN_USAGE / REFERENTIAL_CONSTRAINTS` 规范化比对（类型、可空、默认、extra、字符集、索引、FK）。
- 黄金文件：`fixtures/golden/` 拆成 `types.sql`、`relations.sql`、`middle-table.sql`、`drop.sql` 等小文件；用 `toMatchFileSnapshot` 或 `UPDATE_GOLDEN=1` 更新；更新后人工 diff + 真库执行。100 表只做性能 fixture，不做黄金文件。`drop.sql` 不进 verify 顺序，按 Step 5 的 DROP 判据单独跑。

### 5.1 类型能力矩阵（UI / DDL / Java 单一来源）

下表“默认值”列的 `literal` 表示按列类型选 `string`（加引号）或 `number`（不加引号）；UI 用 `defaultKind` 明确选择，不靠类型猜。

| 逻辑类型 | 长度/精度 | unsigned | 默认值 | 自增 | 索引 | Java |
|---|---|---|---|---|---|---|
| `BOOLEAN` | 禁止 | 禁止 | literal 0/1 或 expression | 否 | BTREE | `Boolean` |
| `TINYINT` | 禁止 | 是 | literal/expression | 是 | BTREE | `Integer` |
| `SMALLINT` | 禁止 | 是 | literal/expression | 是 | BTREE | `Integer` |
| `MEDIUMINT` | 禁止 | 是 | literal/expression | 是 | BTREE | `Integer` |
| `INT` | 禁止 | 是 | literal/expression | 是 | BTREE | `Integer`；unsigned → `Long` |
| `BIGINT` | 禁止 | 是 | literal/expression | 是 | BTREE | `Long`；unsigned → `BigInteger` |
| `DECIMAL` | p 1..65，s 0..30，s≤p | 否 | literal/expression | 否 | BTREE | `BigDecimal` |
| `FLOAT` | 禁止 | 否 | literal/expression | 否 | BTREE | `Float` |
| `DOUBLE` | 禁止 | 否 | literal/expression | 否 | BTREE | `Double` |
| `BIT` | n 1..64，可选（默认 1） | 否 | `b'0'`/`b'1'` | 否 | BTREE | n=1 `Boolean`；n>1 `byte[]` |
| `CHAR` | 1..255，必填 | 否 | literal | 否 | BTREE/FULLTEXT | `String` |
| `VARCHAR` | 1..16383，必填（utf8mb4 单列上限，按行大小再校验） | 否 | literal | 否 | BTREE/FULLTEXT | `String` |
| `BINARY` | 1..255，必填 | 否 | literal/expression | 否 | BTREE | `byte[]` |
| `VARBINARY` | 1..65535，必填 | 否 | literal/expression | 否 | BTREE | `byte[]` |
| `TINYTEXT` / `TEXT` / `MEDIUMTEXT` / `LONGTEXT` | 禁止 | 否 | 禁止默认值 | 否 | 前缀或 FULLTEXT | `String` |
| `TINYBLOB` / `BLOB` / `MEDIUMBLOB` / `LONGBLOB` | 禁止 | 否 | 禁止默认值 | 否 | 前缀 | `byte[]` |
| `DATE` | 禁止 | 否 | literal/expression | 否 | BTREE | `LocalDate` |
| `DATETIME` | fsp 0..6，可选 | 否 | literal/expression | 否 | BTREE | `LocalDateTime` |
| `TIMESTAMP` | fsp 0..6，可选 | 否 | literal/expression | 否 | BTREE | `LocalDateTime` |
| `TIME` | fsp 0..6，可选 | 否 | literal/expression | 否 | BTREE | `LocalTime` |
| `YEAR` | 禁止 | 否 | literal 1901..2155 | 否 | BTREE | `Year` |
| `ENUM` | 值数组必填 | 否 | literal（值之一） | 否 | BTREE | `String` |
| `SET` | 值数组必填，≤64 个值 | 否 | literal（值组合） | 否 | BTREE | `String` |
| `JSON` | 禁止 | 否 | 禁止默认值 | 否 | 不支持普通索引 | `String` |
| `GEOMETRY` | 禁止 | 否 | 禁止默认值 | 否 | SPATIAL（NOT NULL） | `byte[]` |

v1 只做 `GEOMETRY`；`POINT`/`LINESTRING`/`POLYGON` 等具体空间类型 v1.1 再加。

### 5.2 Java 实体

- 映射：`BOOLEAN`→`Boolean`；`TINYINT`/`SMALLINT`/`MEDIUMINT`/`INT`→`Integer`（unsigned `INT`→`Long`）；`BIGINT`→`Long`（unsigned→`BigInteger`）；`FLOAT`→`Float`；`DOUBLE`→`Double`；`DECIMAL`→`BigDecimal`；`BIT(1)`→`Boolean`，`BIT(n>1)`→`byte[]`；`CHAR`/`VARCHAR`/`TEXT` 族→`String`；`BINARY`/`VARBINARY`/`BLOB` 族→`byte[]`；`DATE`→`LocalDate`；`DATETIME`/`TIMESTAMP`→`LocalDateTime`；`TIME`→`LocalTime`；`YEAR`→`Year`；`ENUM`/`SET`/`JSON`→`String`；`GEOMETRY`→`byte[]`。
- 模板：`plain`（显式 getter/setter；Lombok 开关只影响 plain，开启时只生成 `@Data`，不重复手写 getter/setter）、`jpa`、`mybatis-plus`。
- JPA：`@Entity`、`@Table(name="...")`、`@Id`、自增时 `@GeneratedValue(strategy = GenerationType.IDENTITY)`、`@Column(name="...", nullable=..., length=..., precision=..., scale=...)`；TEXT/JSON/ENUM/SET/GEOMETRY 用 `columnDefinition` 保留类型；BLOB 用 `@Lob`。
- MyBatis-Plus：`@TableName("...")`、`@TableId(value="...", type=IdType.AUTO)`（仅自增）、`@TableField("...")`。
- 命名：表名→PascalCase 类名，列名→lowerCamel 字段名；非字母数字替换 `_`，数字开头前加 `_`，Java 关键字/`record`/`sealed`/`var`/`yield`/`_` 后加 `_`；类名冲突（大小写不敏感）加 `_2`；字段名与 `getClass`/`serialVersionUID` 冲突加 `_`。
- 包名：`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`；拒绝 `..`、空段、Java 关键字。
- 导出：先算全部类名/文件名，冲突/非法直接报错列出；写暂存目录，逐个备份已有文件后 rename，失败按备份回滚并清理；覆盖已有文件前在对话框内确认；包路径每段校验且 `canonicalize` 后必须仍在所选目录内。
- Javadoc：`*/`→`*&#47;`，行首 `@`→`&#64;`，`<`/`>`/`&` 转义；表/列注释超长截断。
- 编译：`plain` 用 `javac -encoding UTF-8 -d /tmp/dbdraw-java`；`jpa`/`mybatis-plus` 把 `jakarta.persistence-api`、`mybatis-plus-annotation` 作为 test 依赖编译生成源码。

**自动布局**

- dagre，`rankdir=TB`，按 FK 方向分层；节点尺寸由模型计算（字段数/折叠高度），不依赖 DOM 测量；孤立表在底部按网格排列；全量重排合并为一个 undo。
- 验收：零重叠（矩形相交检测）；100 表布局 p50/p95 记录到 `docs/perf.md`；交叉数记录基线，不承诺零交叉。`<500ms` 作为目标记录，不作为单测硬断言。

## 6. 阶段与判据

### Step 0 环境、仓库与脚手架（0.5d）

- 先建 git 基线：`git init`；`git add AGENTS.md docs .planning`；提交；`.gitignore` 写入 `node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/schemas/`、`.DS_Store`、`*.local`、`*.log`、`/*.erd.json`；加 MIT `LICENSE`。
- 装 rustup stable；记录 `rustc -V`、`cargo -V`。
- 脚手架：先 `rm -rf /tmp/dbdraw-scaffold` 并重建空目录；在 `/tmp/dbdraw-scaffold` 跑 `pnpm create tauri-app dbdraw -m pnpm -t react-ts --identifier dev.dbdraw.DBDraw -y`，再把 `src/`、`src-tauri/`、`package.json`、`vite.config.ts`、`tsconfig*.json`、`index.html`、`public/`、`src-tauri/.gitignore` 复制回仓库；**禁止在仓库根用 `-f`**；根 `.gitignore` 用上面自建版本，不要被脚手架版本覆盖。复制后 `test -f AGENTS.md docs/PLAN.md .planning/STATE.md` 必须为真。
- 依赖：`pnpm add -E @xyflow/react zustand @dagrejs/dagre`；`pnpm add -D -E vitest eslint prettier`（按当日稳定版；记录 `pnpm list --depth 0`）。lockfile 入库。
- 配置：`productName: DBDraw`、窗口标题 DBDraw、`identifier: dev.dbdraw.DBDraw`、生产 CSP 非 null、删除未用的 `opener`、capabilities 只留 `core:default`；dialog/fs 从 Rust 调用，不开放 JS 侧宽权限。
- 目录：`src/model`、`src/canvas`、`src/grid`、`src/ddl`、`src/codegen/java`、`src/layout`、`src/lib`、`scripts`、`docs`。
- CI：加 `.github/workflows/ci.yml`：`pnpm install --frozen-lockfile && pnpm test && pnpm build`；Tauri build 手动/定期。
- 判据：`pnpm tauri dev` 出现标题 DBDraw 的空窗口；`pnpm test` 1 个冒烟测试通过；`pnpm tauri build` 产出 `.app`/`.dmg` 并记录体积与冷启动；`pnpm list --depth 0` 与 AGENTS 表一致；CI 在 PR 上绿；AGENTS/docs/STATE 未被删。任一失败：停在 Step 0，把原始报错写进 STATE「阻塞」。

### Step 1 模型、撤销、文件（1d）

- 模型（当时 v0，现已冻结 v1）、store、按提交合并的快照 undo（上限 100，按字节设上限）、序列化/反序列化、JSON Schema/运行时校验（schema 放 `fixtures/schema/v1.json`，v0 保留历史 fixture）、`migrate`。
- Rust 文件会话：dialog 返回路径由 Rust 持有；`open/save/save_as` 只接收会话 token；原子写 + `.bak` + fsync + 写后 parse。
- 草稿（§4）、单实例、mtime/hash 冲突检测、关窗/退出 dirty 拦截；最近路径写配置文件。
- 判据：`pnpm test` 覆盖 round-trip、undo/redo 边界、未知 schemaVersion 拒绝、重复 ID/损坏 JSON、原子写模拟失败、草稿新于/旧于文件、外部修改冲突；手动 3 表存盘重开一致；`kill -9` 注入后文件可 parse。

### Step 2 表格与字段编辑（2d）

- 行内网格、键盘流（含 IME 守卫）、TSV 粘贴状态机、类型能力矩阵、长度/精度/unsigned、红框校验、PK/NN/AI 校验、ENUM/SET 值编辑器、索引编辑器（类型/前缀）、标识符/注释校验。
- 加 React Testing Library 组件测试：Enter/Tab/Esc、粘贴矩阵、类型校验；测试依赖 `@testing-library/react`、`@testing-library/user-event`、`jsdom`。
- 判据：`pnpm test` 覆盖粘贴（引号内换行/制表符、CRLF、末尾空行）、类型-长度矩阵、非法标识符、自增规则、ENUM 逗号/引号、索引前缀；手动按 §4 表格清单逐条过。

### Step 3 画布与关系（2d）

- React Flow 自定义表节点、拖拽建 1:N（起点=子表/落点=父表）、类型复制含 unsigned、重复列名/无 PK/复合 PK 拦截、级联删除（含子表 FK 列确认）、折叠（UI 状态）、缩放/平移/适配、`Cmd+F`、undo 合并。
- `fixtures/100tables.erd.json` 由 `scripts/gen-fixture.ts`（固定种子）生成，产物入库，便于重建与审阅。
- 判据：`pnpm test` 覆盖方向（A→B / B→A）、命名、类型复制、重复、自引用、无 PK/复合 PK 阻止；`fixtures/100tables.erd.json` 打开 <1s（记录数值）、拖动 FPS 记录；确认删除父表后子表无孤儿 FK 列。

### Step 4 一键中间表（0.5d）

- 浮层预览、命名、类型复制（含 unsigned）、唯一索引、CASCADE、两侧单 PK 校验、同名/超长禁用、自引用/同表两次拒绝、索引/FK 命名。
- 判据：`pnpm test` 覆盖命名、类型复制、重复点击、自引用、超长名、同名表、无 PK/复合 PK；模型断言正确，DDL 真库回归放到 Step 5。

### Step 5 MySQL 9 DDL（1d）

- 类型能力矩阵（§5.1）、`quoteSqlString`、DDL 拼装、拓扑排序、反向 DROP、FK 检查开关、索引/约束命名、复制全部/复制单表（含父表）/导出 `.sql`、information_schema 比对脚本。
- 判据：
  - `pnpm test` 黄金文件（`toMatchFileSnapshot`）通过；改一个映射，`pnpm test -u` 后 golden 变化且人工 diff 审阅。
  - 真库：`scripts/verify-ddl` 成功（内部 drop/recreate `dbdraw_test`，按 `types.sql`→`relations.sql`→`middle-table.sql` 顺序执行，再用 information_schema 比对）；`SHOW WARNINGS` 为空或白名单。
  - DROP 勾选/不勾选各跑两次都成功；DROP 开启时目标库必填，错误库名被 `USE` 行显式暴露并二次确认。
  - Step 5 结束后评审模型，冻结 `schemaVersion=1`；冻结后只增不改。

### Step 6 Java 实体（1d）

- 三模板、Lombok 开关（只影响 plain）、完整类型映射、包名/类名/字段名清洗与冲突、Javadoc 转义、导出目录/原子写/覆盖确认/路径校验。
- 判据：`pnpm test` 快照覆盖每类型映射；`plain`（Lombok 关）`javac -encoding UTF-8 -d /tmp/dbdraw-java` 编译通过；`jpa`/`mybatis-plus` 用 test 依赖编译通过；包名 `../../tmp`、类名冲突、只读目录、部分失败均被拦/无残留。

### Step 7 自动布局（0.5d）

- dagre 布局、模型尺寸、孤立表网格、全量重排一个 undo。
- 判据：`pnpm test` 用 100 表 fixture 断言零重叠；布局耗时 p50/p95 记录到 `docs/perf.md`；不在单测里硬断言 `<500ms`。

### Step 8 打包与发布（0.5d）

- `pnpm tauri build`；体积（`.app`/`.dmg` 分别）、冷启动（定义：重启后到首帧）、空闲内存（app + WebContent）；README（中英文，含非目标、粘贴 vs Excel 导入、MySQL 验证步骤、未签名安装、无自动更新）；LICENSE MIT；GitHub release 手动发布。
- 判据：上述命令 + `du -h` + `footprint -p <pid>`/`ps` 汇总（记录数值）；干净 Mac 安装步骤可复现；运行时 `lsof -i` 无外联。

## 7. 排期（10 个工作日 + 缓冲）

D1 Step0；D2–3 Step1–2；D4–5 Step3；D6 Step4；D7–8 Step5–6；D9 Step7–8；D10 真库回归 + 缓冲。

## 8. 总验收

- 新建 100 表模型：编辑、拖关系、一键中间表、自动布局、存盘重开，全流程不弹编辑模态框（系统文件对话框与破坏性确认除外）、不联网。
- 生成的 SQL 在本机 MySQL 9（服务端版本记录在 STATE）的 `dbdraw_test` 真库执行成功；`information_schema` 与模型一致；DROP 开/关各两次成功；无未白名单警告。
- Java 实体在 Java 17 下 `javac -encoding UTF-8` 编译（plain）；JPA/MP 用 test 依赖编译；包名/类名路径校验通过。
- `pnpm test` 全绿；`pnpm tauri build` 产物满足体积/启动/内存三条线（内存含 WebContent）；原子写/草稿冲突/单实例测试通过。

## 9. 本次修订（2026-12-08）

编号来自 2026-12-08 验收清单。已纳入：C1（git 基线 + 安全脚手架）、C2（原子写/草稿/迁移备份）、C3（dbdraw_test/反向 DROP/凭据）、H2–H15、M1、M3–M17、L1–L8。

未纳入：H1（目标-手段/砍范围）、M2（排期）；Java 三模板、100 表性能、中间表与 §7 排期保持原样。

## 10. 实现现状补充（2026-12-14，随 `docs/BASELINE.md` 更新）

- 数据模型已冻结 `schemaVersion: 1`，旧 v0 打开先写 `.bak.v0`；本项目“开发期 0”仅为历史记录。
- 应用壳补充：macOS 菜单（文件/编辑/视图/窗口/帮助）、`Cmd+N/O/S/Shift+S/F/Z/Shift+Z`、自绘确认/错误/多选/帮助对话框与焦点陷阱、保存前提交当前单元格草稿、窗口标题同步未保存状态、浅/深色与减少动效适配。
- 画布补充：关系检查器内“+ 添加关系”表单、表名搜索 ↑↓ 选择/Enter 定位/点击外部关闭、新建表自动聚焦表名、节点键盘选中、删除/覆盖确认走 danger 语气。
- 交互修正：搜索/适配动画遵循 `prefers-reduced-motion`；打开/新建项目后自动适配视口；快捷键不抢输入框原生撤销；导出对话框在输入阶段禁用非法提交。
- 文档与仓库：`docs/BASELINE.md` 为代码事实基线；`README.md` 为中文主 README，`README.en.md` 为英文版；临时文件不入库（见 `.gitignore`）。
- 仍未完成：Step 8 正式冷启动复测、GitHub Release 发布、干净 Mac 安装复现；公开仓库已推送 <https://github.com/HosheaLi/DBDraw>，详见 `.planning/STATE.md` 阻塞与风险。
