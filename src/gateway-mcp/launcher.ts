import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const GATEWAY_SERVER_ENTRY = path.join("tooling", "openclaw_mcp", "server.py");

type GatewayOptions = {
  councilRoot?: string;
  verbose?: boolean;
};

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

async function resolveGatewayServer(explicitRoot?: string): Promise<{
  councilRoot: string;
  serverPath: string;
}> {
  const attempts = candidateRoots(explicitRoot);
  for (const root of attempts) {
    const serverPath = path.join(root, GATEWAY_SERVER_ENTRY);
    if (await pathExists(serverPath)) {
      return {
        councilRoot: root,
        serverPath,
      };
    }
  }

  const attemptedPaths = attempts.map((root) => path.join(root, GATEWAY_SERVER_ENTRY));
  throw new Error(
    `Unable to locate OpenClaw gateway MCP package in codex-breathwork-council. Looked for:\n- ${attemptedPaths.join("\n- ")}`,
  );
}

function logVerbose(message: string, enabled: boolean | undefined) {
  if (!enabled) {
    return;
  }
  process.stderr.write(`[gateway-mcp] ${message}\n`);
}

export async function serveGatewayMcp(opts: GatewayOptions = {}): Promise<void> {
  const resolved = await resolveGatewayServer(opts.councilRoot);
  logVerbose(`using council root ${resolved.councilRoot}`, opts.verbose);
  logVerbose(`launching gateway server ${resolved.serverPath}`, opts.verbose);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "python3",
      [
        resolved.serverPath,
        "--root-dir",
        resolved.councilRoot,
        ...(opts.verbose ? ["--verbose"] : []),
      ],
      {
        cwd: resolved.councilRoot,
        stdio: "inherit",
      },
    );

    child.on("error", (error) => {
      reject(error);
    });

    child.on("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`gateway-mcp child exited via signal ${signal}`));
        return;
      }
      if ((code ?? 0) !== 0) {
        reject(new Error(`gateway-mcp child exited with code ${code}`));
        return;
      }
      resolve();
    });
  });
}
