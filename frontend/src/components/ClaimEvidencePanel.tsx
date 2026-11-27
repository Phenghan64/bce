import { useEffect, useRef, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { getClaimEvidence, candidateLedger, type ClaimEvidence } from '../services/marineAgentService';
const labels: Record<string,string>={substrate:'底物',temperature_c:'测定温度（°C）',ph:'pH',protocol:'实验方法',control:'对照',batch:'批次',construct:'构建体',source:'来源'};
export default function ClaimEvidencePanel({runId, sourceId, onClose}:{runId:string;sourceId?:string;onClose:()=>void}) {
  const [data,setData]=useState<ClaimEvidence|null>(null);const [error,setError]=useState('');const [retry,setRetry]=useState(0);
  const close=useRef<HTMLButtonElement>(null);const panel=useRef<HTMLElement>(null);
  useEffect(()=>{const previous=document.activeElement as HTMLElement|null;close.current?.focus();return()=>previous?.focus();},[]);
  useEffect(()=>{let active=true;setData(null);setError('');getClaimEvidence(runId).then(result=>{if(active)setData(result);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[runId,retry]);
  const sources=data?.sources.filter(s=>!sourceId || s.id===sourceId) || [];
  const claims=data?.claims.filter(c=>!sourceId || c.evidence_ids.includes(sourceId)) || [];
  return <div className="fixed inset-0 z-[90] flex justify-end bg-black/50 backdrop-blur-sm" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby="claim-evidence-title" className="flex h-dvh w-full max-w-lg flex-col border-l border-white/10 bg-[#121315] text-text-main shadow-2xl" onKeyDown={e=>{
      if(e.key==='Escape')onClose();if(e.key!=='Tab')return;
      const nodes=panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],summary');if(!nodes?.length)return;
      const first=nodes[0],last=nodes[nodes.length-1];
      if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
      if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
    }}>
      <header className="flex items-center gap-2 border-b border-white/10 px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]"><h2 id="claim-evidence-title" className="flex-1 text-sm">结论依据{sourceId ? ` · ${sourceId.slice(1)}` : ''}</h2><button ref={close} onClick={onClose} aria-label="关闭结论依据" className="rounded-lg p-2 hover:bg-white/5"><X size={18}/></button></header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm">
        {!data && !error && <p role="status" className="flex gap-2 text-xs text-text-dim"><Loader2 size={14} className="animate-spin"/>读取依据…</p>}
        {error && <div role="alert"><p className="break-words text-red-300">{error}</p><button onClick={()=>setRetry(v=>v+1)} className="mt-3 rounded-lg border border-white/15 px-3 py-2 text-xs">重试</button></div>}
        {data && <>
          <p className="text-xs text-text-dim">{data.decision==='records_only_fallback'?'仅展示记录事实':'记录核对'} · {claims.length} 条表述</p>
          {claims.map(c=><div key={c.id} className="space-y-2 border-b border-white/10 pb-3"><p className="whitespace-pre-wrap break-words leading-relaxed">{c.text}</p><p className={`text-xs ${c.status==='limited'?'text-amber-200':'text-text-dim'}`}>{c.status==='limited'?'已说明证据边界':'与记录一致'} · 依据 {c.evidence_ids.map(id=>id.slice(1)).join('、')}</p>{!!c.checks.length && <p className="text-xs text-text-dim">已按原始记录修正草稿中的不一致</p>}{c.rule_sources?.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="block text-xs text-primary">{s.title}</a>)}</div>)}
          {sourceId && !sources.length && <p className="text-amber-200">未找到该条引用，请查看本轮完整依据。</p>}
          {sources.map(s=><article key={s.id} className="space-y-2 rounded-xl border border-white/10 p-3 text-xs">
            <h3 className="break-words text-sm">[{s.id.slice(1)}] {s.subject} · {s.kind==='experiment'?'导入实验记录':'计算记录'}</h3>
            <p className="break-words">{s.metric}：{s.value===null?'未报告':`${s.qualifier==='='?'':s.qualifier}${Number(s.value).toPrecision(6)} ${s.unit}`}</p>
            {s.raw_unit && <p className="break-words text-text-dim">原表：{s.raw_value || '未报告'} {s.raw_unit}{s.qualifier==='<' || s.qualifier==='>' ? `（限定符 ${s.qualifier}）` : ''}</p>}
            {s.kind==='experiment' && <p className="text-text-dim">SD：{s.sd ?? '未报告'} · n：{s.n ?? '未报告'}</p>}
            <p className="break-words text-text-dim">{s.source}</p>
            {s.construct_note && <p className="break-words text-text-dim">{s.construct_note}</p>}
            {!!s.conditions && Object.keys(s.conditions).length>0 && <details open={!!sourceId}><summary className="cursor-pointer">实验条件</summary><dl className="mt-2 space-y-1">{Object.entries(s.conditions).map(([key,value])=><div key={key} className="break-words"><dt className="inline text-text-dim">{labels[key] || key}：</dt><dd className="inline">{value===null?'未报告':String(value)}</dd></div>)}</dl></details>}
            <details><summary className="cursor-pointer">版本与校验值</summary><div className="mt-2 space-y-1 break-all font-mono text-[11px] text-text-dim"><p>记录 {s.record_id}</p>{s.ledger_revision!==undefined && <p>台账版本 {s.ledger_revision}</p>}{s.file_sha256 && <p>文件 SHA256 {s.file_sha256}</p>}{s.sequence_sha256 && <p>序列 SHA256 {s.sequence_sha256}</p>}{s.source_run_id && <p>计算任务 {s.source_run_id}</p>}{s.inherited_from_run_id && <p>沿用已核对对话 {s.inherited_from_run_id}</p>}</div></details>
            {s.project_id && s.import_id && <a href={candidateLedger.original(s.project_id,s.import_id)} className="inline-block py-1 text-primary">下载原始文件 · {s.filename}</a>}
          </article>)}
        </>}
      </div>
      {data && <footer className="border-t border-white/10 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-[11px] text-text-dim">核对记录一致性，不代表实验已独立验证。规则版本 {data.rules_version}</footer>}
    </section>
  </div>;
}
