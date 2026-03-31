export type GetGateRequirementsInput = {
  session_type?: string;
  session_slug?: string;
  include_always_required?: boolean;
};

export type FetchSessionPhaseMapInput = {
  session_slug?: string;
  session_type?: string;
  format?: string;
  title_query?: string;
  status?: string;
  intensity_band?: string;
};

export type FetchSessionMusicSpecInput = {
  session_slug?: string;
  session_type?: string;
  format?: string;
  title_query?: string;
  status?: string;
  intensity_band?: string;
};

export type GetNextCouncilPacketInput = {
  domain: string;
  packet_type?: string;
  session_slug?: string;
  status?: string;
};

export type ClassifyRenderPhaseFitInput = {
  packet_id?: string;
  session_slug?: string;
  fit_phase_bucket?: string;
  fit_experience_bucket?: string;
  phase_function?: string;
  experience_mode?: string;
  title_query?: string;
  notes?: string;
};

export type SaveCouncilFeedbackInput = {
  packet_id: string;
  reviewer: string;
  decision: string;
  good_signals: string[] | string;
  bad_signals: string[] | string;
  never_again: string[] | string;
  feedback_origin?: string;
  fit_phase_bucket?: string;
  fit_experience_bucket?: string;
  notes?: string;
};

export type PromoteApprovedPhaseDecisionInput = {
  feedback_id?: string;
  packet_id?: string;
  approved_by: string;
  approved_at: string;
  target_artifact?: "phase_decision" | "gate_decision" | "render_batch_decision";
  rationale?: string;
  promotion_mode: string;
};

export type PrepareLinearDecisionDraftInput = {
  session_slug?: string;
  packet_id?: string;
  promotion_id?: string;
  decision?:
    | "phase_approved_repo_only"
    | "gate_approved_repo_only"
    | "render_batch_approved_repo_only"
    | "approved_for_voice"
    | "needs_changes"
    | "blocked";
  summary?: string;
  owner?: string;
  issue_title_override?: string;
  include_next_steps?: boolean;
};

export type BreathworkCouncilToolResult = Record<string, unknown>;

export type BreathworkCouncilScaffold = {
  metadata?: {
    serverName?: string;
    serverVersion?: string;
    instructions?: string;
  };
  getGateRequirements: (input: GetGateRequirementsInput) => Promise<BreathworkCouncilToolResult>;
  fetchSessionPhaseMap: (input: FetchSessionPhaseMapInput) => Promise<BreathworkCouncilToolResult>;
  fetchSessionMusicSpec: (
    input: FetchSessionMusicSpecInput,
  ) => Promise<BreathworkCouncilToolResult>;
  getNextCouncilPacket: (input: GetNextCouncilPacketInput) => Promise<BreathworkCouncilToolResult>;
  classifyRenderPhaseFit: (
    input: ClassifyRenderPhaseFitInput,
  ) => Promise<BreathworkCouncilToolResult>;
  saveCouncilFeedback: (input: SaveCouncilFeedbackInput) => Promise<BreathworkCouncilToolResult>;
  promoteApprovedPhaseDecision: (
    input: PromoteApprovedPhaseDecisionInput,
  ) => Promise<BreathworkCouncilToolResult>;
  prepareLinearDecisionDraft: (
    input: PrepareLinearDecisionDraftInput,
  ) => Promise<BreathworkCouncilToolResult>;
};
