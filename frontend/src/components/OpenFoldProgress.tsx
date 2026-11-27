import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Loader2, XCircle } from 'lucide-react';
import type { AgentEvent, AgentRun } from '../services/marineAgentService';
import { durationLabel, openfoldProgress } from '../services/openfoldProgress';

export default function OpenFoldProgress({ events, run }: { events: AgentEvent[]; run: AgentRun }) {
  const [now, setNow] = useState(Date.now);
  const active = ['queued', 'running', 'cancelling'].includes(run.status);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active, run.id]);
  const steps = openfoldProgress(events, run, now);
  if (!steps) return null;
  const labels = { waiting: '等待', queued: '等待计算资源', running: '进行中', cancelling: '正在停止', succeeded: '已完成', failed: '失败', stopped: '已停止' };
  return <div className="@container"><ol aria-label="结构预测进度" className="grid gap-2 @min-[440px]:grid-cols-2">
    {steps.map(step => {
      const spinning = step.status === 'running' || step.status === 'cancelling';
      const Icon = spinning ? Loader2 : step.status === 'succeeded' ? CheckCircle2 : ['failed', 'stopped'].includes(step.status) ? XCircle : Clock3;
      return <li key={step.id} data-stage={step.id} data-status={step.status} className="flex items-start gap-2 rounded-lg border border-border-main/70 bg-bg-base/35 px-3 py-2 text-xs">
        <Icon size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${spinning ? 'animate-spin text-primary' : step.status === 'succeeded' ? 'text-emerald-300' : step.status === 'failed' ? 'text-red-300' : 'text-text-dim'}`} />
        <div><p className="text-text-main">{step.name}</p><p className="mt-1 text-[11px] text-text-dim">{labels[step.status]}{step.elapsedSeconds !== undefined ? ` · ${durationLabel(step.elapsedSeconds)}` : ''}</p>
          {step.detail && <p className="mt-1 text-[11px] leading-relaxed text-text-dim">{step.detail}</p>}
          {step.lastCheckedAt && step.status === 'running' && <p className="mt-1 text-[10px] text-text-dim">
            {now - Date.parse(step.lastCheckedAt) > 45000 ? '状态更新较慢，等待下次确认' : '最近状态更新'} · {durationLabel((now - Date.parse(step.lastCheckedAt)) / 1000)}前
          </p>}
          {step.id === 'msa' && step.status === 'running' && (step.elapsedSeconds || 0) >= 120 && <p className="mt-1 text-[10px] leading-relaxed text-text-dim">本轮最多等待约 10 分钟；已受理的服务任务会保留，稍后可接续查询。</p>}
          {step.id === 'prediction' && step.status === 'running' && <p className="mt-1 text-[10px] text-text-dim">正在计算；模型暂未提供内部百分比</p>}
        </div>
      </li>;
    })}
  </ol></div>;
}
