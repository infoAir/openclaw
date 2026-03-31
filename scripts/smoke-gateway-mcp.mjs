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
    return [path.join(repoRoot, "dist/entry.js"), "gateway-mcp", "--council-root", councilRoot];
  }
  return [
    "--import",
    "tsx",
    path.join(repoRoot, "src/entry.ts"),
    "gateway-mcp",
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
    name: "openclaw-gateway-mcp-smoke",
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
      "health_get_consult_result",
      "health_submit_consult_packet",
      "polymarket_get_research_result",
      "polymarket_submit_research_packet",
      "prepare_linear_decision_draft",
      "rhythm_analyze_music_fit",
      "rhythm_analyze_session_arc",
      "rhythm_get_next_analysis_packet",
      "rhythm_prepare_council_review_packet",
      "rhythm_prepare_generation_brief",
      "rhythm_register_music_manifest",
      "rhythm_register_session_manifest",
      "save_council_feedback",
    ];

    for (const name of expectedTools) {
      if (!toolNames.includes(name)) {
        throw new Error(`Missing expected tool: ${name}`);
      }
    }
    if (toolNames.length !== expectedTools.length) {
      throw new Error(`Expected exactly ${expectedTools.length} tools, got ${toolNames.length}`);
    }

    const musicManifest = await client.callTool({
      name: "rhythm_register_music_manifest",
      arguments: {
        source_library_id: "licensed_wave1",
        root_key: "music_libraries_root",
        relative_path: "licensed_wave1",
      },
    });
    const musicManifestContent = musicManifest.structuredContent ?? {};
    if (musicManifestContent.manifest_id !== "music_manifest_licensed_wave1") {
      throw new Error(
        "rhythm_register_music_manifest must return the deterministic demo manifest id",
      );
    }

    const sessionManifest = await client.callTool({
      name: "rhythm_register_session_manifest",
      arguments: {
        source_session_id: "demo_intro_session",
        session_root_key: "sessions_root",
        session_relative_path: "demo_intro_session",
        transcript_source_id: "demo_intro_session",
        transcript_root_key: "transcripts_root",
        transcript_relative_path: "demo_intro_session",
      },
    });
    const sessionManifestContent = sessionManifest.structuredContent ?? {};
    if (
      sessionManifestContent.analysis_packet_id !==
      "rhythm_analysis_introductoria_60m_v1_licensed_wave1"
    ) {
      throw new Error(
        "rhythm_register_session_manifest must attach the deterministic demo analysis packet id",
      );
    }

    const nextAnalysisPacket = await client.callTool({
      name: "rhythm_get_next_analysis_packet",
      arguments: {},
    });
    const nextAnalysisPacketContent = nextAnalysisPacket.structuredContent ?? {};
    if (
      nextAnalysisPacketContent.packet_id !== "rhythm_analysis_introductoria_60m_v1_licensed_wave1"
    ) {
      throw new Error(
        "rhythm_get_next_analysis_packet must resolve the demo intro analysis packet",
      );
    }

    const musicFit = await client.callTool({
      name: "rhythm_analyze_music_fit",
      arguments: {
        packet_id: nextAnalysisPacketContent.packet_id,
      },
    });
    const musicFitContent = musicFit.structuredContent ?? {};
    if (musicFitContent.fit_verdict !== "fit") {
      throw new Error("rhythm_analyze_music_fit must classify the demo packet as fit");
    }
    if (musicFitContent.schema_version !== "rhythm_analysis_v2") {
      throw new Error("rhythm_analyze_music_fit must expose the refined rhythm analysis schema");
    }
    if (
      !Array.isArray(musicFitContent.track_section_profiles) ||
      musicFitContent.track_section_profiles.length === 0
    ) {
      throw new Error("rhythm_analyze_music_fit must expose track_section_profiles");
    }
    if (!musicFitContent.session_audio_plan?.artifact_id) {
      throw new Error("rhythm_analyze_music_fit must expose session_audio_plan identity");
    }
    if (!Array.isArray(musicFitContent.transition_plans)) {
      throw new Error("rhythm_analyze_music_fit must expose transition_plans");
    }
    if (
      !Array.isArray(musicFitContent.voice_sync_plan) ||
      musicFitContent.voice_sync_plan.length === 0
    ) {
      throw new Error("rhythm_analyze_music_fit must expose voice_sync_plan");
    }
    if (!Array.isArray(musicFitContent.mix_critique) || musicFitContent.mix_critique.length === 0) {
      throw new Error("rhythm_analyze_music_fit must expose mix_critique");
    }
    if (musicFitContent.primary_session_type !== "introductoria") {
      throw new Error("rhythm_analyze_music_fit must normalize the canonical session type");
    }

    const sessionArc = await client.callTool({
      name: "rhythm_analyze_session_arc",
      arguments: {
        packet_id: nextAnalysisPacketContent.packet_id,
      },
    });
    const sessionArcContent = sessionArc.structuredContent ?? {};
    if (sessionArcContent.arc_verdict !== "fit") {
      throw new Error("rhythm_analyze_session_arc must classify the demo packet as fit");
    }
    if (sessionArcContent.fit_verdict !== "fit") {
      throw new Error(
        "rhythm_analyze_session_arc must preserve fit_verdict as a compatibility alias",
      );
    }
    if (
      !Array.isArray(sessionArcContent.track_section_profiles) ||
      sessionArcContent.track_section_profiles.length === 0
    ) {
      throw new Error("rhythm_analyze_session_arc must expose track_section_profiles");
    }
    if (!sessionArcContent.voice_sync_plan?.[0]?.line_text) {
      throw new Error("rhythm_analyze_session_arc must expose inferred voice_sync line_text");
    }

    const councilReviewPreview = await client.callTool({
      name: "rhythm_prepare_council_review_packet",
      arguments: {
        packet_id: nextAnalysisPacketContent.packet_id,
      },
    });
    const councilReviewPreviewContent = councilReviewPreview.structuredContent ?? {};
    if (
      councilReviewPreviewContent.suggested_council_packet_id !==
      "council_review_introductoria_60m_v1"
    ) {
      throw new Error(
        "rhythm_prepare_council_review_packet must point to the intro council packet",
      );
    }
    if (
      !Array.isArray(councilReviewPreviewContent.analysis_artifact_ids) ||
      councilReviewPreviewContent.analysis_artifact_ids.length !== 2
    ) {
      throw new Error("rhythm_prepare_council_review_packet must expose analysis_artifact_ids");
    }

    const generationBrief = await client.callTool({
      name: "rhythm_prepare_generation_brief",
      arguments: {
        packet_id: nextAnalysisPacketContent.packet_id,
      },
    });
    const generationBriefContent = generationBrief.structuredContent ?? {};
    if (!String(generationBriefContent.brief_markdown || "").includes("Generation Brief")) {
      throw new Error("rhythm_prepare_generation_brief must return a markdown brief");
    }
    if (
      !Array.isArray(generationBriefContent.analysis_artifact_ids) ||
      generationBriefContent.analysis_artifact_ids.length !== 2
    ) {
      throw new Error("rhythm_prepare_generation_brief must expose analysis_artifact_ids");
    }
    if (
      !Array.isArray(generationBriefContent.evidence_refs) ||
      generationBriefContent.evidence_refs.length === 0
    ) {
      throw new Error("rhythm_prepare_generation_brief must expose durable evidence refs");
    }

    const consultPacket = await client.callTool({
      name: "health_submit_consult_packet",
      arguments: {
        transcript_source_id: "demo_intro_session",
        transcript_root_key: "transcripts_root",
        transcript_relative_path: "demo_intro_session",
      },
    });
    const consultPacketContent = consultPacket.structuredContent ?? {};
    if (
      consultPacketContent.consult_id !== "health_consult_introductoria_60m_v1_demo_intro_session"
    ) {
      throw new Error("health_submit_consult_packet must return the deterministic demo consult id");
    }

    const researchPacket = await client.callTool({
      name: "polymarket_submit_research_packet",
      arguments: {
        question: "Will BTC trade above 100k by year end?",
        market_slug: "btc-above-100k-2026",
      },
    });
    const researchPacketContent = researchPacket.structuredContent ?? {};
    if (!String(researchPacketContent.research_id || "").startsWith("polymarket_research_")) {
      throw new Error("polymarket_submit_research_packet must return a deterministic research id");
    }

    const output = {
      ok: true,
      tools: toolNames,
      rhythm_register_music_manifest: musicManifestContent,
      rhythm_register_session_manifest: sessionManifestContent,
      rhythm_get_next_analysis_packet: nextAnalysisPacketContent,
      rhythm_analyze_music_fit: {
        fit_verdict: musicFitContent.fit_verdict,
        schema_version: musicFitContent.schema_version,
        artifact_id: musicFitContent.artifact_id,
        primary_session_type: musicFitContent.primary_session_type,
        resolved_via: musicFitContent.resolved_via,
      },
      rhythm_analyze_session_arc: {
        arc_verdict: sessionArcContent.arc_verdict,
        artifact_id: sessionArcContent.artifact_id,
        primary_phase_function: sessionArcContent.primary_phase_function,
        resolved_via: sessionArcContent.resolved_via,
      },
      rhythm_prepare_council_review_packet: {
        suggested_council_packet_id: councilReviewPreviewContent.suggested_council_packet_id,
        analysis_artifact_ids: councilReviewPreviewContent.analysis_artifact_ids,
        resolved_via: councilReviewPreviewContent.resolved_via,
      },
      rhythm_prepare_generation_brief: {
        brief_id: generationBriefContent.brief_id,
        analysis_artifact_ids: generationBriefContent.analysis_artifact_ids,
        resolved_via: generationBriefContent.resolved_via,
      },
      health_submit_consult_packet: consultPacketContent,
      polymarket_submit_research_packet: researchPacketContent,
    };

    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  } catch (error) {
    const failure = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      stderr: stderr.trim() || undefined,
    };
    process.stderr.write(`${JSON.stringify(failure, null, 2)}\n`);
    process.exitCode = 1;
  } finally {
    await Promise.race([
      client.close().catch(() => {}),
      new Promise((resolve) => {
        setTimeout(resolve, 300);
      }),
    ]);
  }
}

void main();
