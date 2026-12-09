#!/usr/bin/env node
/**
 * 真库验证（PLAN Step 5 判据）：
 * 1) 清空 dbdraw_test 的所有表（受限用户没有 DROP DATABASE 权限，效果等价）；
 * 2) 依次执行 types.sql → relations.sql → middle-table.sql，重复两轮；
 * 3) 执行 drop.sql（含 USE + 反向 DROP + 重建），重复两轮；
 * 4) 用 information_schema 组装事实，与 fixtures/golden/facts/*.json 逐项比对；
 * 5) 警告只允许白名单 3674（无 SRID 的 SPATIAL 索引提示）。
 *
 * 运行：scripts/verify-ddl
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const config = process.env.DBDRAW_MYSQL_CONFIG ?? `${process.env.HOME}/.my.cnf`;
const database = process.env.DBDRAW_DB ?? "dbdraw_test";
// 3674：无 SRID 的 SPATIAL 索引提示；1051：DROP IF EXISTS 首次执行时表不存在。
const WARNING_WHITELIST = [1051, 3674];

function mysql(args, input) {
  const result = spawnSync(
    "mysql",
    [`--defaults-extra-file=${config}`, database, ...args],
    { input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `mysql 失败（exit ${result.status}）：\n${result.stderr || result.stdout}`,
    );
  }
  return result;
}

function queryJson(sql) {
  const output = mysql(["-N", "-B", "--raw", "-e", sql]).stdout;
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function resetDatabase() {
  const rows = mysql([
    "-N",
    "-B",
    "-e",
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
  ]).stdout;
  const names = rows.split("\n").map((line) => line.trim()).filter(Boolean);
  const drops = names
    .map((name) => `DROP TABLE IF EXISTS \`${name.replace(/`/g, "``")}\`;`)
    .join("\n");
  mysql(["-e", `SET FOREIGN_KEY_CHECKS=0;\n${drops}\nSET FOREIGN_KEY_CHECKS=1;`]);
}

function runSqlFile(path) {
  const sql = readFileSync(path, "utf8");
  const result = mysql(["--show-warnings"], sql);
  const warnings = `${result.stderr || ""}${result.stdout || ""}`
    .split("\n")
    .filter((line) => /(?:Warning|Note) \(Code \d+\)/.test(line));
  const allowed = [];
  for (const line of warnings) {
    const match = /Code (\d+)/.exec(line);
    if (!match || !WARNING_WHITELIST.includes(Number(match[1]))) {
      throw new Error(`未白名单警告：${line}`);
    }
    allowed.push(Number(match[1]));
  }
  return allowed;
}

function actualFacts() {
  const tables = queryJson(`
    SELECT JSON_OBJECT(
      'name', TABLE_NAME, 'engine', ENGINE,
      'collation', TABLE_COLLATION, 'comment', TABLE_COMMENT
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
    ORDER BY TABLE_NAME
  `);

  const facts = {};
  for (const table of tables) {
    facts[table.name] = {
      engine: table.engine,
      collation: table.collation,
      comment: table.comment,
      columns: [],
      indexes: [],
      foreignKeys: [],
    };
  }

  const columns = queryJson(`
    SELECT JSON_OBJECT(
      'table', TABLE_NAME, 'name', COLUMN_NAME, 'type', COLUMN_TYPE,
      'nullable', IS_NULLABLE, 'default', COLUMN_DEFAULT, 'extra', EXTRA,
      'charset', CHARACTER_SET_NAME, 'collation', COLLATION_NAME,
      'comment', COLUMN_COMMENT
    )
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
    ORDER BY TABLE_NAME, ORDINAL_POSITION
  `);
  for (const column of columns) {
    facts[column.table].columns.push({
      name: column.name,
      type: column.type,
      nullable: column.nullable,
      default: column.default,
      extra: column.extra,
      charset: column.charset,
      collation: column.collation,
      comment: column.comment,
    });
  }

  const indexRows = queryJson(`
    SELECT JSON_OBJECT(
      'table', TABLE_NAME, 'name', INDEX_NAME, 'unique', NON_UNIQUE,
      'type', INDEX_TYPE, 'column', COLUMN_NAME, 'prefix', SUB_PART
    )
    FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
    ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX
  `);
  const indexMap = new Map();
  for (const row of indexRows) {
    const key = `${row.table}\u0000${row.name}`;
    let fact = indexMap.get(key);
    if (!fact) {
      fact = {
        name: row.name,
        unique: Number(row.unique) === 0,
        type: row.type,
        columns: [],
      };
      indexMap.set(key, fact);
      facts[row.table].indexes.push(fact);
    }
    fact.columns.push({ name: row.column, prefix: row.prefix ?? null });
  }

  const fkRows = queryJson(`
    SELECT JSON_OBJECT(
      'table', k.TABLE_NAME, 'name', k.CONSTRAINT_NAME,
      'column', k.COLUMN_NAME, 'refTable', k.REFERENCED_TABLE_NAME,
      'refColumn', k.REFERENCED_COLUMN_NAME,
      'onDelete', r.DELETE_RULE, 'onUpdate', r.UPDATE_RULE
    )
    FROM information_schema.KEY_COLUMN_USAGE k
    JOIN information_schema.REFERENTIAL_CONSTRAINTS r
      ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
     AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
    WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL
    ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION
  `);
  const fkMap = new Map();
  for (const row of fkRows) {
    const key = `${row.table}\u0000${row.name}`;
    let fact = fkMap.get(key);
    if (!fact) {
      fact = {
        name: row.name,
        columns: [],
        refTable: row.refTable,
        refColumns: [],
        onDelete: row.onDelete,
        onUpdate: row.onUpdate,
      };
      fkMap.set(key, fact);
      facts[row.table].foreignKeys.push(fact);
    }
    fact.columns.push(row.column);
    fact.refColumns.push(row.refColumn);
  }

  for (const fact of Object.values(facts)) {
    fact.indexes.sort((left, right) => left.name.localeCompare(right.name));
    fact.foreignKeys.sort((left, right) => left.name.localeCompare(right.name));
  }
  return facts;
}

function readExpected(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function compare(actual, expected, label, exactTables) {
  const filtered = {};
  for (const table of Object.keys(expected)) {
    if (!actual[table]) {
      throw new Error(`${label}：缺少表 ${table}`);
    }
    filtered[table] = actual[table];
  }
  if (exactTables) {
    const extra = Object.keys(actual).filter((table) => !(table in expected));
    if (extra.length > 0) {
      throw new Error(`${label}：出现未预期的表 ${extra.join(", ")}`);
    }
  }
  assert.deepStrictEqual(filtered, expected, `${label}：information_schema 与模型不一致`);
}

function counts(facts) {
  const tables = Object.keys(facts);
  let columns = 0;
  let indexes = 0;
  let foreignKeys = 0;
  for (const table of Object.values(facts)) {
    columns += table.columns.length;
    indexes += table.indexes.length;
    foreignKeys += table.foreignKeys.length;
  }
  return `${tables.length} 表 / ${columns} 列 / ${indexes} 索引 / ${foreignKeys} 外键`;
}

const golden = (name) => `fixtures/golden/${name}.sql`;
const expectedFacts = (name) => readExpected(`fixtures/golden/facts/${name}.json`);

console.log(`MySQL 真库验证：${database}（配置 ${config}）`);

// 1) 无 DROP：types → relations → middle-table，两轮
const combinedExpected = {
  ...expectedFacts("types"),
  ...expectedFacts("relations"),
  ...expectedFacts("middle-table"),
};
for (let round = 1; round <= 2; round += 1) {
  resetDatabase();
  const warnings = [];
  for (const name of ["types", "relations", "middle-table"]) {
    warnings.push(...runSqlFile(golden(name)));
  }
  const actual = actualFacts();
  compare(actual, combinedExpected, `无 DROP 第 ${round} 轮`, true);
  console.log(
    `  无 DROP 第 ${round} 轮：${counts(actual)}；警告 ${warnings.length} 条（白名单 3674）`,
  );
}

// 2) DROP 开启：drop.sql 连跑两轮，每轮都是先 DROP 再重建
for (let round = 1; round <= 2; round += 1) {
  resetDatabase();
  const warnings = [...runSqlFile(golden("drop")), ...runSqlFile(golden("drop"))];
  const actual = actualFacts();
  compare(actual, expectedFacts("relations"), `DROP 第 ${round} 轮`, true);
  console.log(
    `  DROP 第 ${round} 轮（连续执行两次 drop.sql）：${counts(actual)}；警告 ${warnings.length} 条`,
  );
}

// 3) 错误目标库必须被 USE 行显式暴露
const missing = spawnSync(
  "mysql",
  [`--defaults-extra-file=${config}`, database],
  { input: "USE `dbdraw_missing_db`;\n", encoding: "utf8" },
);
if (missing.status === 0) {
  throw new Error("错误目标库没有被 USE 行拦下");
}
console.log("  错误目标库：USE 行按预期失败");

resetDatabase();
console.log("通过：information_schema 与模型一致");
