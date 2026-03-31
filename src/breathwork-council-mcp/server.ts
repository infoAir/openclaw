import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadBreathworkCouncilScaffold } from "./loader.js";
import type { BreathworkCouncilToolResult } from "./types.js";

const SESSION_TYPES = [
  "outdoor_walking",
  "outdoor_running",
  "outdoor_hybrid_locomotor",
  "indoor_studio",
  "indoor_still_seated",
  "hybrid_indoor_outdoor",
] as const;

const DECISIONS = [
  "phase_approved_repo_only",
  "gate_approved_repo_only",
  "render_batch_approved_repo_only",
  "approved_for_voice",
  "needs_changes",
  "blocked",
] as const;
const PACKET_DOMAINS = ["council", "rhythm", "airflow"] as const;
const PACKET_TYPES = ["review", "gate", "decision", "render_batch"] as const;
const FEEDBACK_ORIGINS = [
  "human_review",
  "smoke_fixture",
  "qa_fixture",
  "verifier_fixture",
] as const;
const PROMOTION_MODES = ["repo_only"] as const;
const TARGET_ARTIFACTS = ["phase_decision", "gate_decision", "render_batch_decision"] as const;

type ServerOptions = {
  councilRoot?: string;
  verbose?: boolean;
};

function logVerbose(message: string, enabled: boolean | undefined) {
  if (!enabled) {
    return;
  }
  process.stderr.write(`[council-mcp] ${message}\n`);
}

