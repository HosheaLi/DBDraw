# DBDraw

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A local-first macOS database modeling tool: design tables on a canvas, drag 1:N relationships, create junction tables in one step, and export MySQL 9 DDL plus Java entities. Everything lives in a single `.erd.json` file. It works offline and never connects to a database or the network.

> Target platform: macOS (tested on arm64). Windows/Linux and additional SQL dialects are out of scope for v1.
> 中文 README: [README.md](README.md)
> GitHub: <https://github.com/HosheaLi/DBDraw>

## Features

- **Canvas & relationships**: custom table nodes, drag from the blue handle on the right side to another table to create a 1:N relationship (source = child, drop target = parent), or use the "Add relationship" form in the inspector. The child foreign-key column copies the parent primary key's type (including unsigned, length, scale, and ENUM values). Missing primary keys, composite primary keys, and duplicate relationships are rejected. Deleting a table, field, or relationship cascades to the affected FK columns. Also includes collapse, zoom/pan, fit-to-window, and `⌘F` table search (↑/↓/Enter/click outside).
- **Spreadsheet-style editing**: inline field grid with Enter/Tab/Esc and IME guards; paste multi-row/multi-column TSV from Excel; type capability matrix drives length/precision/unsigned/auto-increment/default values; ENUM/SET editor (one value per line, commas allowed); indexes (BTREE/FULLTEXT/SPATIAL, prefix length); live validation styling and a summary panel listing every issue.
- **One-click junction table**: pick two tables with single-column primary keys, preview and rename the table/columns in a panel, and create `id` (auto-increment PK) + two typed FK columns + unique index + two CASCADE relationships. Creation is disabled on conflicts such as duplicate/overlong names or incompatible keys.
- **Auto layout**: dagre, parents above children, isolated tables in a grid at the bottom; the whole relayout is a single undo step.
- **Files**: one `.erd.json` per project; atomic writes with `.bak`; debounced crash draft recovery (2s); external-modification conflict dialog (reload/overwrite/save as); single instance; dirty checks on close/quit; recent-path config.
- **Exports**: MySQL 9 `CREATE TABLE` scripts (optional target database, optional DROP, all tables or current table with parent tables); Java entities for `plain` (optional Lombok `@Data`), `JPA`, and `MyBatis-Plus`.
- **Desktop UX**: native macOS menus (File/Edit/View/Window/Help), `⌘N`/`⌘O`/`⌘S`/`⇧⌘S`, custom confirm/error/choice/shortcut dialogs with focus management, light/dark mode, and `prefers-reduced-motion` support.

## Non-goals (v1)

Importing/exporting Excel **files** (pasting from an Excel selection **is** supported), database introspection/sync, creating databases/users, schema diff/ALTER, conceptual/logical/physical layers, branches/versioning, multiple schemas, Windows, additional SQL dialects, table/column duplication (v1.1), and auto-update (manual download). `VECTOR` is not in the v1 type catalog.

## Install & Run

### Build from source (available now)

Requirements: macOS (arm64), Node 26 + pnpm 10, stable Rust (1.100 tested), Xcode command-line tools.

```bash
pnpm install
pnpm tauri dev      # development
PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build
```

Bundles are written to `src-tauri/target/release/bundle/`: `macos/DBDraw.app` and `dmg/DBDraw_0.1.0_aarch64.dmg`.

### Install from a Release (v0.1.0)

