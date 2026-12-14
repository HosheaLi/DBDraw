# BASELINE — DBDraw 代码事实基线

> 更新时间：2026-12-14。
> 本文档以当前仓库代码与已验证命令输出为依据，记录“现在实际是什么样”。功能边界、模型、命令、交互、生成规则与安全设置以本文档为准；性能数值以 `docs/perf.md` 为准；执行进度与历史决策以 `.planning/STATE.md` 为准。若其他文档与本文档冲突，以代码和本文档为准并回改其他文档。

## 1. 产品定位与边界

- macOS 单机数据库建模工具，MIT 开源，个人自用，不商业化。
- 目标平台：macOS（arm64 实测）；Windows / Linux、多数据库方言不在 v1 范围。
- 技术栈：Tauri 2 + 系统 WKWebView；前端 React 19 + TypeScript 6 + Vite 8；画布 `@xyflow/react` 13；状态 `zustand` 5；自动布局 `@dagrejs/dagre` 3；测试 Vitest 5 + Testing Library + jsdom。
- 运行时无 Node、无 Electron、无数据库连接、无运行时网络请求；离线可用。
- 数据真相是单个 `.erd.json` 文件（`schemaVersion: 1`）；草稿与最近路径只是辅助恢复信息。
- 功能范围：
  - 画布建表 / 编辑表名与表注释 / 折叠 / 缩放平移 / 适配窗口 / 表名搜索 / 自动布局。
  - 行内字段表格编辑、TSV 剪贴板粘贴、类型能力矩阵、ENUM/SET 编辑、索引编辑、字段与表删除（带级联）。
  - 1:N 关系：拖拽右侧锚点或检查器“添加关系”表单创建；方向为“起点=子表、落点=父表”；外键列复制父主键类型；删除关系/父表/父字段时清理无引用外键列。
  - 一键中间表：选两张单主键表 → 浮层预览并可改名 → 生成 `id` + 两侧外键 + 唯一索引 + 两条 CASCADE 关系。
  - MySQL 9 DDL 导出：全部表或当前表（可递归含父表），可选目标库、可选 DROP（反向拓扑，开启 DROP 时目标库必填）。
  - Java 实体导出：`plain`（可 Lombok `@Data`）、`jpa`、`mybatis-plus` 三模板。
- 明确的非目标：Excel 文件导入/导出（**剪贴板粘贴在范围内**）、数据库反拉与同步、建库/建账号、schema diff/ALTER、概念/逻辑/物理三层、分支/版本、多 schema、Windows、多数据库方言、复制表/字段（v1.1）、自动更新（手动下载）。`VECTOR` 不在 v1 类型目录。

## 2. 版本与工具链事实

2026-12-14 实测：

- 运行环境：macOS 27.2.1 (arm64)、Node v26.13.0、pnpm 10.33.0、Rust 1.100.1 / cargo 1.100.1、javac 17.0.20、MySQL 客户端/服务端 9.7.4。
- 实际依赖（`pnpm list --depth 0`）：
  - 生产：`@dagrejs/dagre@3.1.4`、`@tauri-apps/api@2.13.0`、`@xyflow/react@13.0.3`、`ajv@8.20.0`、`react@19.3.1`、`react-dom@19.3.1`、`zustand@5.1.0`。
  - 开发：`@eslint/js@10.0.1`、`@tauri-apps/cli@2.13.0`、`@testing-library/react@16.3.3`、`@testing-library/user-event@14.6.14`、`@types/react@19.3.3`、`@types/react-dom@19.3.0`、`@vitejs/plugin-react@6.3.1`、`eslint@10.16.0`、`globals@17.15.0`、`jsdom@31.0.1`、`prettier@3.10.2`、`typescript@6.0.3`、`typescript-eslint@8.75.0`、`vite@8.4.2`、`vitest@5.1.2`。
- Tauri 配置：窗口 1280×800，最小 1040×640；`identifier: dev.dbdraw.DBDraw`；`productName/version: DBDraw / 0.1.0`。
- 生产 CSP：`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: http://asset.localhost data:; font-src 'self' data:; connect-src ipc: http://ipc.localhost`；另设 `devCsp` 支持 Vite HMR。生产 CSP 不使用 `unsafe-eval`。
- Tauri capabilities：`core:default` + `core:window:allow-set-title`；未启用 `fs`/`opener` 宽权限。

## 3. 仓库结构（代码职责）

