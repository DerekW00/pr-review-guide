import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseCases, plainLine, type PublicCase } from "@prg/core";
import { z } from "zod";
import { isMissingFile, UserError } from "./errors.js";

export const CASES_FILE = fileURLToPath(new URL("../../../cases/cases.json", import.meta.url));

const WithId = z.object({ cases: z.array(z.unknown()) });
const Id = z.object({ id: z.string() });

function invalid(detail: string): UserError {
  return new UserError(`cases file is not valid: ${plainLine(detail)}`);
}

function where(json: unknown, path: readonly PropertyKey[]): string {
  const [top, index, ...field] = path;
  if (top !== "cases" || typeof index !== "number") return path.map(String).join(".") || "file";
  const id = Id.safeParse(WithId.safeParse(json).data?.cases[index]).data?.id;
  return [`case ${id ?? index + 1}`, field.map(String).join(".")].filter(Boolean).join(": ");
}

export async function readCases(path: string): Promise<PublicCase[]> {
  let source: string;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return [];
    throw new UserError(`cannot read the cases file ${plainLine(path)}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    throw invalid("not JSON");
  }
  try {
    return parseCases(json);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    const issue = error.issues[0];
    throw invalid(`${where(json, issue?.path ?? [])}: ${issue?.message}`);
  }
}