function summarizeScalar(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

function summarizeToolResult(name: string, result: BreathworkCouncilToolResult): string {
  switch (name) {
    case "get_gate_requirements": {
      const sessionType = summarizeScalar(result.session_type, "unknown");
      const required = Array.isArray(result.type_specific_required)
        ? result.type_specific_required.length
        : 0;
      const always = Array.isArray(result.always_required) ? result.always_required.length : 0;
      return `Gate requirements ready for ${sessionType} (${always} always-on, ${required} type-specific).`;
    }
    case "fetch_session_phase_map": {
      const phaseMap = result.phase_map as { phases?: unknown[] } | undefined;
      return `Phase map ready for ${summarizeScalar(result.session_slug, "unknown")} (${phaseMap?.phases?.length ?? 0} phases).`;
    }
    case "fetch_session_music_spec": {
      const musicSpec = result.music_spec as
        | { audio_plan?: { track_refs?: unknown[] } }
        | undefined;
      return `Music spec ready for ${summarizeScalar(result.session_slug, "unknown")} (${musicSpec?.audio_plan?.track_refs?.length ?? 0} track refs).`;
    }
    case "get_next_council_packet": {
      const status = summarizeScalar(result.status, "unknown");
      return `Next council packet resolved as ${summarizeScalar(result.packet_id, "none")} (${status}).`;
    }
    case "classify_render_phase_fit": {
      return `Render phase fit classified as ${summarizeScalar(result.fit_verdict, "unknown")}.`;
    }
    case "save_council_feedback": {
      return `Council feedback saved as ${summarizeScalar(result.feedback_id, "unknown")}.`;
    }
    case "promote_approved_phase_decision": {
      const state = summarizeScalar(result.promotion_state, "unknown");
      return `Approved phase decision ${state} for ${summarizeScalar(result.packet_id, "unknown")}.`;
    }
    case "prepare_linear_decision_draft": {
      return `Linear decision draft prepared for ${summarizeScalar(result.session_slug, "unknown")}.`;
    }
    default:
      return JSON.stringify(result, null, 2);
  }
}

function toToolResponse(name: string, result: BreathworkCouncilToolResult) {
  return {
    content: [
      {
        type: "text" as const,
        text: summarizeToolResult(name, result),
      },
    ],
    structuredContent: result,
  };
}

export async function serveBreathworkCouncilMcp(opts: ServerOptions = {}): Promise<void> {
  const { councilRoot, scaffoldPath, scaffold } = await loadBreathworkCouncilScaffold({
    councilRoot: opts.councilRoot,
  });

  logVerbose(`using council root ${councilRoot}`, opts.verbose);
  logVerbose(`loading scaffold ${scaffoldPath}`, opts.verbose);

  const server = new McpServer(
    {
      name: scaffold.metadata?.serverName ?? "breathwork-council",
      version: scaffold.metadata?.serverVersion ?? "0.1.0",
    },
    {
      instructions:
        scaffold.metadata?.instructions ??
        "Read-only Breathwork Council MCP bridge backed by repo canon.",
    },
  );

  server.registerTool(
    "get_gate_requirements",
    {
      title: "Get Gate Requirements",
      description:
        "Return required, conditional, and not-applicable gates for a Breathwork Council session type.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        session_type: z.enum(SESSION_TYPES).optional().describe("Canonical session type."),
        session_slug: z
          .string()
          .min(1)
          .optional()
          .describe("Optional session slug used to infer the session type."),
        include_always_required: z
          .boolean()
          .optional()
          .default(true)
          .describe("Include always-on cross-session gates."),
      },
    },
    async (input) => {
      if (!input.session_type && !input.session_slug) {
        throw new Error("get_gate_requirements requires session_type or session_slug");
      }
      const result = await scaffold.getGateRequirements(input);
      return toToolResponse("get_gate_requirements", result);
    },
  );

  server.registerTool(
    "fetch_session_phase_map",
    {
      title: "Fetch Session Phase Map",
      description:
        "Fetch the phase map and checkpoint windows for a canonical session slug or a read-only session query.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        session_slug: z.string().min(1).optional().describe("Canonical session slug."),
        session_type: z
          .enum(SESSION_TYPES)
          .optional()
          .describe("Optional canonical session type filter."),
        format: z.string().min(1).optional().describe("Optional session format filter."),
        title_query: z
          .string()
          .min(1)
          .optional()
          .describe("Optional title or alias query for stable retrieval."),
        status: z.string().min(1).optional().describe("Optional canon status filter."),
        intensity_band: z.string().min(1).optional().describe("Optional intensity band filter."),
      },
    },
    async (input) => {
      const result = await scaffold.fetchSessionPhaseMap(input);
      return toToolResponse("fetch_session_phase_map", result);
    },
  );

  server.registerTool(
    "fetch_session_music_spec",
    {
      title: "Fetch Session Music Spec",
      description:
        "Fetch the current music and transition plan for a canonical session slug or a read-only session query.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        session_slug: z.string().min(1).optional().describe("Canonical session slug."),
        session_type: z
          .enum(SESSION_TYPES)
          .optional()
          .describe("Optional canonical session type filter."),
        format: z.string().min(1).optional().describe("Optional session format filter."),
        title_query: z
          .string()
          .min(1)
          .optional()
          .describe("Optional title or alias query for stable retrieval."),
        status: z.string().min(1).optional().describe("Optional canon status filter."),
        intensity_band: z.string().min(1).optional().describe("Optional intensity band filter."),
      },
    },
    async (input) => {
      const result = await scaffold.fetchSessionMusicSpec(input);
      return toToolResponse("fetch_session_music_spec", result);
    },
  );

  server.registerTool(
    "get_next_council_packet",
    {
      title: "Get Next Council Packet",
      description:
        "Return the next canonical read-only council packet for agent work from the repo-backed queue layer.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        domain: z.enum(PACKET_DOMAINS).describe("Canonical packet domain."),
        packet_type: z.enum(PACKET_TYPES).optional().describe("Optional packet type filter."),
        session_slug: z
          .string()
          .min(1)
          .optional()
          .describe("Optional canonical session slug filter."),
        status: z.string().min(1).optional().describe("Optional packet status filter."),
      },
    },
    async (input) => {
      const result = await scaffold.getNextCouncilPacket(input);
      return toToolResponse("get_next_council_packet", result);
    },
  );

  server.registerTool(
    "classify_render_phase_fit",
    {
      title: "Classify Render Phase Fit",
      description:
        "Classify whether a render/spec/phase candidate fits the operational render-fit taxonomy for a packet or session, while returning internal profile labels separately.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        packet_id: z.string().min(1).optional().describe("Optional canonical packet id."),
        session_slug: z.string().min(1).optional().describe("Optional canonical session slug."),
        fit_phase_bucket: z
          .string()
          .min(1)
          .optional()
          .describe("Optional render-fit phase bucket override."),
        fit_experience_bucket: z
          .string()
          .min(1)
          .optional()
          .describe("Optional render-fit experience bucket override."),
        phase_function: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Deprecated compatibility alias for fit_phase_bucket. Legacy profile labels are accepted as compatibility aliases.",
          ),
        experience_mode: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Deprecated compatibility alias for fit_experience_bucket. Legacy profile labels are accepted as compatibility aliases.",
          ),
        title_query: z
          .string()
          .min(1)
          .optional()
          .describe("Optional candidate title cue or canonical lookup query."),
        notes: z
          .string()
          .min(1)
          .optional()
          .describe("Optional candidate notes used for deterministic signal matching."),
      },
    },
    async (input) => {
      const result = await scaffold.classifyRenderPhaseFit(input);
      return toToolResponse("classify_render_phase_fit", result);
    },
  );

  server.registerTool(
    "save_council_feedback",
    {
      title: "Save Council Feedback",
      description:
        "Persist Council feedback back into the Council repo only. This does not write to Linear and does not promote canon automatically.",
      annotations: { readOnlyHint: false, openWorldHint: false },
      inputSchema: {
        packet_id: z.string().min(1).describe("Canonical packet id."),
        reviewer: z.string().min(1).describe("Reviewer handle or role."),
        decision: z.string().min(1).describe("Feedback decision token."),
        good_signals: z
          .union([z.array(z.string().min(1)), z.string().min(1)])
          .describe("Positive signals captured during review."),
        bad_signals: z
          .union([z.array(z.string().min(1)), z.string().min(1)])
          .describe("Negative signals captured during review."),
        never_again: z
          .union([z.array(z.string().min(1)), z.string().min(1)])
          .describe("Patterns that must not recur."),
        feedback_origin: z
          .enum(FEEDBACK_ORIGINS)
          .optional()
          .describe("Optional explicit feedback origin. Fixtures stay non-promotable by default."),
        fit_phase_bucket: z
          .string()
          .min(1)
          .optional()
          .describe("Optional render-fit phase bucket reference."),
        fit_experience_bucket: z
          .string()
          .min(1)
          .optional()
          .describe("Optional render-fit experience bucket reference."),
        notes: z.string().min(1).optional().describe("Optional extra reviewer notes."),
      },
    },
    async (input) => {
      const result = await scaffold.saveCouncilFeedback(input);
      return toToolResponse("save_council_feedback", result);
    },
  );

  server.registerTool(
    "promote_approved_phase_decision",
    {
      title: "Promote Approved Phase Decision",
      description:
        "Promote eligible non-fixture feedback into a repo-only promotion artifact. This does not write to Linear.",
      annotations: { readOnlyHint: false, openWorldHint: false },
      inputSchema: {
        feedback_id: z.string().min(1).optional().describe("Optional canonical feedback id."),
        packet_id: z.string().min(1).optional().describe("Optional canonical packet id."),
        approved_by: z.string().min(1).describe("Approver handle or role."),
        approved_at: z.string().min(1).describe("Approval timestamp."),
        target_artifact: z
          .enum(TARGET_ARTIFACTS)
          .optional()
          .describe("Optional target artifact label for the repo promotion record."),
        rationale: z
          .string()
          .min(1)
          .optional()
          .describe("Optional rationale recorded alongside the promotion."),
        promotion_mode: z
          .enum(PROMOTION_MODES)
          .describe("Promotion mode. Only repo_only is currently supported."),
      },
    },
    async (input) => {
      const result = await scaffold.promoteApprovedPhaseDecision(input);
      return toToolResponse("promote_approved_phase_decision", result);
    },
  );

  server.registerTool(
    "prepare_linear_decision_draft",
    {
      title: "Prepare Linear Decision Draft",
      description:
        "Prepare a repo-backed Linear issue draft for a Breathwork Council decision without writing to Linear.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        session_slug: z.string().min(1).optional().describe("Canonical session slug."),
        packet_id: z
          .string()
          .min(1)
          .optional()
          .describe(
            "Optional canonical packet id used to resolve session_slug and latest human feedback evidence.",
          ),
        promotion_id: z
          .string()
          .min(1)
          .optional()
          .describe("Optional promotion artifact id used to resolve session_slug and decision."),
        decision: z.enum(DECISIONS).optional().describe("Decision outcome to frame in the draft."),
        summary: z.string().min(1).optional().describe("Optional short summary override."),
        owner: z
          .string()
          .min(1)
          .optional()
          .describe("Optional owner override; defaults to the canon owner role."),
        issue_title_override: z
          .string()
          .min(1)
          .optional()
          .describe("Optional explicit issue title."),
        include_next_steps: z
          .boolean()
          .optional()
          .default(true)
          .describe("Include suggested next steps in the generated body."),
      },
    },
    async (input) => {
      if (!input.promotion_id && !input.session_slug && !input.packet_id) {
        throw new Error(
          "prepare_linear_decision_draft requires session_slug, packet_id or promotion_id",
        );
      }
      if (!input.promotion_id && !input.packet_id && !input.decision) {
        throw new Error(
          "prepare_linear_decision_draft requires decision when packet_id and promotion_id are omitted",
        );
      }
      const result = await scaffold.prepareLinearDecisionDraft(input);
      return toToolResponse("prepare_linear_decision_draft", result);
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  logVerbose("stdio transport ready", opts.verbose);
}
