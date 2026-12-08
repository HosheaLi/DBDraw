import type { DefaultKind, Field, IndexType } from "../model/types";

/**
 * MySQL 9 类型能力矩阵（PLAN §5.1）。
 * UI、DDL、Java 共用这一份数据，禁止在别处硬编码类型能力。
 */

export type LengthKind = "none" | "length" | "precision" | "fsp" | "bit";

export interface LengthRule {
  kind: LengthKind;
  required: boolean;
  min: number;
  max: number;
  scaleMin?: number;
  scaleMax?: number;
}

export interface EnumValueRule {
  min: number;
  max: number;
  maxItemLength: number;
}

export interface TypeCapability {
  type: string;
  length: LengthRule;
  unsigned: boolean;
  defaultKinds: readonly DefaultKind[];
  autoInc: boolean;
  indexes: readonly IndexType[];
  enumValues?: EnumValueRule;
  java: string;
  /** unsigned 时的 Java 类型；缺省与 java 相同 */
  javaUnsigned?: string;
}

const NO_LENGTH: LengthRule = { kind: "none", required: false, min: 0, max: 0 };

function length(min: number, max: number): LengthRule {
  return { kind: "length", required: true, min, max };
}

function precision(): LengthRule {
  return {
    kind: "precision",
    required: true,
    min: 1,
    max: 65,
    scaleMin: 0,
    scaleMax: 30,
  };
}

function fractional(): LengthRule {
  return { kind: "fsp", required: false, min: 0, max: 6 };
}

function bits(): LengthRule {
  return { kind: "bit", required: false, min: 1, max: 64 };
}

const INTEGER_DEFAULTS = ["string", "number", "expression"] as const;

function integerCapability(
  type: string,
  java: string,
  javaUnsigned?: string,
): TypeCapability {
  return {
    type,
    length: NO_LENGTH,
    unsigned: true,
    defaultKinds: INTEGER_DEFAULTS,
    autoInc: true,
    indexes: ["BTREE"],
    java,
    javaUnsigned,
  };
}

const TEXT_DEFAULTS = ["string", "number", "expression"] as const;

