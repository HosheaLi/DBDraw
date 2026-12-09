/**
 * 从 fixtures/schema/v1.json 生成 Ajv standalone 校验器（无 eval/new Function）。
 * 运行：node scripts/gen-schema-validator.ts
 * 生成：src/model/schemaV1Validator.generated.js
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import Ajv from "ajv";
import standaloneCode from "ajv/dist/standalone/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schemaPath = join(root, "fixtures/schema/v1.json");
const outputPath = join(root, "src/model/schemaV1Validator.generated.js");

const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as object;
const ajv = new Ajv({
  allErrors: true,
  strict: false,
  code: { source: true, esm: true },
});
const validate = ajv.compile(schema);
const moduleCode = standaloneCode(ajv, validate);
// Ajv standalone 在 ESM 输出里仍用 require() 引 runtime helper；
// 当前 schema 只用到 ucs2length，内联为按 code point 计数，浏览器无 eval。
const patched = moduleCode.replace(
  /const (\w+) = require\("ajv\/dist\/runtime\/ucs2length"\)\.default;/g,
  "const $1 = (value) => Array.from(String(value)).length;",
);
if (patched.includes("require(")) {
  throw new Error("生成的校验器仍包含 require()，需要补充 runtime helper 内联");
}

writeFileSync(
  outputPath,
  `// 由 scripts/gen-schema-validator.ts 生成，勿手改。schema: fixtures/schema/v1.json\n${patched}\n`,
);
console.log(`已生成 ${outputPath}`);
