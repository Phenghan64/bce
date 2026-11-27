import type { AgentEvent, AgentRun } from './marineAgentService';

export type FoldStep = {
  id: string; name: string;
  status: 'waiting' | 'queued' | 'running' | 'cancelling' | 'succeeded' | 'failed' | 'stopped';
  startedAt?: string; elapsedSeconds?: number;
  detail?: string; lastCheckedAt?: string;
};
type Run = Pick<AgentRun, 'mode' | 'status' | 'current_stage' | 'completed_at'>;
const DEFINITIONS = [
  ['sequence', '获取与校验序列'], ['msa', '构建 MSA'],
  ['prediction', 'OpenFold3 结构预测'], ['viewer_export', '导出结构与置信度'],
] as const;
const LEGACY: Record<string, string> = {
  '获取已确认序列': 'sequence', '识别内嵌蛋白序列': 'sequence',
  'MSA 完成': 'msa', 'OpenFold3 预测完成': 'prediction',
};
const MSA_STATES: Record<string, string> = {
  submitting: '正在提交公共 MSA 服务',
  pending: '公共 MSA 服务排队中，等待服务端开始搜索',
  searching: '公共 MSA 服务正在搜索同源序列',
  downloading: '正在下载 MSA 结果',
  processing: '正在整理与校验 MSA',
  retrying: '连接暂时异常，正在重试',
  resuming: '正在接续此前的 MSA 任务',
  waiting_shared: '等待相同序列的 MSA 任务释放资源',
  rate_limited: '公共 MSA 服务限流，等待重试',
  maintenance: '公共 MSA 服务正在维护',
  provider_error: '公共 MSA 服务报告错误',
  unknown: '服务端暂未确认任务状态',
  timed_out: 'MSA 等待超时', failed: 'MSA 获取失败', complete: 'MSA 已就绪',
};

// Project a serial structure job, not the event log's historical "running"
// snapshots. Do not apply serial inference to Vina or multi-tool agent plans.
export function openfoldProgress(events: AgentEvent[], run?: Run | null, now = Date.now()): FoldStep[] | null {
  if (!run) return null;
  const standalone = run.mode === 'manual_openfold' || events.some(e => e.payload.name === '识别内嵌蛋白序列');
  if (!standalone) return null;
  const steps: FoldStep[] = DEFINITIONS.map(([id, name]) => ({ id, name, status: 'waiting' }));
  let frontier = -1;
  let queueTime: string | undefined;
  const workerSeen = events.some(e => e.payload.source === 'worker' && DEFINITIONS.some(([id]) => id === e.payload.stage));
  for (const event of events) {
    if (event.event_type !== 'stage') continue;
    const p = event.payload;
    if (p.source === 'worker' && p.stage === 'prediction_queue') {
      queueTime = event.created_at;
      frontier = Math.max(frontier, 1);
      continue;
    }
    const stage = p.source === 'worker' ? String(p.stage) : LEGACY[String(p.name)];
    const i = steps.findIndex(step => step.id === stage);
    if (i < 0) continue;
    if (stage === 'msa' && typeof p.msa_state === 'string') {
      steps[i].detail = typeof p.reason === 'string' ? p.reason : MSA_STATES[p.msa_state];
      steps[i].lastCheckedAt = typeof p.updated_at === 'string' ? p.updated_at : event.created_at;
      if (p.resumed === true && ['pending', 'searching', 'downloading'].includes(p.msa_state)) {
        steps[i].detail = `已接续原任务 · ${steps[i].detail}`;
      }
    }
    const completed = ['MSA 完成', 'OpenFold3 预测完成'].includes(String(p.name));
    // Server declarations are emitted before the worker starts; prefer worker
    // timestamps and ignore the server's premature MSA declaration entirely.
    if (!completed && p.source !== 'worker' && workerSeen) continue;
    frontier = Math.max(frontier, i);
    if (completed) {
      steps[i].status = 'succeeded';
      if (typeof p.elapsed_seconds === 'number' && Number.isFinite(p.elapsed_seconds)) steps[i].elapsedSeconds = p.elapsed_seconds;
    } else {
      steps[i].startedAt ||= event.created_at;
      if (p.status === 'failed') steps[i].status = 'failed';
    }
  }
  const failedEvent = [...events].reverse().find(e => e.event_type === 'stage' && e.payload.status === 'failed');
  if (failedEvent && String(failedEvent.payload.name).includes('MSA')) {
    frontier = 1; steps[1].status = 'failed';
  }
  const terminal = ['succeeded', 'partial', 'failed', 'stopped'].includes(run.status);
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.status !== 'failed' && (i < frontier || run.status === 'succeeded')) step.status = 'succeeded';
    else if (i === frontier && step.status !== 'succeeded' && step.status !== 'failed') {
      step.status = run.status === 'failed' ? 'failed' : run.status === 'stopped' || run.status === 'partial' ? 'stopped' : run.status === 'cancelling' ? 'cancelling' : 'running';
    }
    if (step.elapsedSeconds === undefined && step.startedAt) {
      const next = steps.slice(i + 1).find(s => s.startedAt)?.startedAt;
      const end = i === 1 && queueTime ? queueTime : next || (terminal ? run.completed_at : undefined);
      if (end || !terminal && i === frontier) {
        const elapsed = ((end ? Date.parse(end) : now) - Date.parse(step.startedAt)) / 1000;
        if (Number.isFinite(elapsed)) step.elapsedSeconds = Math.max(0, elapsed);
      }
    }
  }
  if (queueTime && frontier < 2 && steps[1].status !== 'failed') steps[1].status = 'succeeded';
  if (queueTime && frontier < 2 && !terminal) steps[2].status = run.status === 'cancelling' ? 'cancelling' : 'queued';
  if (steps[1].status === 'succeeded') steps[1].detail = undefined;
  return steps;
}

export function durationLabel(seconds?: number) {
  if (seconds === undefined) return '';
  const s = Math.floor(Math.max(0, seconds));
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
}