| 路径 | 实际职责与关键文件 |
|---|---|
| `src/model/` | 唯一数据模型与纯逻辑：`types.ts`（`CURRENT_SCHEMA_VERSION = 1`）、`factory.ts`、`store.ts`、`history.ts`、`serialize.ts`、`migrate.ts`、`validation.ts`、`session.ts`、`identifiers.ts`、`relations.ts`、`middleTable.ts`、`tableOps.ts`、`schemaV1Validator.generated.js/.d.ts` |
| `src/ddl/` | `types.ts`（类型能力矩阵唯一来源）、`sql.ts`（引号/转义/列定义/默认值）、`ddl.ts`（校验/拓扑/DDL/导出范围/命名）、`facts.ts`（information_schema 期望值）、`ExportDialog.tsx` |
| `src/grid/` | `Workspace.tsx`（画布 + 右侧检查器）、`FieldGrid.tsx`、`columns.ts`、`EditableText.tsx`、`TypeSelect.tsx`、`LengthCell.tsx`、`DefaultCell.tsx`、`EnumEditor.tsx`、`IndexEditor.tsx`、`fieldRules.ts`、`tsv.ts`、`paste.ts` |
| `src/canvas/` | `Canvas.tsx`、`TableNode.tsx`、`nodes.ts`、`TableSearch.tsx`、`search.ts`、`RelationList.tsx`、`MiddleTableDialog.tsx`、`uiStore.ts` |
| `src/codegen/java/` | `naming.ts`、`generate.ts`、`JavaExportDialog.tsx` |
| `src/layout/` | `layout.ts`（dagre 自动布局与交叉数基线） |
| `src/lib/` | `backend.ts`（Tauri invoke 封装）、`dialog.ts`（弹窗焦点/Esc）、`dom.ts`（可编辑目标/失焦/减少动效） |
| `src/App.tsx` / `src/App.css` | 应用壳：工具栏、菜单事件、快捷键、对话框、草稿恢复、保存/打开/导出、状态栏、浅/深色样式 |
| `src-tauri/` | Rust 壳与文件 IO：`src/lib.rs`（菜单/窗口/退出/单实例）、`src/session.rs`（会话 token、原子写、草稿、配置、SQL/Java 导出、测试）、`tauri.conf.json`、`capabilities/default.json` |
| `fixtures/` | 3 表/100 表模型、DDL/Java 黄金文件、`fixtures/schema/v1.json` 与 `v0.json`、`fixtures/migrate/v0.erd.json` |
| `scripts/` | `verify-ddl(.mjs)`、`verify-java`、`measure-startup`、`gen-fixture.ts`、`gen-ddl-fixtures.ts`、`gen-java-fixtures.ts`、`gen-schema-validator.ts` |
| `docs/` | `BASELINE.md`（本文）、`PLAN.md`（范围与阶段判据）、`perf.md`（性能实测） |
| `.planning/STATE.md` | 阶段证据、决策、阻塞与风险 |
| `.github/workflows/ci.yml` | CI：Node 24 + pnpm 10.33.0，执行 `pnpm install --frozen-lockfile`、`pnpm test`、`pnpm build` |

## 4. 数据流与状态

```
React 视图（App / Workspace / Canvas / FieldGrid）
  │ zustand action（updateProject / replaceProject / undo / redo / markSaved）
  ▼
useProjectStore：project、baseline、history、session
  │ 纯函数
  ├─ 模型操作（tableOps / relations / middleTable / identifiers）
  ├─ DDL（types / sql / ddl / facts）
  ├─ Java（naming / generate）
  └─ 布局（layout）
  ▼
Tauri command（Rust 持有路径 token；前端不传任意路径）
  ▼
.erd.json / .sql / Java 文件 / draft.json / config.json
```

- `useProjectStore.updateProject(recipe, mergeKey?)` 生成新不可变 `Project` 并压入快照历史；未变化（返回同一引用）不入历史。`mergeKey` 相同且连续时合并为一条历史。
- `selectDirty(state)`：`state.project !== state.baseline`；`markSaved` 将当前 `project` 设为新 baseline；`replaceProject` 重置历史并把 `baseline` 设为传入值（缺省同 `project`）。
- 历史默认上限 100 条、约 32 MiB；`undo`/`redo` 清空合并键。所有模型修改都经 store，视图不直接改 JSON。
- 画布 UI 状态单独在 `useCanvasUiStore`：`selectedTableId`、`collapsed`、`notice`、`focusRequest`；折叠状态不进模型、不产生 undo。

