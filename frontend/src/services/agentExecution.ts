import type { AgentEvent, AgentRunStatus, AgentRunSummary, AgentConversationDetail } from './marineAgentService';

export const isTerminalRun = (status?: string) => ['succeeded', 'partial', 'failed', 'stopped'].includes(status || '');

export function executionLabel(status?: string) {
  return ({ queued: '排队中', running: '执行中', cancelling: '正在停止', succeeded: '已完成', partial: '已结束 · 部分失败', failed: '失败', stopped: '已停止' } as Record<string, string>)[status || ''] || '等待任务';
}

export function eventDisplayStatus(event: AgentEvent, runStatus?: AgentRunStatus, ligandStatuses: Record<string, string> = {}): string {
  const status = String(ligandStatuses[String(event.payload.ligand_id)] || event.payload.status || event.payload.state || '').toLowerCase();
  if (event.event_type === 'failed' || ['failed', 'error', 'timed_out'].includes(status)) return 'failed';
  if (status === 'partial' || (event.event_type === 'completed' && runStatus === 'partial')) return 'partial';
  if (event.event_type === 'completed' || event.event_type === 'tool_result' || ['completed', 'succeeded', 'success', 'done'].includes(status)) return 'succeeded';
  if (event.event_type === 'stopped' || ['stopped', 'skipped'].includes(status) || runStatus === 'stopped') return 'stopped';
  // Event payloads are historical snapshots; terminal task state closes their
  // pending indicators without hiding explicitly failed ligand events.
  if (runStatus === 'succeeded' || runStatus === 'partial') return 'succeeded';
  if (runStatus === 'failed') return 'stopped';
  const label = String(event.payload.name || event.payload.message || event.event_type);
  if (/(完成|已完成|成功|completed|succeeded|success|done)/i.test(label)) return 'succeeded';
  return 'running';
}

export type ConversationMessage = { id: string; role: 'user' | 'assistant'; content: string; runId?: string; hasClaimEvidence?: boolean; vinaRunId?: string; structureRunId?: string; executionLabel?: string; continueRunId?: string };

export function restoreConversationMessages(messages: AgentConversationDetail['messages'], runs: AgentRunSummary[]): ConversationMessage[] {
  const vinaRuns = new Set(runs.filter(run => run.mode === 'vina' && ['succeeded', 'partial', 'stopped'].includes(run.status)).map(run => run.id));
  return messages.map(message => ({
    id: String(message.id), role: message.role, content: message.content, runId: message.run_id || undefined,
    ...(message.role === 'assistant' && runs.some(run => run.id === message.run_id && run.has_claim_evidence) ? {hasClaimEvidence: true} : {}),
    ...(message.role === 'assistant' && runs.some(run => run.id === message.run_id && run.has_structure_result) ? {structureRunId: message.run_id!} : {}),
    ...(message.role === 'assistant' && runs.some(run => run.id === message.run_id && run.can_continue) ? { continueRunId: message.run_id! } : {}),
    ...(message.role === 'assistant' && message.run_id && vinaRuns.has(message.run_id) && (runs.find(run => run.id === message.run_id)?.status !== 'stopped' || message.content.includes('AutoDock Vina')) ? { vinaRunId: message.run_id } : {}),
  }));
}

export function upsertRunResult(messages: ConversationMessage[], result: ConversationMessage): ConversationMessage[] {
  const index = messages.findIndex(message => message.role === 'assistant' && message.runId === result.runId);
  if (index < 0) return [...messages, result];
  return messages.map((message, i) => i === index ? { ...result, id: message.id } : message);
}

export function compactStageEvents(events: AgentEvent[]) {
  const rows: AgentEvent[] = [];
  const positions = new Map<string, number>();
  for (const event of events) {
    if (!['stage', 'started', 'completed', 'failed', 'tool_call', 'tool_result', 'cancel_requested', 'stopped', 'recovery_pending'].includes(event.event_type)) continue;
    const key = event.event_type === 'stage'
      ? event.payload.stage_id ? `stage:${event.payload.stage_id}` : event.payload.ligand_id ? `ligand:${event.payload.ligand_id}` : null
      : null;
    const position = key ? positions.get(key) : undefined;
    if (position !== undefined) rows[position] = event;
    else { if (key) positions.set(key, rows.length); rows.push(event); }
  }
  return rows;
}

export function vinaProgress(events: AgentEvent[], statuses: Record<string, string>, runStatus: string) {
  const states: Record<string, string> = {};
  let total = 0;
  for (const event of events) {
    total = Math.max(total, Number(event.payload.total || event.payload.ligands) || 0);
    if (event.payload.ligand_id) states[String(event.payload.ligand_id)] = String(event.payload.status || 'running');
  }
  Object.assign(states, statuses);
  total = Math.max(total, Object.keys(states).length);
  const completed = Object.values(states).filter(status => ['succeeded', 'failed', 'timed_out'].includes(status)).length;
  const failed = Object.values(states).filter(status => ['failed', 'timed_out'].includes(status)).length;
  const active = isTerminalRun(runStatus) ? 0 : Object.values(states).filter(status => status === 'running').length;
  return { total, completed, failed, active };
}

const STAGE_NAMES: Record<string, string> = {
  started: '任务开始', completed: '任务完成', failed: '任务失败',
  stopped: '任务已停止', cancel_requested: '正在停止任务',
  agent_execution: '分析与回答', request_understanding: '理解本轮请求',
  input_validation: '检查输入', vina_worker: '提交本机对接',
  tool_call: '调用科研工具', tool_result: '工具返回结果',
};
export function eventLabel(event: AgentEvent) {
  if (String(event.payload.stage_id || '').startsWith('interpro_scan:')) {
    if (event.payload.phase === 'queued') return '等待结构域扫描';
    const done = Number(event.payload.completed_processes || 0);
    const reused = Number(event.payload.cached_processes || 0);
    return `InterProScan · ${done} 个步骤${reused ? ` · 复用 ${reused}` : ''}`;
  }
  if (event.event_type === 'recovery_pending') return String(event.payload.name || '等待停止确认');
  const name = String(event.payload.name || event.event_type);
  if (name === 'inspect_candidate_evidence' || event.payload.tool === 'inspect_candidate_evidence') return '读取候选与实验记录';
  if (name === 'inspect_project_task' || event.payload.tool === 'inspect_project_task') return '读取项目记录';
  return STAGE_NAMES[name] || name;
}
export function hasScientificActivity(mode: string, events: AgentEvent[]) {
  if (mode === 'vina' || mode === 'manual_openfold') return true;
  return events.some(event => (['tool_call', 'tool_result'].includes(event.event_type) && !['inspect_project_task', 'inspect_candidate_evidence'].includes(String(event.payload.tool || event.payload.name || '')))
    || (event.event_type === 'stage' && !['agent_execution', 'request_understanding', '理解本轮请求', '沿用原输入继续任务'].includes(String(event.payload.name || ''))));
}
export function failureSummary(content: string): string | null {
  if (!/^任务执行失败[：:]/.test(content.trim())) return null;
  if (/ConnectionResetError|Connection reset|Connection aborted|Timeout|timed? ?out/i.test(content)) {
    return /msa/i.test(content) ? 'MSA 服务连接中断，本次预测未完成。' : '服务连接中断或超时，任务未完成。';
  }
  return '本次任务未完成，请展开查看原因。';
}
