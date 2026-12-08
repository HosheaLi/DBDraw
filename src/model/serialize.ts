import { parseProject } from "./validation";
import type { Project } from "./types";

export function serializeProject(project: Project): string {
  return `${JSON.stringify(project, null, 2)}\n`;
}

export function deserializeProject(text: string): Project {
  return parseProject(text);
}
