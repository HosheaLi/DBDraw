export interface SchemaValidationError {
  instancePath: string;
  schemaPath?: string;
  keyword?: string;
  params?: Record<string, unknown>;
  message?: string;
}

export interface SchemaValidator {
  (data: unknown): boolean;
  errors?: SchemaValidationError[] | null;
}

export declare const validate: SchemaValidator;
export default validate;
