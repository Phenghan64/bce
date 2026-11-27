export type AgentRunStatus = 'queued' | 'running' | 'cancelling' | 'stopped' | 'succeeded' | 'partial' | 'failed';

export interface AgentRun {
  id: string;
  conversation_id?: string | null;
  prompt: string;
  mode: string;
  status: AgentRunStatus;
  can_continue?: boolean;
  continuation_of?: string | null;
  current_stage: string;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  runtime_seconds?: number | null;
  error?: string | null;
  result?: {
    final_text?: string;
    agent?: unknown;
  } | null;
}

export type AgentRunSummary = Pick<AgentRun, 'id' | 'prompt' | 'mode' | 'status' | 'current_stage' | 'created_at' | 'started_at' | 'completed_at' | 'runtime_seconds' | 'error' | 'can_continue' | 'continuation_of'> & {
  conversation_id?: string | null;
  has_structure_result?: boolean;
  has_claim_evidence?: boolean;
  model?: string;
};

export interface AgentConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  last_message?: string | null;
  latest_run_id?: string | null;
  latest_run_status?: AgentRunStatus | null;
  latest_run_stage?: string | null;
}

export interface AgentConversationDetail {
  project?: ResearchProject | null;
  conversation: AgentConversationSummary;
  messages: Array<{ id: number; role: 'user' | 'assistant'; content: string; run_id?: string | null; created_at: string }>;
  runs: AgentRunSummary[];
}

export interface UniProtCandidate {
  accession: string;
  entry_type?: string;
  reviewed?: boolean;
  entry_name?: string;
  protein_name?: string;
  protein_name_zh?: string;
  organism?: string;
  organism_taxon_id?: number;
  length?: number;
  fragment?: boolean;
  sequence_url?: string;
}

export interface UniProtSearchResult {
  status: string;
  query?: string;
  count?: number;
  candidates?: UniProtCandidate[];
  reason?: string;
  source?: string;
}

export interface UniProtSequenceResult {
  status: string;
  accession?: string;
  sequence?: string;
  fasta?: string;
  metadata?: Record<string, unknown>;
  reason?: string;
}

export interface StructureArtifact {
  type: 'openfold3' | string;
  source_run_id?: string;
  reason?: string;
  status: 'ready' | 'unavailable' | string;
  manifest_url?: string | null;
  path?: string | null;
  accession?: string | null;
}

export interface AgentEvent {
  id: number;
  created_at: string;
  event_type: string;
  payload: Record<string, unknown>;
}

export interface MarineSessionUser {
  id: string;
  account: string;
  displayName: string;
  role: string;
  canManageAccounts: boolean;
}

const API_BASE = (import.meta.env.VITE_MARINE_AGENT_API_BASE || '/doho/research-api').replace(/\/$/, '');
const AUTH_API_BASE = (import.meta.env.VITE_MARINE_AGENT_AUTH_API_BASE || '/marine-agent/auth-api').replace(/\/$/, '');

async function authRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${AUTH_API_BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.code !== 0) {
    const error = new Error(payload?.message || `登录请求失败（${response.status}）`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload.data as T;
}

export const marineAuthApi = {
  me: () => authRequest<MarineSessionUser>('/auth/me'),
  login: (account: string, password: string) => authRequest<MarineSessionUser>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ account, password }),
  }),
  logout: () => authRequest<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }),
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const optionsWithCredentials: RequestInit = {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  };
  let response: Response;
  try { response = await fetch(`${API_BASE}${path}`, optionsWithCredentials); }
  catch (reason) {
    // Replay only submissions carrying the server-persisted idempotency key.
    if (options.method !== 'POST' || typeof options.body !== 'string' || !JSON.parse(options.body).request_id) throw reason;
    response = await fetch(`${API_BASE}${path}`, optionsWithCredentials);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.detail || payload?.message || `科研任务请求失败（${response.status}）`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload as T;
}

export function createAgentRun(prompt: string, mode: 'auto' | 'general' | 'collagenase' = 'auto', conversationId?: string | null) {
  return request<{ run_id: string; status: AgentRunStatus; created_at: string; conversation_id?: string | null }>('/runs', {
    method: 'POST',
    body: JSON.stringify({ request_id: crypto.randomUUID(), prompt, mode, ...(conversationId ? { conversation_id: conversationId } : {}) }),
  });
}

export function createManualOpenFoldRun(accession: string, ligands: Array<{ name: string; smiles?: string; ccd_codes?: string[] }> = [], conversationId?: string | null) {
  return request<{ run_id: string; status: AgentRunStatus; created_at: string; conversation_id?: string | null }>('/runs', {
    method: 'POST',
    body: JSON.stringify({
      request_id: crypto.randomUUID(),
      prompt: `对已确认的 UniProt 蛋白 ${accession} 执行手动 OpenFold3 结构预测，并返回结构查看产物。`,
      mode: 'manual_openfold',
      manual: { accession, ligands },
      ...(conversationId ? { conversation_id: conversationId } : {}),
    }),
  });
}

