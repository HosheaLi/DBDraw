import { describe, expect, it } from "vitest";

import namingProject from "../../../fixtures/codegen/naming.erd.json";
import typesProject from "../../../fixtures/ddl/types.erd.json";
import type { Project } from "../../model/types";
import { generateJava, type JavaOptions } from "./generate";

const fixtures = [typesProject, namingProject] as unknown as Project[];
const packageName = "com.dbdraw.sample";

const variants: { dir: string; options: JavaOptions }[] = [
  { dir: "plain", options: { template: "plain", lombok: false, packageName } },
  { dir: "plain-lombok", options: { template: "plain", lombok: true, packageName } },
  { dir: "jpa", options: { template: "jpa", lombok: false, packageName } },
  {
    dir: "mybatis-plus",
    options: { template: "mybatis-plus", lombok: false, packageName },
  },
];

describe("Java 黄金文件", () => {
  for (const variant of variants) {
    it(variant.dir, async () => {
      const files = fixtures.flatMap((project) => generateJava(project, variant.options));
      for (const file of files) {
        await expect(file.content).toMatchFileSnapshot(
          `../../../fixtures/golden/java/${variant.dir}/${file.relativePath}`,
        );
      }
    });
  }
});