## 5. 模型、校验与迁移

- `Project { schemaVersion: 1, name, tables[], relations[] }`。
- `Table { id, name, comment, x, y, fields[], indexes[] }`；`Field { id, name, type, len?, scale?, unsigned?, notNull, pk, autoInc, default?, defaultKind, comment?, enumValues? }`；`Index { id, name, columns[{ fieldId, prefixLength? }], unique, type? }`；`Relation { id, childTable, childField, parentTable, parentField, onDelete, onUpdate }`。
- 引用动作：`RESTRICT | CASCADE | SET NULL | NO ACTION`；`SET NULL` 仅允许外键列可空。`IndexType`：`BTREE | FULLTEXT | SPATIAL`。
- ID 使用 UUID（`crypto.randomUUID()`）；重命名不改 ID；坐标存 `Table.x/y`。
- 校验顺序（`parseProject`）：32 MiB 上限 → `JSON.parse` → 版本迁移 → 预编译 JSON Schema 校验（`fixtures/schema/v1.json` 生成）→ 全项目 ID 唯一 → 表/字段/索引/关系引用完整性。错误类型：`too_large`、`invalid_json`、`invalid_shape`、`unsupported_version`、`duplicate_id`、`broken_reference`。
- 迁移：当前 v1；`v0 → v1` 只提升版本号（结构相同）；高于当前版本拒绝打开。打开旧版本前在 Rust 侧写 `<file>.bak.v<old>`（已存在不覆盖）；草稿恢复时备份失败不阻断。未知结构或断引用详情随错误返回 UI。
- 标识符公共规则：≤64 字符（按 Unicode 码点）、大小写不敏感唯一、禁止空名与 NUL；表注释 ≤2048、列注释 ≤1024；SQL 标识符用反引号转义（`` ` `` 写两次）；超长索引/FK 名保留前 55 字符 + `_` + 8 位 FNV-1a hash，冲突追加 `_2` 等。
- `normalizeFieldForType` 在切换类型时清理新类型不允许的 length/scale/unsigned/autoInc/default/enumValues，并按能力矩阵初始化 `defaultKind` 与 `enumValues`。

## 6. 文件、草稿与 Rust 命令

注册的 Tauri 命令（`src-tauri/src/lib.rs`）：

`open_project_dialog`、`save_project`、`save_project_as`、`export_sql`、`pick_java_dir`、`java_export_conflicts`、`export_java`、`reload_project`、`backup_migration`、`write_draft`、`read_draft`、`clear_draft`、`check_draft`、`restore_draft`、`get_recent_path`、`confirm_close`、`confirm_quit`。

行为事实：

- **会话 token**：打开/另存为后 Rust 将路径存入内存 map 并返回随机 UUID token；前端后续保存/重载/迁移备份/草稿恢复只传 token。`open_project_dialog` 与 `save_project_as` 的文件对话框在 Rust 侧执行；Java 目录选择也返回独立 token。token 失效返回 `unknown_token`。
- **项目保存**：`atomic_write` 要求内容为合法 JSON；同目录临时文件（`.名称.tmp-uuid`）→ flush/fsync → 已有文件先复制为 `.bak`（fsync）→ rename → 目录 fsync → 回读并再次校验 JSON。失败清理临时文件、不替换原文件。
- **外部修改检测**：`save_project` 比较 `baseMtimeMs` + `baseHash`（SHA-256）；不匹配返回 `code: "conflict"` 与当前 `FileMeta`。`force`（前端进入覆盖/另存流程时）传空基准绕过比较。冲突弹窗提供“取消 / 重新加载 / 覆盖 / 另存为”。
- **导出 SQL**：`export_sql` 要求内容非空，保存对话框默认 `.sql`，写入后回读逐字节比对；同样使用原子替换并保留 `.bak`。目标库只在脚本首行写 `USE`，产品不硬编码测试库。
- **Java 导出**：`pick_java_dir` 选目录得 token；`java_export_conflicts` 预检同名文件；`export_java` 写暂存目录 `.dbdraw-java-tmp-*`，逐个备份已有文件到 `.dbdraw-java-backup-*` 后 rename，失败按备份回滚并清理；校验文件名（`.java`、合法 Java 标识符、不重复、非空）与包路径（每段合法、禁止 `.`/`..`、解析后仍在所选根目录内）。返回 `{ path, written, conflicts }`。
- **草稿**：`appDataDir/draft.json` 存 `Draft { filePath, baseMtimeMs, baseHash, contentHash, updatedAtMs, content }`；前端在 dirty 后 2 秒防抖 `write_draft`；启动 `check_draft` + `shouldOfferDraft` 判断（草稿内容非空、文件基准匹配、草稿内容与文件不同且草稿更新时间晚于文件 mtime）；恢复时以重新读取的磁盘内容或空项目作为 baseline，恢复后仍为 dirty。
- **配置**：`appConfigDir/config.json` 只记 `recentPath`（不存项目内容）；当前代码没有“启动自动恢复最近项目”。
- **关闭/退出**：自建 macOS 菜单接管 `Cmd+Q`（`quit`）与窗口关闭事件，Rust 发出 `close-requested` / `quit-requested`，前端 dirty 时弹确认，确认后调用 `confirm_close` / `confirm_quit` 放行。单实例插件再次启动时聚焦已有主窗口。
- **扩展名**：项目保存自动补 `.erd.json`（`.json` 替换为 `.erd.json`，无扩展名追加 `.erd.json`）；SQL 导出自动补 `.sql`。

## 7. 当前交互事实

### 应用壳与快捷键

- 工具栏：新建、打开…、保存、另存为…、导出 SQL…、导出 Java…、撤销、重做；右侧显示当前路径与“· 未保存”，窗口标题同步为项目名 + ` — 已编辑`（未保存时）。
- macOS 菜单：DBDraw（关于、服务、隐藏、退出等）、文件（新建项目 `Cmd+N`、打开… `Cmd+O`、保存 `Cmd+S`、另存为… `Cmd+Shift+S`、导出 SQL…、导出 Java…）、编辑（系统撤销/重做/剪切/复制/粘贴/全选）、视图（适配窗口）、窗口（最小化/关闭）、帮助（键盘快捷键）。菜单命令通过 Rust `menu-command` 事件转给前端。
- 前端键盘：`Cmd+S` 保存、`Cmd+Shift+S` 另存为、`Cmd+Z`/`Cmd+Shift+Z` 在非可编辑目标上撤销/重做（输入框内保留原生撤销）、`Cmd+F` 非输入态打开表名搜索、`Cmd+N`/`Cmd+O` 新建/打开；保存/新建/打开/退出前会先 `flushActiveEditable()` 提交当前单元格草稿。
- 对话框：错误框、确认框（`normal`/`danger` 语气）、多选项冲突框、帮助快捷键框；统一 `useDialogFocus`（打开聚焦、Tab 循环、Esc 关闭、关闭后焦点回到触发元素）。删除/覆盖等破坏性操作使用 danger 样式并默认聚焦取消按钮。
- 状态栏与画布提示常驻；状态栏 `role="status" aria-live="polite"`；窗口最小 1040×640；支持浅/深色（`prefers-color-scheme`）与 `prefers-reduced-motion`（减少动画时视口动画时长为 0）。

### 画布与关系

- 表节点显示表名、字段名/类型（INT、VARCHAR(64)、DECIMAL(12,2)、BIGINT unsigned）、PK/AI/FK 徽标；折叠为标题条（显示字段数）；可聚焦节点按 Enter/Space 选中。
- 右侧锚点拖到另一张表（节点主体或自引用）建立关系；起点表为子表、落点表为父表；锚点对锚点也可连接。`connectionMode="Loose"`、`connectionRadius=36`。
- 关系校验：父表必须单列主键；重复关系、子表同名（大小写不敏感）列冲突、目标表不存在均拒绝并提示；自引用允许；默认 `ON DELETE RESTRICT` / `ON UPDATE RESTRICT`。
- 关系创建后子表追加 `<父表>_<父主键>` 外键列，复制父主键的 `type/len/scale/unsigned/enumValues`；外键列默认可空（`notNull=false`）。一次拖拽或建关系 = 一次 `updateProject` = 一条 undo。
- 检查器“关系”区显示与当前表相关的关系卡（子表侧/父表侧）、ON DELETE/ON UPDATE 选择（非法 `SET NULL` 禁用并提示）、定位、删除；“+ 添加关系”可选择父表并调用同一 `addRelation`。
- 删除表/字段/关系会级联清理引用与无引用外键列；删除父表/父字段删除子表 FK 列，删除关系时若无其他关系引用也删除该列。
- 画布工具栏：`+ 新建表`（定位到视口并派发聚焦表名事件）、`自动布局`、`适配窗口`、`中间表…`、`查找… ⌘F`。自动布局 = dagre 全量重排，只改 `x/y`，一条 undo，随后 fitView。
- 表名搜索：`Cmd+F` 或按钮打开；大小写不敏感包含过滤；↑↓ 切换、Enter 定位并选中、Esc 关闭、点击外部关闭；定位动画遵循减少动效。
- 中间表：工具栏启动后依次点左表、右表（Esc 取消；同表第二次点击提示）；浮层可改左右表、表名、两列名并显示预览；任何校验错误都禁用“创建”；创建只产生一条 undo 并选中新表。
- 项目打开/新建后（session token 变化）延迟 60ms 执行 `fitView({ padding: 0.2, maxZoom: 1, duration: 0 })`，并清空 notice/FPS。
- 节点拖动中的坐标只存在本地 `livePositions`，拖拽结束写入模型并取整 `x/y`；dev 构建显示拖拽 FPS 徽标。

### 字段表格与检查器

- 列顺序（也是粘贴对齐顺序）：名称、类型、长度/精度、无符号、非空、主键、自增、默认值、ENUM/SET 值、注释、操作。
- 键盘：Enter 提交并下移/末行新增字段，Tab 提交并右移且跳过禁用/不存在单元格，Esc 取消单元格草稿；IME composition 期间不处理；类型下拉打开时 Enter 只确认选择；勾选框支持 Enter，空格走原生切换。
- 单元格本地草稿 + 实时校验：非法值红框（`aria-invalid`/-errormessage）、底部“校验未通过”摘要（第 N 行 · 列：原因），摘要项可点击聚焦到对应行。非法输入不写入模型；切换类型通过能力矩阵清理不合法属性。
- 校验规则：表/列/索引标识符 ≤64 且大小写不敏感查重；表/列注释上限；类型未知；长度/精度/小数位按矩阵；unsigned 能力；默认值按类型与 `defaultKind`（数字字面量正则、TEXT/BLOB/JSON/GEOMETRY 禁默认值、表达式限制）；ENUM/SET 值数量与单值长度、必填；每表最多一个自增、自增必须整数且为主键或单列唯一索引且非空；索引至少一列、列存在且不重复、索引类型支持、FULLTEXT 仅文本族且不可唯一/无前缀、SPATIAL 仅几何且列非空、TEXT/BLOB 普通索引必须有 1..255 前缀且其他类型不允许前缀。
- ENUM/SET 编辑器：每行一个值（允许逗号/引号/反斜杠作为普通字符），最多 65535（ENUM）/64（SET）个、单值 ≤255 字符，保存前校验，显示 chip 预览。
- TSV 粘贴：双引号包裹、`""` 转义、引号内 `\t`/`\n`/CRLF、末尾单个换行不产生空行；从当前单元格按列对齐填充，越界忽略，行数超出自动补字段；先应用类型再应用依赖类型的列；整次粘贴一条 update；粘贴后表格重挂载清除旧草稿。支持 `text/plain`、`text` 与异步 clipboard item。
- 索引编辑器：名称、类型 BTREE/FULLTEXT/SPATIAL、唯一、按字段勾选列、TEXT/BLOB 的 BTREE 前缀输入（1..255 正整数，边输入边校验），错误汇总。
- 表头可编辑表名/表注释并实时校验；删除表确认；空选中态显示提示。

### 导出对话框

- SQL：范围“全部表 / 当前表（未选中禁用）”，当前表可勾选“包含被引用的父表”（关闭时提示缺失父表并省略对应 FK），目标库可选（DROP 时必填），DROP 复选框；错误内联显示；导出经 Rust 保存对话框写 `.sql`。
- Java：模板 `plain（显式 getter/setter）` / `JPA（jakarta.persistence）` / `MyBatis-Plus`；Lombok 仅 `plain` 可用；包名默认 `com.example.dbdraw`；实时生成并显示类数与类名，非法包名/命名冲突显示错误并禁用导出；选目录后先预检冲突，有冲突在对话框内显示“取消 / 覆盖并导出”，覆盖调用 `open=true`；导出成功关闭。

## 8. DDL 生成规则

- 生成前 `collectDdlIssues` 汇总所有表/字段/索引/关系问题并抛 `DdlError`（含 issues 列表）；关系两侧 `renderColumnType` 必须大小写不敏感一致；`SET NULL` 要求子列可空且非自增。
- 类型能力矩阵在 `src/ddl/types.ts`，UI / DDL / Java 共用：支持 `BOOLEAN`（逻辑类型，DDL 输出 `TINYINT`，不写 `(1)`）、整数 `TINYINT/SMALLINT/MEDIUMINT/INT/BIGINT`（无长度、允许 unsigned）、`DECIMAL(p 1..65, s 0..30, s≤p)`、`FLOAT/DOUBLE`、`BIT(1..64)`、`CHAR(1..255)`、`VARCHAR(1..16383)`、`BINARY(1..255)`、`VARBINARY(1..65535)`、四族 TEXT、四族 BLOB、`DATE`、`DATETIME/TIMESTAMP/TIME(fsp 0..6)`、`YEAR`、`ENUM`、`SET`、`JSON`、`GEOMETRY`；不含 `VECTOR`。布尔默认值只允许 `number`/`expression`；文本/BLOB 长度按能力必填或禁止；`JSON/GEOMETRY` 无默认值、`GEOMETRY` 仅 SPATIAL 索引。
- 字符串字面量 `quoteSqlString`：`'` → `''`、`\` → `\\`、NUL→`\0`、CR→`\r`、LF→`\n`、Ctrl-Z→`\Z`；不依赖 `NO_BACKSLASH_ESCAPES`。列默认值由 `defaultKind` 决定：string 加引号、number 原样、expression 按类型校验后原样（`DATE`/`TIME` 的 `CURRENT_DATE`/`CURRENT_TIME` 输出加括号；`DATETIME/TIMESTAMP` 允许 `CURRENT_TIMESTAMP`/`CURRENT_TIMESTAMP(n)`；`BIT` 允许 `b'0'`/`b'1'`；其他仅 `NULL`）。
- `renderColumnType`：整数不输出 display width；有长度/精度类型按规则输出；ENUM/SET 输出值列表；unsigned 追加 ` unsigned`；`BOOLEAN` 强制 `TINYINT`。列定义含 NOT NULL（`notNull || autoInc`）、默认值、`AUTO_INCREMENT`、注释。
- 创建顺序：FK 依赖拓扑（父表先于子表）；自引用不参与分层；有环时剩余表按项目顺序追加并用 `SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS; SET FOREIGN_KEY_CHECKS=0; ... SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS;` 包裹。DROP 按创建顺序反向输出，默认关闭。
- 索引：PK 单独 `PRIMARY KEY`；普通/唯一/FULLTEXT/SPATIAL 关键字；外键列若无可用索引（首列为 FK 列且 BTREE）自动补 `idx_<表>_<列>`，避免 MySQL 自动生成索引造成 facts 差异。
- FK 命名：`fk_<child>_<parent>`，同一对表多条关系按出现顺序追加 `_1`、`_2`；超长/冲突通过 `makeUniqueSqlName` 处理。
- 表尾固定 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`，有表注释时 `COMMENT=...`；脚本含头部注释（未填目标库时提示先 `USE <目标库>;`），不写时间戳。
- `selectExportScope`：全部表或当前表；当前表默认递归包含父表；未包含的父表名返回 `missingParents` 并在 UI 提示，相关 FK 不导出。
- facts（`expectedSchemaFacts`）用于 `scripts/verify-ddl` 与 `information_schema` 比对：MySQL 归一差异已建模（类型名小写、ENUM/SET 值保留大小写、PK/AI 列隐含 NO、SPATIAL 前缀 32、DECIMAL 默认补零、DATE/TIME 表达式归一 `curdate()`/`curtime()`、时间默认 `DEFAULT_GENERATED` 等）。

## 9. Java 实体生成

- 类型映射（`javaTypeFor`）：`BOOLEAN`→`Boolean`；`TINYINT/SMALLINT/MEDIUMINT`→`Integer`；`INT`→`Integer`（unsigned→`Long`）；`BIGINT`→`Long`（unsigned→`BigInteger`）；`DECIMAL`→`BigDecimal`；`FLOAT`→`Float`；`DOUBLE`→`Double`；`BIT(1)`→`Boolean`/`BIT(n>1)`→`byte[]`；`CHAR/VARCHAR/TEXT 族/ENUM/SET/JSON`→`String`；`BINARY/VARBINARY/BLOB 族/GEOMETRY`→`byte[]`；`DATE`→`LocalDate`；`DATETIME/TIMESTAMP`→`LocalDateTime`；`TIME`→`LocalTime`；`YEAR`→`Year`。
- 命名：表名→PascalCase 类名，列名→lowerCamel 字段名；非 `[A-Za-z0-9]` 替换分隔，数字开头前加 `_`，Java 关键字/保留名（含 `record/sealed/permits/var/yield/_`）追加 `_`，`getClass`/`serialVersionUID` 追加 `_`；类名大小写不敏感冲突追加 `_2`、`_3`；字段清洗后重名直接报错，非 ASCII 名退化为 `Table`/`field`。
- 包名：段必须匹配 `[A-Za-z_$][A-Za-z0-9_$]*` 且非 Java 关键字；禁止空段与 `..`；生成前校验并禁用导出。
- 模板：`plain` 默认显式 getter/setter，Lombok 开启时加 `@Data` 且不手写 getter/setter；`jpa` 生成 `@Entity`、`@Table(name=...)`、`@Id`、自增 `@GeneratedValue(strategy = GenerationType.IDENTITY)`、`@Column(name, nullable, length?, precision/scale?, columnDefinition?)`，TEXT/JSON/ENUM/SET/GEOMETRY 用 `columnDefinition`，BLOB 加 `@Lob`；`mybatis-plus` 生成 `@TableName`、`@TableId`（自增 `IdType.AUTO` 否则无 type）、非主键 `@TableField`。
- Javadoc 转义：先截断 1000 字符再转义 `& < >`、`*/` → `*&#47;`、行首 `@` → `&#64;`；类/字段注释均使用。
- 代码按类名排序生成；输出路径为 `<packagePath>/<ClassName>.java`。已知限制：JPA 复合主键会生成多个 `@Id` 但没有 `@IdClass`/`@EmbeddedId`，可编译但 Hibernate 运行时会拒绝（留待 v1.1）。