1. Download `DBDraw_0.1.0_aarch64.dmg` from [GitHub Releases](https://github.com/HosheaLi/DBDraw/releases) and drag `DBDraw.app` into Applications.
2. The app is unsigned. If Gatekeeper blocks the first launch, right-click `DBDraw.app` → Open, or run:
   ```bash
   xattr -dr com.apple.quarantine /Applications/DBDraw.app
   ```
3. There is no auto-update and no background network access; upgrade by downloading a new build manually.

Re-measure cold start (defined as reboot-to-first-frame) with `scripts/measure-startup`; warm start is not a substitute.

## Usage notes

- Use `⌘S` to save and `⇧⌘S` to save as. Unsaved changes are guarded on close/quit. Active cell edits are committed before save/new/open/quit.
- Drag from a table's **right-side blue handle** to another table: source = child, target = parent. Parents without a primary key or with a composite primary key are rejected. You can also use "Add relationship" in the Relationship section of the inspector.
- Canvas toolbar "Junction table…" → click left table, then right table → review/rename in the panel → create.
- "Auto layout" repositions every table (overwriting manual positions); "Fit to window" only changes the viewport.
- SQL export's target database is optional, but required when DROP is enabled. The dialog always shows the target database and DROP state.
- Drafts and recent path live in `~/Library/Application Support/dev.dbdraw.DBDraw/` (`draft.json`, `config.json`). The project file is the source of truth; config stores only the recent path.
- Shortcuts: `⌘N` new, `⌘O` open, `⌘S` save, `⇧⌘S` save as, `⌘F` find table, `⌘Z`/`⇧⌘Z` undo/redo (native undo inside inputs), `Esc` cancel edit/close overlay. See Help → Keyboard Shortcuts.

## Development & Verification

Tested environment (2026-12-14): macOS 27.2.1 (arm64), Node 26.13.0, pnpm 10.33.0, Rust 1.100.1 / cargo 1.100.1, Xcode 27.2, Java 17.0.20, MySQL client/server 9.7.4.

```bash
pnpm install
pnpm test                         # Vitest (no database required)
pnpm lint
pnpm build                        # tsc + vite
cargo test --manifest-path src-tauri/Cargo.toml
pnpm gen:schema-validator         # regenerate the eval-free validator after schema changes
pnpm tauri dev
PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build
```

The type capability matrix in `src/ddl/types.ts` is the single source for UI, DDL, and Java mappings. The project format is frozen at `schemaVersion: 1`. For the complete code-level facts, see [docs/BASELINE.md](docs/BASELINE.md) (Chinese).

### Real-database verification (dev tool)

The final oracle for DDL is a local MySQL 9 database named `dbdraw_test`:

```bash
# One-time setup (root password is entered interactively; never commit it)
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS dbdraw_test; CREATE USER IF NOT EXISTS 'dbdraw_test'@'localhost' IDENTIFIED BY '<password>'; GRANT ALL PRIVILEGES ON dbdraw_test.* TO 'dbdraw_test'@'localhost'; FLUSH PRIVILEGES;"

# Credentials go in ~/.my.cnf (chmod 600), never in the repo
# [client]
# user=dbdraw_test
# password=<password>

scripts/verify-ddl
```

`scripts/verify-ddl` **drops all tables inside `dbdraw_test`** (the restricted account has no database-level DROP/CREATE), executes `types.sql` → `relations.sql` → `middle-table.sql`, and compares `information_schema` against `fixtures/golden/facts/*.json`; it runs with DROP on and off, twice each. **Do not point it at a database with real data.** Override the database or credentials path with `DBDRAW_DB` / `DBDRAW_MYSQL_CONFIG`.

### Java compilation verification

```bash
scripts/verify-java
```

Requires `javac` 17. JPA / MyBatis-Plus / Lombok jars are looked up in `~/.m2` first, then downloaded to `/tmp/dbdraw-java-deps` when online. Override with `DBDRAW_JPA_JAR`, `DBDRAW_MP_JAR`, `DBDRAW_MYBATIS_JAR`, or `DBDRAW_LOMBOK_JAR` for offline use.

## Repository layout

| Path | Responsibility |
|---|---|
| `src/model/` | Model types, store, undo history, serialization, migration, validation, relationships, table operations, junction tables |
| `src/canvas/` | React Flow canvas, table nodes, relationships, table search, junction-table panel |
| `src/grid/` | Inline field grid, TSV paste, type/default/index/ENUM editors, field rules |
| `src/ddl/` | Type matrix, SQL escaping, DDL builder, expected `information_schema` facts, SQL export dialog |
| `src/codegen/java/` | Java templates, naming rules, Java export dialog |
| `src/layout/` | dagre auto layout |
| `src/lib/` | Tauri invoke wrappers, dialog focus management, DOM helpers |
| `src-tauri/` | Window, menus, dialogs, file sessions, atomic writes, SQL/Java export, drafts/config |
| `fixtures/` | 3/100-table models, golden SQL/Java, schema and migration fixtures |
| `scripts/` | Real-DB verification, Java compilation check, schema validator generation, fixture generators, startup measurement |
| `docs/` | `BASELINE.md` (code facts), `PLAN.md` (scope/acceptance), `perf.md` (measurements) |
| `.planning/STATE.md` | Progress, evidence, decisions, blockers, and risks |

## Security & Data

- File I/O happens only in Rust; the frontend passes session tokens, never arbitrary paths. System file dialogs are opened from Rust.
- Saves use a same-directory temp file + fsync + rename and keep the old file as `.bak`; content is re-read and verified after writing.
- SQL export uses atomic replacement and keeps a `.bak` of an existing file. Java export stages files, renames them one by one, rolls back from backups on failure, and asks before overwriting existing Java files.
- No runtime network requests. Production CSP is strict with no `unsafe-eval`; the JSON Schema validator is precompiled at build time (Ajv standalone).
- No hardcoded credentials; `.my.cnf`, `.env`, and `*.local.json` are not committed. Destructive actions use custom in-app confirmation dialogs.
- `.erd.json` uses `schemaVersion: 1`; higher unknown versions are refused, and migrating v0 writes `.bak.v0` first.

## Documentation

- [docs/BASELINE.md](docs/BASELINE.md): code-level facts baseline (Chinese)
- [docs/PLAN.md](docs/PLAN.md): scope, milestones, and current status (Chinese)
- [docs/perf.md](docs/perf.md): performance measurements and methods (Chinese)
- [.planning/STATE.md](.planning/STATE.md): evidence, decisions, blockers, risks (Chinese)
- [README.md](README.md): 中文 README

## License

MIT — see [LICENSE](LICENSE).
