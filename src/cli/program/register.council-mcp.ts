import type { Command } from "commander";
import { serveBreathworkCouncilMcp } from "../../breathwork-council-mcp/server.js";
import { defaultRuntime } from "../../runtime.js";

export function registerCouncilMcpCommand(program: Command) {
  program
    .command("council-mcp")
    .description("Serve the read-only Breathwork Council MCP bridge over stdio")
    .option("--council-root <dir>", "Path to the codex-breathwork-council repo root")
    .option("-v, --verbose", "Verbose logs to stderr", false)
    .action(async (opts) => {
      try {
        await serveBreathworkCouncilMcp({
          councilRoot: opts.councilRoot as string | undefined,
          verbose: Boolean(opts.verbose),
        });
      } catch (error) {
        defaultRuntime.error(
          error instanceof Error ? (error.stack ?? error.message) : String(error),
        );
        defaultRuntime.exit(1);
      }
    });
}