## 10. 自动布局

- dagre `graphlib.Graph({ multigraph: true })`；`rankdir: "TB"`、`nodesep: 60`、`ranksep: 90`、`marginx: 60`、`marginy: 80`；边为父表→子表（父表在上），跳过自引用，重复边去重。
- 节点尺寸估算：宽 240；高 = 表头 31 + 表体（折叠或空表 26；否则 4 + 字段数×20）+ 1。
- 孤立表（无任何关系）在连通分量下方 100px，按 `ceil(sqrt(n))` 列网格排列（列间距 70、行间距 60、行高取该行最大高度）。
- 返回每个表的位置/矩形/连通/孤立集合；`applyLayout` 只改 `x/y`，无变化返回同一对象；调用方一次 `updateProject` = 一条 undo。
- `countEdgeCrossings` 使用节点中心直线近似交叉数，仅作趋势基线。

## 11. 安全与数据保护

- 文件 IO 只在 Rust；前端只持有会话 token；系统文件对话框在 Rust 侧调用；未启用宽 `fs` 权限；不使用 `opener`。
- 生产 CSP 严格且无 `unsafe-eval`；Ajv 校验器由 `scripts/gen-schema-validator.ts` 在构建期预编译为 `src/model/schemaV1Validator.generated.js`，运行时无 `eval`/`new Function`/`require`，`src/model/validation.test.ts` 有断言防止回退。
- 保存/导出使用同目录临时文件 + fsync + rename；项目与草稿写后回读校验；旧文件保留 `.bak`；迁移备份 `.bak.vN` 不覆盖；README/文档不写凭据，测试库凭据仅在本机 `~/.my.cnf`。
- Java 导出校验文件名/包路径/根目录前缀，暂存与回滚避免部分写入残留；SQL 导出写后逐字节校验。
- 运行时没有网络请求；历史 `lsof -nP -i` 验证 app 与 WebContent 无 socket（详见 STATE）。
- 破坏性操作使用自绘确认对话框（不用 WKWebView 中不可靠的 `window.confirm`），删除/覆盖提供二次确认。