export const TYPE_CAPABILITIES: Readonly<Record<string, TypeCapability>> = {
  BOOLEAN: {
    type: "BOOLEAN",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["number", "expression"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "Boolean",
  },
  TINYINT: integerCapability("TINYINT", "Integer"),
  SMALLINT: integerCapability("SMALLINT", "Integer"),
  MEDIUMINT: integerCapability("MEDIUMINT", "Integer"),
  INT: integerCapability("INT", "Integer", "Long"),
  BIGINT: integerCapability("BIGINT", "Long", "BigInteger"),
  DECIMAL: {
    type: "DECIMAL",
    length: precision(),
    unsigned: false,
    defaultKinds: ["string", "number", "expression"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "BigDecimal",
  },
  FLOAT: {
    type: "FLOAT",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["string", "number", "expression"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "Float",
  },
  DOUBLE: {
    type: "DOUBLE",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["string", "number", "expression"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "Double",
  },
  BIT: {
    type: "BIT",
    length: bits(),
    unsigned: false,
    defaultKinds: ["expression"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "byte[]（n=1 时为 Boolean）",
  },
  CHAR: {
    type: "CHAR",
    length: length(1, 255),
    unsigned: false,
    defaultKinds: ["string", "number"],
    autoInc: false,
    indexes: ["BTREE", "FULLTEXT"],
    java: "String",
  },
  VARCHAR: {
    type: "VARCHAR",
    length: length(1, 16383),
    unsigned: false,
    defaultKinds: ["string", "number"],
    autoInc: false,
    indexes: ["BTREE", "FULLTEXT"],
    java: "String",
  },
  BINARY: {
    type: "BINARY",
    length: length(1, 255),
    unsigned: false,
    defaultKinds: TEXT_DEFAULTS,
    autoInc: false,
    indexes: ["BTREE"],
    java: "byte[]",
  },
  VARBINARY: {
    type: "VARBINARY",
    length: length(1, 65535),
    unsigned: false,
    defaultKinds: TEXT_DEFAULTS,
    autoInc: false,
    indexes: ["BTREE"],
    java: "byte[]",
  },
  TINYTEXT: textCapability("TINYTEXT"),
  TEXT: textCapability("TEXT"),
  MEDIUMTEXT: textCapability("MEDIUMTEXT"),
  LONGTEXT: textCapability("LONGTEXT"),
  TINYBLOB: blobCapability("TINYBLOB"),
  BLOB: blobCapability("BLOB"),
  MEDIUMBLOB: blobCapability("MEDIUMBLOB"),
  LONGBLOB: blobCapability("LONGBLOB"),
  DATE: {
    type: "DATE",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: TEXT_DEFAULTS,
    autoInc: false,
    indexes: ["BTREE"],
    java: "LocalDate",
  },
  DATETIME: timeCapability("DATETIME", "LocalDateTime"),
  TIMESTAMP: timeCapability("TIMESTAMP", "LocalDateTime"),
  TIME: timeCapability("TIME", "LocalTime"),
  YEAR: {
    type: "YEAR",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["string", "number"],
    autoInc: false,
    indexes: ["BTREE"],
    java: "Year",
  },
  ENUM: {
    type: "ENUM",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["string"],
    autoInc: false,
    indexes: ["BTREE"],
    enumValues: { min: 1, max: 65535, maxItemLength: 255 },
    java: "String",
  },
  SET: {
    type: "SET",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: ["string"],
    autoInc: false,
    indexes: ["BTREE"],
    enumValues: { min: 1, max: 64, maxItemLength: 255 },
    java: "String",
  },
  JSON: {
    type: "JSON",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: [],
    autoInc: false,
    indexes: [],
    java: "String",
  },
  GEOMETRY: {
    type: "GEOMETRY",
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: [],
    autoInc: false,
    indexes: ["SPATIAL"],
    java: "byte[]",
  },
};

function textCapability(type: string): TypeCapability {
  return {
    type,
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: [],
    autoInc: false,
    indexes: ["BTREE", "FULLTEXT"],
    java: "String",
  };
}

function blobCapability(type: string): TypeCapability {
  return {
    type,
    length: NO_LENGTH,
    unsigned: false,
    defaultKinds: [],
    autoInc: false,
    indexes: ["BTREE"],
    java: "byte[]",
  };
}

function timeCapability(type: string, java: string): TypeCapability {
  return {
    type,
    length: fractional(),
    unsigned: false,
    defaultKinds: TEXT_DEFAULTS,
    autoInc: false,
    indexes: ["BTREE"],
    java,
  };
}

export const TYPE_NAMES: readonly string[] = Object.keys(TYPE_CAPABILITIES);

export function getTypeCapability(type: string): TypeCapability | null {
  return TYPE_CAPABILITIES[type] ?? null;
}

export function isKnownType(type: string): boolean {
  return type in TYPE_CAPABILITIES;
}

export function supportsUnsigned(type: string): boolean {
  return getTypeCapability(type)?.unsigned ?? false;
}

export function supportsAutoInc(type: string): boolean {
  return getTypeCapability(type)?.autoInc ?? false;
}

export function supportsIndexType(type: string, indexType: IndexType): boolean {
  return getTypeCapability(type)?.indexes.includes(indexType) ?? false;
}

/** TEXT/BLOB 普通索引需要前缀长度；其余类型不允许前缀。 */
export function requiresIndexPrefix(type: string): boolean {
  return type.endsWith("TEXT") || type.endsWith("BLOB");
}

/** 应用类型切换：清掉新类型不允许的长度、unsigned、默认值、自增与枚举值。 */
export function normalizeFieldForType(field: Field, nextType: string): Field {
  const capability = getTypeCapability(nextType);
  if (!capability) {
    return { ...field, type: nextType };
  }

  const next: Field = { ...field, type: nextType };

  if (capability.length.kind === "none") {
    delete next.len;
    delete next.scale;
  } else if (capability.length.kind !== "precision") {
    delete next.scale;
  } else {
    if (next.len === undefined) {
      delete next.scale;
    } else if (next.scale === undefined) {
      next.scale = capability.length.scaleMin ?? 0;
    }
  }

  if (!capability.unsigned) {
    delete next.unsigned;
  }

  if (!capability.autoInc) {
    next.autoInc = false;
  }

  if (!capability.defaultKinds.includes(next.defaultKind)) {
    next.defaultKind = capability.defaultKinds[0] ?? "string";
  }
  if (capability.defaultKinds.length === 0) {
    delete next.default;
  }

  if (capability.enumValues) {
    next.enumValues = next.enumValues ?? [];
  } else {
    delete next.enumValues;
  }

  return next;
}
