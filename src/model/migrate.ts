import type { Project } from "./types";
import { CURRENT_SCHEMA_VERSION } from "./types";

export type ProjectErrorCode =
  | "too_large"
  | "invalid_json"
  | "invalid_shape"
  | "unsupported_version"
  | "duplicate_id"
  | "broken_reference";

export class ProjectParseError extends Error {
  readonly code: ProjectErrorCode;
  readonly issues: string[];

  constructor(code: ProjectErrorCode, message: string, issues: string[] = []) {
    super(message);
    this.name = "ProjectParseError";
    this.code = code;
    this.issues = issues;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 按 schemaVersion 逐级升级。v0 → v1 只提升版本号（结构相同）；
 * 未知高版本必须拒绝打开。
 */
export function migrateProject(raw: unknown): Project {
  if (!isRecord(raw)) {
    throw new ProjectParseError("invalid_shape", "项目根节点必须是对象");
  }

  const version = raw.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    throw new ProjectParseError("invalid_shape", "schemaVersion 必须是非负整数");
  }

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new ProjectParseError(
      "unsupported_version",
      `项目版本 ${version} 高于当前支持的版本 ${CURRENT_SCHEMA_VERSION}`,
    );
  }

  if (version === 0) {
    return { ...raw, schemaVersion: CURRENT_SCHEMA_VERSION } as unknown as Project;
  }

  return raw as unknown as Project;
}

/** 读取原始 schemaVersion（迁移前备份用）；无法读取时返回 null。 */
export function readSchemaVersion(text: string): number | null {
  try {
    const raw = JSON.parse(text) as unknown;
    if (
      typeof raw === "object" &&
      raw !== null &&
      "schemaVersion" in raw &&
      typeof (raw as { schemaVersion: unknown }).schemaVersion === "number"
    ) {
      return (raw as { schemaVersion: number }).schemaVersion;
    }
    return null;
  } catch {
    return null;
  }
}