## 12. 验证结果（2026-12-14）

- `pnpm test`：**31 个测试文件 / 189 个测试通过**（Vitest 5.1.2，jsdom；输出含 100 表布局 p50=11.7ms、p95=14.3ms、crossings=270）。
- `pnpm lint`：exit 0（ESLint 10.16.0）。
- `pnpm build`：exit 0（`tsc` + `vite build`；JS 654.91 kB / gzip 206.25 kB、CSS 36.07 kB / gzip 6.80 kB；Vite 提示 chunk >500 kB 与 react-compiler-runtime 模块级指令警告，不影响构建）。
- `cargo test --manifest-path src-tauri/Cargo.toml`：**12 passed**（原子写/.bak、非法 JSON、中断临时文件、SQL 文本写、迁移备份、三表 fixture、外部修改检测、扩展名、草稿字段、Java 导出冲突/覆盖/路径穿越/只读目录/回滚等）。
- `PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build`：exit 0；`DBDraw.app` **4.49 MiB**、`DBDraw_0.1.0_aarch64.dmg` **2.23 MiB**；`scripts/measure-startup`（未重启系统，仅是热启动）**1107 ms**。正式冷启动仍需重启复测。
- 安装验证（2026-12-14）：DMG `hdiutil verify` 通过；挂载后含 `DBDraw.app` 与 `Applications` 链接；`ditto` 安装到 `/Applications/DBDraw.app` 后与 DMG 内 bundle 一致；ad-hoc 签名、arm64、`dev.dbdraw.DBDraw 0.1.0`；本机 Gatekeeper `assessments disabled`，无法复现系统拦截弹窗，模拟 quarantine 后验证 `xattr -dr com.apple.quarantine` 可清除；从 `/Applications` 启动窗口正常渲染（热启动 484ms，未重启系统）。
- 真库/Java 编译验证的历史通过记录与依赖环境见 `.planning/STATE.md`：`scripts/verify-ddl` 与 `scripts/verify-java` 曾在 2026-12-09 通过；本次文档整理未重新执行这两条需要本机 MySQL/工具链依赖的脚本。
- CI：`.github/workflows/ci.yml` 使用 Node 24 + pnpm 10.33.0；步骤为 frozen lockfile 安装、测试、构建；Tauri build 未进 CI（需 macOS runner）。