export function listAgentConversations(limit = 50) {
  return request<{ conversations: AgentConversationSummary[] }>(`/conversations?limit=${limit}`);
}

export function getAgentConversation(conversationId: string) {
  return request<AgentConversationDetail>(`/conversations/${encodeURIComponent(conversationId)}`);
}

export function searchUniProt(query: string, organism = '', reviewed?: boolean) {
  const params = new URLSearchParams({ query, organism, limit: '8' });
  if (reviewed !== undefined) params.set('reviewed', String(reviewed));
  return request<UniProtSearchResult>(`/lookup/uniprot/search?${params.toString()}`);
}

export function getUniProtSequence(accession: string) {
  return request<UniProtSequenceResult>(`/lookup/uniprot/${encodeURIComponent(accession)}`);
}

export function getAgentRun(runId: string, vina = false) {
  return request<AgentRun>(`${vina ? '/vina' : ''}/runs/${encodeURIComponent(runId)}`);
}

export function cancelAgentRun(runId: string) {
  return request<{ run_id: string; status: AgentRunStatus }>(`/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
}

export function continueAgentRun(runId: string) {
  return request<{ run_id: string; status: AgentRunStatus; created_at: string; conversation_id?: string | null }>(`/runs/${encodeURIComponent(runId)}/continue`, { method: 'POST' });
}

export function listAgentRuns(limit = 50, offset = 0) {
  return request<{ runs: AgentRunSummary[]; limit: number; offset: number }>(
    `/runs?limit=${limit}&offset=${offset}`,
  );
}

export function getAgentEvents(runId: string, afterId = 0) {
  return request<{ run_id: string; events: AgentEvent[] }>(
    `/runs/${encodeURIComponent(runId)}/events?after_id=${afterId}`,
  );
}

export function getAgentReport(runId: string) {
  return request<{
    run_id: string;
    status: AgentRunStatus;
    runtime_seconds?: number | null;
    final_text?: string;
    error?: string;
    vina?: { results?: Array<{ id: string; status: string }> } | null;
    execution?: {kind: string; computation_status: string; label: string; artifact_verified: boolean};
    structure_artifact?: StructureArtifact | null;
    has_claim_evidence?: boolean;
  }>(`/runs/${encodeURIComponent(runId)}/report`).then((report) => {
    const manifest = report.structure_artifact?.manifest_url;
    if (manifest?.startsWith('/runs/')) {
      report.structure_artifact = { ...report.structure_artifact, manifest_url: `${API_BASE}${manifest}` };
    }
    return report;
  });
}

export interface ResearchProject {
  id: string;
  name: string;
  objective: string;
  constraints: string;
  hypotheses: string;
  revision: number;
  created_at: string;
  updated_at: string;
}
export type ProjectBrief = Pick<ResearchProject, 'name' | 'objective' | 'constraints' | 'hypotheses'>;
export interface ProjectDetail {
  project: ResearchProject;
  conversations: Array<{id: string; title: string; updated_at: string}>;
  recent_tasks: Array<{id: string; conversation_id: string; mode: string; status: AgentRunStatus; request: string; has_scientific_input?: number | boolean}>;
  older_tasks_omitted: boolean;
}
export const researchProjects = {
  list: () => request<{projects: ResearchProject[]}>('/projects'),
  get: (id: string) => request<ProjectDetail>(`/projects/${encodeURIComponent(id)}`),
  create: (brief: ProjectBrief) => request<ResearchProject>('/projects', {method: 'POST', body: JSON.stringify(brief)}),
  update: (project: ResearchProject, brief: ProjectBrief) => request<ResearchProject>(`/projects/${encodeURIComponent(project.id)}`, {method: 'PUT', body: JSON.stringify({...brief, revision: project.revision})}),
  link: (conversationId: string, projectId: string | null, previousId: string | null) => request<{project: ResearchProject | null}>(`/conversations/${encodeURIComponent(conversationId)}/project`, {method: 'PUT', body: JSON.stringify({project_id: projectId, expected_project_id: previousId})}),
  newConversation: (id: string) => request<{conversation_id: string; project: ResearchProject}>(`/projects/${encodeURIComponent(id)}/conversations`, {method: 'POST'}),
};

export interface ProteinCandidate {
  id: string; key: string; name: string; sequence: string; source: string; construct: string;
  sequence_sha256: string; length: number; ambiguous_sequence: boolean; measurement_count: number;
  docking_review_count?: number;
  docking_review_status?: string | null;
  review_state?: string;
  evidence_kinds?: string[];
  missing_evidence?: string[];
  recommended_next?: string;
  scientific_scope?: {activity_prediction_status: string; vina_activity_ranking_allowed: boolean; scope_note: string; pose_gate_status: string};
  evidence: Array<{run_id: string; status: string; verified_by: string; reported_answer?: string; created_at?: string;
    docking_review?: {review_status: string; review_scope: string; ligand_count?: number; task_count?: number; pose_gate_status?: string;
      scientific_scope?: {scope_note: string};
      groups: Array<{name: string; seed_count: number; max_top_pose_rmsd_angstrom?: number;
        top_score_range_kcal_mol?: number; recommended_review_seed?: number; review_status: string; scientific_limit?: string}>};
  }>;
}
export interface ExperimentGroup {
  metric: string; unit: string; data_kind: string; comparable: boolean; issues: string[];
  conditions: Record<string, string | number | null>;
  values: Array<{candidate_key: string; value: number; sd: number | null; n: number | null}>;
}
export interface CandidateLedger {
  revision: number; total: number; offset: number; candidates: ProteinCandidate[];
  review_queue?: {scope: string; total: number; counts: Record<string, number>};
  measurements: Array<{candidate_key: string; metric: string; value: number | null; unit: string; qualifier: string; sd: number | null; n: number | null; conditions: Record<string, string | number | null>}>;
  comparisons: ExperimentGroup[]; imports: Array<{id: string; filename: string; file_sha256: string}>;
}
export interface ExperimentPreview {
  token: string; filename: string; row_count: number; valid_count: number; error_count: number;
  can_commit: boolean; errors: Array<{row: number; message: string}>; comparisons: ExperimentGroup[];
}
const candidatePath = (id: string) => `/projects/${encodeURIComponent(id)}`;
export const candidateLedger = {
  get: (id: string, offset = 0) => request<CandidateLedger>(`${candidatePath(id)}/candidates?offset=${offset}`),
  create: (id: string, candidate: Pick<ProteinCandidate, 'key' | 'name' | 'sequence' | 'source' | 'construct'>) => request(`${candidatePath(id)}/candidates`, {method: 'POST', body: JSON.stringify({candidates: [candidate]})}),
  link: (id: string, key: string, runId: string) => request(`${candidatePath(id)}/candidates/${encodeURIComponent(key)}/evidence`, {method: 'POST', body: JSON.stringify({run_id: runId})}),
  registerFromRun: (id: string, input: {run_id: string; key: string; name: string; source: string; construct?: string}) => request(`${candidatePath(id)}/candidates/from-run`, {method: 'POST', body: JSON.stringify(input)}),
  preview: async (id: string, file: File) => {
    if (file.size > 4000000) throw new Error('文件须小于 4 MB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let raw = ''; for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return request<ExperimentPreview>(`${candidatePath(id)}/experiments/preview`, {method: 'POST', body: JSON.stringify({filename: file.name, content_base64: btoa(raw)})});
  },
  commit: (id: string, token: string) => request(`${candidatePath(id)}/experiments/commit`, {method: 'POST', body: JSON.stringify({token})}),
  template: (id: string) => `${API_BASE}${candidatePath(id)}/experiments/template`,
  original: (id: string, importId: string) => `${API_BASE}${candidatePath(id)}/experiments/${encodeURIComponent(importId)}/file`,
  report: (id: string, format: 'markdown' | 'json' = 'markdown') => `${API_BASE}${candidatePath(id)}/report?format=${format}`,
};

export interface ClaimSource {
  id: string; kind: 'experiment' | 'calculation'; subject: string; metric: string;
  value: number | null; unit: string; qualifier: string; record_id: string;
  source: string; raw_value?: string; raw_unit?: string; sd?: number | null; n?: number | null;
  conditions?: Record<string, unknown>; source_run_id?: string; sequence_sha256?: string;
  file_sha256?: string; filename?: string; import_id?: string; project_id?: string; ledger_revision?: number;
  construct_note?: string; inherited_from_run_id?: string;
}
export interface ClaimEvidence {
  version: string; run_id: string; ledger_revision?: number; decision: string; validation_scope: string;
  rules_version: string; review_seconds: number; sources: ClaimSource[];
  claims: Array<{id: string; text: string; evidence_ids: string[]; status: string; operator: string; checks: string[]; rule_sources?: Array<{title:string;url:string}>}>;
}
export const getClaimEvidence = (id: string) => request<ClaimEvidence>(`/runs/${encodeURIComponent(id)}/evidence`);
