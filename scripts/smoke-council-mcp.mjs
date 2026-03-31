#!/usr/bin/env node

import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const defaultCouncilRoot = path.resolve(repoRoot, "..", "workspaces", "codex-breathwork-council");

function readFlag(name) {
  return process.argv.includes(name);
}

function readOption(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) {
    return fallback;
  }
  return process.argv[index + 1] ?? fallback;
}

function buildServerArgs({ useDist, councilRoot }) {
  if (useDist) {
    return [path.join(repoRoot, "dist/entry.js"), "council-mcp", "--council-root", councilRoot];
  }
  return [
    "--import",
    "tsx",
    path.join(repoRoot, "src/entry.ts"),
    "council-mcp",
    "--council-root",
    councilRoot,
  ];
}

async function main() {
  const useDist = readFlag("--dist");
  const councilRoot = path.resolve(readOption("--council-root", defaultCouncilRoot));
  const args = buildServerArgs({ useDist, councilRoot });

  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
    cwd: repoRoot,
    stderr: "pipe",
  });

  let stderr = "";
  if (transport.stderr) {
    transport.stderr.setEncoding?.("utf8");
    transport.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
  }

  const client = new Client({
    name: "openclaw-council-mcp-smoke",
    version: "0.1.0",
  });

  try {
    await client.connect(transport);
    const toolsResult = await client.listTools();
    const toolNames = toolsResult.tools.map((tool) => tool.name).toSorted();
    const expectedTools = [
      "classify_render_phase_fit",
      "fetch_session_music_spec",
      "fetch_session_phase_map",
      "get_gate_requirements",
      "get_next_council_packet",
      "promote_approved_phase_decision",
      "save_council_feedback",
      "prepare_linear_decision_draft",
    ];

    for (const name of expectedTools) {
      if (!toolNames.includes(name)) {
        throw new Error(`Missing expected tool: ${name}`);
      }
    }

    const gateRequirements = await client.callTool({
      name: "get_gate_requirements",
      arguments: {
        session_type: "outdoor_walking",
      },
    });

    const phaseMap = await client.callTool({
      name: "fetch_session_phase_map",
      arguments: {
        session_slug: "air-outdoor-chapultepec-primera-seccion-60",
      },
    });

    const musicSpec = await client.callTool({
      name: "fetch_session_music_spec",
      arguments: {
        session_slug: "air-outdoor-chapultepec-primera-seccion-60",
      },
    });

    const linearDraft = await client.callTool({
      name: "prepare_linear_decision_draft",
      arguments: {
        session_slug: "air-outdoor-chapultepec-primera-seccion-60",
        decision: "approved_for_voice",
      },
    });

    const promotionDraft = await client.callTool({
      name: "prepare_linear_decision_draft",
      arguments: {
        promotion_id: "promotion_council_review_introductoria_60m_v1_04f9642f4f2a",
      },
    });
    const promotionDraftContent = promotionDraft.structuredContent ?? {};
    if (promotionDraftContent.resolved_via !== "promotion_id") {
      throw new Error(
        "prepare_linear_decision_draft must resolve promotion drafts via promotion_id",
      );
    }
    if (
      !Array.isArray(promotionDraftContent.evidence_feedback_ids) ||
      promotionDraftContent.evidence_feedback_ids.length < 1
    ) {
      throw new Error("promotion-backed drafts must expose evidence_feedback_ids");
    }
    if (
      !String(promotionDraftContent.evidence_packet_path || "").includes(
        "tooling/openclaw_mcp/canon/v1/packets/",
      )
    ) {
      throw new Error("promotion-backed drafts must expose the canonical packet record path");
    }
    if (
      !String(promotionDraftContent.evidence_promotion_path || "").includes(
        "tooling/openclaw_mcp/canon/v1/promotions/records/",
      )
    ) {
      throw new Error("promotion-backed drafts must expose the promotion artifact path");
    }
    if (
      promotionDraftContent.evidence_promotion_id !==
      "promotion_council_review_introductoria_60m_v1_04f9642f4f2a"
    ) {
      throw new Error(
        "promotion-backed drafts must echo the promotion artifact id in durable evidence",
      );
    }

    const nextPacket = await client.callTool({
      name: "get_next_council_packet",
      arguments: {
        domain: "council",
      },
    });

    const renderPhaseFit = await client.callTool({
      name: "classify_render_phase_fit",
      arguments: {
        packet_id: "council_review_introductoria_60m_v1",
      },
    });
    const renderPhaseFitContent = renderPhaseFit.structuredContent ?? {};
    if (renderPhaseFitContent.fit_phase_bucket !== "threshold") {
      throw new Error(
        "classify_render_phase_fit must expose fit_phase_bucket=threshold for the intro packet smoke",
      );
    }
    if (renderPhaseFitContent.fit_experience_bucket !== "somatic") {
      throw new Error(
        "classify_render_phase_fit must expose fit_experience_bucket=somatic for the intro packet smoke",
      );
    }
    if (renderPhaseFitContent.profile_phase_label !== "threshold_transition") {
      throw new Error(
        "classify_render_phase_fit must expose the internal intro profile_phase_label",
      );
    }
    if (renderPhaseFitContent.profile_experience_label !== "supported_intro_wow") {
      throw new Error(
        "classify_render_phase_fit must expose the internal intro profile_experience_label",
      );
    }
    if (
      "phase_function" in renderPhaseFitContent ||
      "experience_mode" in renderPhaseFitContent ||
      "canonical_phase_function" in renderPhaseFitContent ||
      "canonical_experience_mode" in renderPhaseFitContent
    ) {
      throw new Error(
        "classify_render_phase_fit must not leak deprecated public phase/experience taxonomy fields",
      );
    }

    const savedFeedback = await client.callTool({
      name: "save_council_feedback",
      arguments: {
        packet_id: "council_review_introductoria_60m_v1",
        reviewer: "smoke_test",
        decision: "fit",
        good_signals: ["intro threshold stayed grounded", "agency stayed explicit"],
        bad_signals: ["none_blocking_in_smoke"],
        never_again: ["shock language"],
        feedback_origin: "smoke_fixture",
        fit_phase_bucket: "threshold",
        fit_experience_bucket: "somatic",
        notes: "Smoke fixture: repo-only feedback write-back.",
      },
    });
    const savedFeedbackContent = savedFeedback.structuredContent ?? {};
    if (savedFeedbackContent.status !== "feedback_saved") {
      throw new Error("save_council_feedback must return status=feedback_saved");
    }
    if (savedFeedbackContent.next_recommended_tool !== "prepare_linear_decision_draft") {
      throw new Error(
        "save_council_feedback should recommend prepare_linear_decision_draft after fit feedback",
      );
    }
    if (
      !String(savedFeedbackContent.saved_path || "").includes(
        "tooling/openclaw_mcp/canon/v1/feedback/records/",
      )
    ) {
      throw new Error("save_council_feedback must save into canon/v1/feedback/records");
    }

    const promotionAttempt = await client.callTool({
      name: "promote_approved_phase_decision",
      arguments: {
        feedback_id: savedFeedbackContent.feedback_id,
        approved_by: "smoke_test",
        approved_at: "2026-03-30T20:00:00.000Z",
        promotion_mode: "repo_only",
        rationale: "Smoke must confirm fixture feedback stays out of promotion by default.",
      },
    });
    const promotionAttemptContent = promotionAttempt.structuredContent ?? {};
    if (promotionAttemptContent.promotion_state !== "promotion_blocked") {
      throw new Error("promote_approved_phase_decision must block fixture feedback in smoke");
    }
    if (promotionAttemptContent.error_code !== "fixture_feedback_excluded") {
      throw new Error(
        "promote_approved_phase_decision must report fixture_feedback_excluded for smoke fixtures",
      );
    }
    if (promotionAttemptContent.promotion_block_reason !== "fixture_feedback_excluded") {
      throw new Error(
        "promotion_block_reason must mirror fixture_feedback_excluded for fixture smoke feedback",
      );
    }
    if (promotionAttemptContent.blocking_feedback_count !== 1) {
      throw new Error("fixture promotion blocks must expose blocking_feedback_count=1");
    }

    const heroPacket = await client.callTool({
      name: "get_next_council_packet",
      arguments: {
        domain: "council",
        session_slug: "hero_session_60m_air_v1",
      },
    });
    const heroPacketContent = heroPacket.structuredContent ?? {};
    if (heroPacketContent.status !== "candidate") {
      throw new Error("Hero packet smoke must resolve a candidate packet");
    }

    const heroRenderPhaseFit = await client.callTool({
      name: "classify_render_phase_fit",
      arguments: {
        packet_id: "council_review_hero_session_60m_air_v1",
      },
    });
    const heroRenderPhaseFitContent = heroRenderPhaseFit.structuredContent ?? {};
    if (heroRenderPhaseFitContent.fit_verdict !== "revise") {
      throw new Error("Hero candidate smoke must classify as revise");
    }

    const heroManualDraft = await client.callTool({
      name: "prepare_linear_decision_draft",
      arguments: {
        packet_id: "council_review_hero_session_60m_air_v1",
      },
    });
    const heroManualDraftContent = heroManualDraft.structuredContent ?? {};
    if (heroManualDraftContent.decision !== "needs_changes") {
      throw new Error(
        "Manual draft via packet_id must derive decision=needs_changes for the hero candidate",
      );
    }
    if (heroManualDraftContent.resolved_via !== "packet_id") {
      throw new Error("Manual draft via packet_id must report resolved_via=packet_id");
    }
    if (
      !Array.isArray(heroManualDraftContent.evidence_feedback_ids) ||
      heroManualDraftContent.evidence_feedback_ids.length < 1
    ) {
      throw new Error(
        "Manual draft via packet_id must expose evidence_feedback_ids from durable human feedback",
      );
    }
    if (
      !String(heroManualDraftContent.evidence_packet_path || "").includes(
        "tooling/openclaw_mcp/canon/v1/packets/",
      )
    ) {
      throw new Error("Manual draft via packet_id must expose the canonical packet record path");
    }

    const heroBlockedByPacket = await client.callTool({
      name: "promote_approved_phase_decision",
      arguments: {
        packet_id: "council_review_hero_session_60m_air_v1",
        approved_by: "smoke_test",
        approved_at: "2026-03-30T22:30:00.000Z",
        promotion_mode: "repo_only",
        rationale:
          "Smoke must confirm candidate hero packets stay blocked when latest human feedback is revise.",
      },
    });
    const heroBlockedByPacketContent = heroBlockedByPacket.structuredContent ?? {};
    if (heroBlockedByPacketContent.promotion_state !== "promotion_blocked") {
      throw new Error(
        "Hero packet smoke must block promotion when the latest human feedback is revise",
      );
    }
    if (heroBlockedByPacketContent.error_code !== "blocking_non_fit_feedback") {
      throw new Error(
        "Hero packet promotion blocks must normalize error_code=blocking_non_fit_feedback",
      );
    }
    if (heroBlockedByPacketContent.promotion_block_reason !== "blocking_non_fit_feedback") {
      throw new Error(
        "Hero packet promotion blocks must expose promotion_block_reason=blocking_non_fit_feedback",
      );
    }
    if (heroBlockedByPacketContent.blocking_feedback_count < 1) {
      throw new Error("Hero packet promotion blocks must expose blocking feedback count");
    }

    const heroEvidenceFeedbackId = heroManualDraftContent.evidence_feedback_ids[0];
    if (!heroBlockedByPacketContent.blocking_feedback_ids?.includes(heroEvidenceFeedbackId)) {
      throw new Error("Hero packet promotion blocks must expose the blocking human feedback id");
    }

    const heroBlockedByFeedback = await client.callTool({
      name: "promote_approved_phase_decision",
      arguments: {
        feedback_id: heroEvidenceFeedbackId,
        approved_by: "smoke_test",
        approved_at: "2026-03-30T22:30:00.000Z",
        promotion_mode: "repo_only",
        rationale:
          "Smoke must normalize promotion blocks when a feedback_id points to a non-fit human review.",
      },
    });
    const heroBlockedByFeedbackContent = heroBlockedByFeedback.structuredContent ?? {};
    if (heroBlockedByFeedbackContent.error_code !== "blocking_non_fit_feedback") {
      throw new Error(
        "Hero feedback promotion blocks must normalize error_code=blocking_non_fit_feedback",
      );
    }
    if (heroBlockedByFeedbackContent.promotion_block_reason !== "blocking_non_fit_feedback") {
      throw new Error(
        "Hero feedback promotion blocks must expose promotion_block_reason=blocking_non_fit_feedback",
      );
    }
    if (!heroBlockedByFeedbackContent.blocking_feedback_ids?.includes(heroEvidenceFeedbackId)) {
      throw new Error("Hero feedback promotion blocks must echo the blocking feedback id");
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          transport: useDist ? "dist" : "source",
          council_root: councilRoot,
          tools: toolNames,
          smoke: {
            gate_requirements: gateRequirements.structuredContent,
            phase_map: phaseMap.structuredContent,
            music_spec: musicSpec.structuredContent,
            linear_draft: {
              issue_title: linearDraft.structuredContent?.issue_title,
              suggested_state: linearDraft.structuredContent?.suggested_state,
              suggested_labels: linearDraft.structuredContent?.suggested_labels,
            },
            promotion_draft: {
              issue_title: promotionDraftContent.issue_title,
              decision: promotionDraftContent.decision,
              target_artifact: promotionDraftContent.target_artifact,
              resolved_via: promotionDraftContent.resolved_via,
              evidence_feedback_ids: promotionDraftContent.evidence_feedback_ids,
              evidence_packet_path: promotionDraftContent.evidence_packet_path,
              evidence_promotion_path: promotionDraftContent.evidence_promotion_path,
            },
            next_packet: nextPacket.structuredContent,
            render_phase_fit: renderPhaseFit.structuredContent,
            saved_feedback: savedFeedback.structuredContent,
            promotion_attempt: promotionAttempt.structuredContent,
            blocked_path: {
              hero_packet: heroPacketContent,
              hero_render_phase_fit: heroRenderPhaseFitContent,
              hero_manual_draft: {
                issue_title: heroManualDraftContent.issue_title,
                decision: heroManualDraftContent.decision,
                resolved_via: heroManualDraftContent.resolved_via,
                evidence_feedback_ids: heroManualDraftContent.evidence_feedback_ids,
                evidence_packet_path: heroManualDraftContent.evidence_packet_path,
              },
              hero_promotion_blocked_by_packet: heroBlockedByPacketContent,
              hero_promotion_blocked_by_feedback: heroBlockedByFeedbackContent,
            },
          },
          stderr: stderr.trim() || undefined,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: message,
          stderr: stderr.trim() || undefined,
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  } finally {
    await transport.close().catch(() => {});
  }
}

await main();