## 13. 已知限制与风险（摘要）

- Step 8 正式“重启后到首帧”冷启动尚未在白屏修复后重新测量；此前白屏首帧数值作废，热启动数值不能替代冷启动。
- GitHub 公开仓库已创建并推送：<https://github.com/HosheaLi/DBDraw>（本地远端名 `github`；`origin` 仍是 Gitea NAS 地址）。GitHub Release `v0.1.0` 已发布并附 `DBDraw_0.1.0_aarch64.dmg`：<https://github.com/HosheaLi/DBDraw/releases/tag/v0.1.0>。干净 Mac 的 Gatekeeper 流程未在另一台机器复现。
- JPA 复合主键生成多个 `@Id` 的问题（见 §9）。
- MySQL 9.7.4 为 innovation release；NAS 版本未验证；`dbdraw_test` 账号无库级 DROP/CREATE 权限，verify 脚本按清空库内表处理。
- `GEOMETRY` + SPATIAL 索引在 MySQL 9.7.4 产生 3674 提示（无 SRID），verify 白名单该警告；v1 模型无 SRID。
- 非 ASCII 表/列名在 Java 中折叠为 `Table`/`field`，多张表得到 `Table`、`Table_2` 等，可编译但可读性差。
- 自动布局全量重排覆盖手动坐标；dagre 布局耗时受机器负载影响（9–24ms 级波动）；交叉数只作基线。
- 折叠状态按表 id 存在 UI store，不随文件重置；未进模型/undo。
- 节点尺寸是 CSS 估算；若调整表头/行高需同步 `tableNodeSize`。
- Java 导出逐文件 rename + 备份回滚，不是整目录原子替换；进程崩溃仍可能留下已写文件。
- 项目文件大于 32 MiB 拒绝；旧版本迁移只做 v0→v1 版本号提升，破坏性字段扩展需 v2 迁移、备份与测试。

## 14. 文档维护约定

- 修改数据模型 / Tauri 命令 / 交互 / DDL 或 Java 规则时，先改代码与测试，再同步更新本文档对应章节。
- 更新黄金 SQL/Java 必须走 `pnpm test -u`（`toMatchFileSnapshot`）或 `UPDATE_GOLDEN=1`，人工 diff 后再做真库/`javac` 验证；不要手改生成物。
- `fixtures/schema/v1.json` 变更后运行 `pnpm gen:schema-validator` 重新生成校验器，并保留无 eval/require 的测试断言。
- 临时文件（未命名项目、`INDEX.md`、`.dsh/`、`dist/`、`.DS_Store`、草稿/验证产物）不入库；`.gitignore` 已覆盖这些路径。真实验证证据、决策与风险追加到 `.planning/STATE.md`。
