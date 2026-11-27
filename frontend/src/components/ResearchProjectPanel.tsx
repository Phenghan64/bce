import { useEffect, useRef, useState } from 'react';
import CandidatePanel from './CandidatePanel';
import { FolderOpen, Plus, X } from 'lucide-react';
import { researchProjects, type ProjectBrief, type ProjectDetail, type ResearchProject } from '../services/marineAgentService';
import { executionLabel } from '../services/agentExecution';

const empty: ProjectBrief = {name: '', objective: '', constraints: '', hypotheses: ''};
interface Props {
  current: ResearchProject | null;
  conversationId: string | null;
  busy: boolean;
  onClose: () => void;
  onLinked: (project: ResearchProject | null) => void;
  onConversation: (id: string) => void;
}

export default function ResearchProjectPanel({current, conversationId, busy, onClose, onLinked, onConversation}: Props) {
  const [tab,setTab] = useState<'project' | 'candidates'>('project');
  const [projects, setProjects] = useState<ResearchProject[]>([]);
  const [selected, setSelected] = useState<ResearchProject | null>(current);
  const [brief, setBrief] = useState<ProjectBrief>(current || empty);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const request = useRef(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    let active = true;
    researchProjects.list().then(r => {if (active) setProjects(r.projects);}).catch(e => {if (active) setError(e.message);});
    if (current) void select(current.id);
    return () => {active = false; request.current++; previous?.focus();};
  }, []);
  const select = async (id: string) => {
    const token = ++request.current; setError(''); setSaved(''); setDetail(null);
    if (!id) {setTab('project');setSelected(null); setBrief(empty); return;}
    setPending(true);
    try {
      const result = await researchProjects.get(id);
      if (token !== request.current) return;
      setSelected(result.project); setBrief(result.project); setDetail(result);
    } catch (e) {if (token === request.current) setError((e as Error).message);}
    finally {if (token === request.current) setPending(false);}
  };
  const save = async () => {
    setPending(true); setError(''); setSaved('');
    const value: ProjectBrief = {name: brief.name, objective: brief.objective, constraints: brief.constraints, hypotheses: brief.hypotheses};
    try {
      const result = selected ? await researchProjects.update(selected, value) : await researchProjects.create(value);
      setSelected(result); setBrief(result);
      setProjects(items => [result, ...items.filter(item => item.id !== result.id)]);
      setSaved('已保存');
      if (current?.id === result.id) onLinked(result);
    } catch (e) {setError((e as Error).message);}
    finally {setPending(false);}
  };
  const link = async () => {
    if (!selected || !conversationId) return;
    setPending(true); setError('');
    try {const result = await researchProjects.link(conversationId, selected.id, current?.id || null); onLinked(result.project); onClose();}
    catch (e) {setError((e as Error).message);}
    finally {setPending(false);}
  };
  const start = async () => {
    if (!selected) return;
    setPending(true); setError('');
    try {const result = await researchProjects.newConversation(selected.id); onConversation(result.conversation_id); onClose();}
    catch (e) {setError((e as Error).message);}
    finally {setPending(false);}
  };
  const dirty = selected && (['name','objective','constraints','hypotheses'] as const).some(key => brief[key] !== selected[key]);
  const disabled = pending || busy;
  return <div className="fixed inset-0 z-[80] flex justify-end bg-black/50 backdrop-blur-sm" onClick={e => {if (e.target === e.currentTarget && !pending) onClose();}}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby="project-title" className="flex h-dvh w-full max-w-lg flex-col border-l border-white/10 bg-[#121315] shadow-2xl" onKeyDown={e => {
      if (e.key === 'Escape' && !pending) onClose();
      if (e.key !== 'Tab') return;
      const items = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {e.preventDefault(); last.focus();}
      if (!e.shiftKey && document.activeElement === last) {e.preventDefault(); first.focus();}
    }}>
      <header className="flex items-center gap-2 border-b border-white/10 px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <FolderOpen size={18} className="text-primary"/><h2 id="project-title" className="flex-1 text-sm">研究项目</h2>
        <button ref={closeButton} onClick={onClose} disabled={pending} aria-label="关闭研究项目" className="rounded-lg p-2 hover:bg-white/5"><X size={18}/></button>
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        <div className="flex gap-2">
          <select aria-label="选择研究项目" disabled={pending} value={selected?.id || ''} onChange={e => void select(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#1c1e22] p-2 text-sm">
            <option value="">新建项目</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button aria-label="新建研究项目" disabled={pending} onClick={() => void select('')} className="rounded-lg border border-white/15 p-2"><Plus size={18}/></button>
        </div>
        <div className="flex gap-2 border-b border-white/10 pb-3" role="tablist" aria-label="项目内容"><button role="tab" aria-selected={tab==='project'} onClick={()=>setTab('project')} className={`rounded-lg px-3 py-2 text-xs ${tab==='project'?'bg-primary/10 text-primary':'text-text-dim'}`}>项目</button><button role="tab" aria-selected={tab==='candidates'} disabled={!selected || pending || !!dirty} onClick={()=>setTab('candidates')} className={`rounded-lg px-3 py-2 text-xs disabled:opacity-40 ${tab==='candidates'?'bg-primary/10 text-primary':'text-text-dim'}`}>候选</button></div>
        {tab==='candidates' && selected && <CandidatePanel key={selected.id} projectId={selected.id} tasks={detail?.recent_tasks || []}/>}
        {tab==='project' && <>
        <form onSubmit={e => {e.preventDefault(); void save();}} className="space-y-4">
          <label className="block text-xs text-text-dim">项目名称<input required maxLength={100} disabled={pending} value={brief.name} onChange={e => {setBrief({...brief,name:e.target.value});setSaved('');}} className="mt-2 w-full rounded-lg border border-white/15 bg-white/[.03] p-2.5 text-sm text-text-main"/></label>
          {([['objective','研究目标'],['constraints','条件与约束'],['hypotheses','待验证假设']] as const).map(([key,label]) => <label key={key} className="block text-xs text-text-dim">{label}<textarea rows={key === 'objective' ? 3 : 2} maxLength={2000} disabled={pending} value={brief[key]} onChange={e => {setBrief({...brief,[key]:e.target.value});setSaved('');}} className="mt-2 w-full resize-y rounded-lg border border-white/15 bg-white/[.03] p-2.5 text-sm text-text-main"/></label>)}
          <div className="flex items-center gap-3"><button type="submit" disabled={pending || !brief.name.trim()} className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm text-primary disabled:opacity-40">{pending ? '处理中…' : '保存'}</button><span role="status" className="text-xs text-emerald-300">{saved}</span>{selected && <span className="ml-auto text-xs text-text-dim">版本 {selected.revision}</span>}</div>
        </form>
        {error && <p role="alert" className="break-words text-sm text-red-300">{error}</p>}
        {detail && detail.conversations.length > 0 && <div className="border-t border-white/10 pt-4"><h3 className="mb-2 text-xs text-text-dim">项目对话</h3><div className="space-y-1">{detail.conversations.map(c => <button key={c.id} disabled={disabled} onClick={() => {onConversation(c.id);onClose();}} className="block w-full truncate rounded-lg px-2 py-2 text-left text-sm hover:bg-white/5 disabled:opacity-40">{c.title}</button>)}</div></div>}
        {detail && detail.recent_tasks.length > 0 && <div className="border-t border-white/10 pt-4"><h3 className="mb-2 text-xs text-text-dim">最近任务</h3>{detail.recent_tasks.map(t => <button key={t.id} disabled={disabled} onClick={() => {onConversation(t.conversation_id);onClose();}} className="flex w-full items-start gap-2 rounded-lg p-2 text-left text-xs hover:bg-white/5 disabled:opacity-40"><span className="min-w-0 flex-1 break-words">{t.request}</span><span className="shrink-0 text-text-dim">{executionLabel(t.status)}</span></button>)}{detail.older_tasks_omitted && <p className="mt-2 text-xs text-text-dim">更多任务可在项目对话中查看</p>}</div>}
        </>}
      </div>
      <footer className="flex flex-wrap gap-2 border-t border-white/10 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button disabled={disabled || !selected || !!dirty} onClick={() => void start()} className="flex-1 rounded-lg bg-primary/15 px-4 py-2.5 text-sm text-primary disabled:opacity-40">在项目中开始对话</button>
        {conversationId && <button disabled={disabled || !selected || !!dirty || current?.id === selected.id} onClick={() => void link()} className="rounded-lg border border-white/15 px-4 py-2.5 text-sm disabled:opacity-40">关联当前对话</button>}
      </footer>
    </section>
  </div>;
}
