import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BreathworkCouncilScaffold } from "./types.js";

const SCAFFOLD_ENTRY = path.join("tooling", "openclaw_mcp", "scaffold.mjs");

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const value of values) {
    if (!value) {
      continue;
    }
    const resolved = path.resolve(value);
    if (seen.has(resolved)) {
      continue;
    }
    seen.add(resolved);
    next.push(resolved);
  }
  return next;
}

function candidateRoots(explicitRoot?: string): string[] {
  const cwd = process.cwd();
  const home = os.homedir();
  return dedupe([
    explicitRoot ?? "",
    process.env.OPENCLAW_COUNCIL_ROOT ?? "",
    process.env.BREATHWORK_COUNCIL_ROOT ?? "",
    path.join(cwd, "codex-breathwork-council"),
    path.join(cwd, "..", "codex-breathwork-council"),
    path.join(cwd, "workspaces", "codex-breathwork-council"),
    path.join(cwd, "..", "workspaces", "codex-breathwork-council"),
    path.join(home, "workspaces", "codex-breathwork-council"),
  ]);
}

async function resolveCouncilRoot(explicitRoot?: string): Promise<{
  councilRoot: string;
  scaffoldPath: string;
}> {
  const attempts = candidateRoots(explicitRoot);
  for (const root of attempts) {
    const scaffoldPath = path.join(root, SCAFFOLD_ENTRY);
    if (await pathExists(scaffoldPath)) {
      return {
        councilRoot: root,
        scaffoldPath,
      };
    }
  }

  const attemptedPaths = attempts.map((root) => path.join(root, SCAFFOLD_ENTRY));
  throw new Error(
    `Unable to locate Breathwork Council scaffold. Looked for:\n- ${attemptedPaths.join("\n- ")}`,
  );
}

function assertScaffold(value: unknown): asserts value is BreathworkCouncilScaffold {
  if (!value || typeof value !== "object") {
    throw new Error("Breathwork Council scaffold did not return an object.");
  }
  const current = value as Partial<BreathworkCouncilScaffold>;
  if (
    typeof current.getGateRequirements !== "function" ||
    typeof current.fetchSessionPhaseMap !== "function" ||
    typeof current.fetchSessionMusicSpec !== "function" ||
    typeof current.prepareLinearDecisionDraft !== "function"
  ) {
    throw new Error("Breathwork Council scaffold is missing one or more required tool handlers.");
  }
}

export async function loadBreathworkCouncilScaffold(
  params: {
    councilRoot?: string;
  } = {},
): Promise<{
  councilRoot: string;
  scaffoldPath: string;
  scaffold: BreathworkCouncilScaffold;
}> {
  const resolved = await resolveCouncilRoot(params.councilRoot);
  const moduleUrl = pathToFileURL(resolved.scaffoldPath).href;
  const mod = (await import(moduleUrl)) as {
    createBreathworkCouncilScaffold?: (params?: { rootDir?: string }) => Promise<unknown>;
  };

  if (typeof mod.createBreathworkCouncilScaffold !== "function") {
    throw new Error(
      `Expected createBreathworkCouncilScaffold export from ${resolved.scaffoldPath}, but it was not found.`,
    );
  }

  const scaffold = await mod.createBreathworkCouncilScaffold({
    rootDir: resolved.councilRoot,
  });
  assertScaffold(scaffold);

  return {
    councilRoot: resolved.councilRoot,
    scaffoldPath: resolved.scaffoldPath,
    scaffold,
  };
}
