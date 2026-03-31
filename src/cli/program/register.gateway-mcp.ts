import type { Command } from "commander";
import { serveGatewayMcp } from "../../gateway-mcp/launcher.js";
import { defaultRuntime } from "../../runtime.js";

export function registerGatewayMcpCommand(program: Command) {
  program
    .command("gateway-mcp")
    .description("Serve the repo-hosted OpenClaw gateway MCP contract over stdio")
    .option("--council-root <dir>", "Path to the codex-breathwork-council repo root")
    .option("-v, --verbose", "Verbose logs to stderr", false)
    .action(async (opts) => {
      try {
        await serveGatewayMcp({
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
