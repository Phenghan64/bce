import { AlertTriangle, Check, ChevronRight, Copy, FlaskConical, Loader2, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  getUniProtSequence,
  searchUniProt,
  type UniProtCandidate,
} from '../services/marineAgentService';
import { inferStructureIntent } from '../utils/structureIntent';

export interface WorkflowLigand {
  name: string;
  smiles?: string;
  ccd_codes?: string[];
}

interface StructureWorkflowPanelProps {
  onClose: () => void;
  onStart: (accession: string, ligands: WorkflowLigand[]) => void | Promise<void>;
  busy?: boolean;
  embedded?: boolean;
}

type Step = 'target' | 'ligand' | 'predict';

const steps: Array<{ id: Step; title: string; caption: string }> = [
  { id: 'target', title: '确认目标', caption: 'UniProt / 序列' },
  { id: 'ligand', title: '选择配体', caption: 'SMILES / CCD' },
  { id: 'predict', title: '运行预测', caption: 'MSA → OpenFold3' },
];

export default function StructureWorkflowPanel({ onClose, onStart, busy = false, embedded = false }: StructureWorkflowPanelProps) {
  const selectionRequest = useRef(0);
  const [step, setStep] = useState<Step>('target');
  const [query, setQuery] = useState('');
  const [organism, setOrganism] = useState('');
  const [searching, setSearching] = useState(false);
  const [loadingSequence, setLoadingSequence] = useState(false);
  const [error, setError] = useState('');
  const [candidates, setCandidates] = useState<UniProtCandidate[]>([]);
  const [selected, setSelected] = useState<UniProtCandidate | null>(null);
  const [sequence, setSequence] = useState('');
  const [ligandName, setLigandName] = useState('');
  const [ligandSmiles, setLigandSmiles] = useState('');
  const [ligands, setLigands] = useState<WorkflowLigand[]>([]);
  const [searchTrace, setSearchTrace] = useState<{ terms: string[]; counts: number[] } | null>(null);
  const [copiedField, setCopiedField] = useState<'accession' | 'sequence' | null>(null);

  const intent = useMemo(() => inferStructureIntent(query), [query]);

  const selectedLabel = useMemo(() => {
    if (!selected) return '尚未选择目标';
    return `${selected.protein_name_zh || selected.protein_name || selected.entry_name || selected.accession} · ${selected.length || sequence.length || '--'} aa`;
  }, [selected, sequence.length]);

  const copyValue = async (value: string, field: 'accession' | 'sequence') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(current => current === field ? null : current), 1600);
    } catch {
      setError('复制失败，请手动选择文本复制。');
    }
  };

  const handleSearch = async () => {
    if (query.trim().length < 2) {
      setError('请输入至少 2 个字符的蛋白名称、功能词或 UniProt ID。');
      return;
    }
    setSearching(true);
    setError('');
    try {
      const terms = Array.from(new Set(intent.normalizedQueries.filter(Boolean))).slice(0, 3);
      const responses = await Promise.allSettled(terms.map(term => searchUniProt(term, organism.trim())));
      const merged = new Map<string, UniProtCandidate>();
      const counts: number[] = [];
      let firstError = '';
      responses.forEach(response => {
        if (response.status === 'fulfilled' && response.value.status === 'succeeded') {
          const rows = response.value.candidates || [];
          counts.push(rows.length);
          rows.forEach(candidate => merged.set(candidate.accession, candidate));
        } else if (response.status === 'fulfilled') {
          counts.push(0);
          firstError ||= response.value.reason || 'UniProt 查询失败';
        } else {
          counts.push(0);
          firstError ||= response.reason instanceof Error ? response.reason.message : 'UniProt 查询失败';
        }
      });
      const rows = [...merged.values()];
      setCandidates(rows);
      setSearchTrace({ terms, counts });
      if (!rows.length) setError(firstError || '没有找到候选记录。可以补充英文名称、物种、家族或 UniProt accession。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'UniProt 查询失败');
    } finally {
      setSearching(false);
    }
  };

  const selectCandidate = async (candidate: UniProtCandidate) => {
    const requestId = ++selectionRequest.current;
    setSelected(candidate);
    setSequence('');
    setLoadingSequence(true);
    setError('');
    try {
      const result = await getUniProtSequence(candidate.accession);
      if (requestId !== selectionRequest.current) return;
      if (result.status !== 'succeeded' || !result.sequence) throw new Error(result.reason || '序列获取失败');
      setSelected(current => current?.accession === candidate.accession ? { ...current, fragment: result.metadata?.fragment === true || current.fragment, length: result.sequence!.length } : current);
      setSequence(result.sequence);
    } catch (reason) {
      if (requestId !== selectionRequest.current) return;
      setSequence('');
      setError(reason instanceof Error ? reason.message : '序列获取失败');
    } finally {
      if (requestId === selectionRequest.current) setLoadingSequence(false);
    }
  };

  const addLigand = () => {
    const name = ligandName.trim() || `配体 ${ligands.length + 1}`;
    const smiles = ligandSmiles.trim();
    if (!smiles) {
      setError('请先输入配体 SMILES；CCD 配体接口可以在后续版本补充。');
      return;
    }
    setLigands(current => [...current, { name, smiles }]);
    setLigandName('');
    setLigandSmiles('');
    setError('');
  };

  const canContinue = Boolean(selected && sequence && !loadingSequence);
  const preflightChecks = useMemo(() => [
    { label: '已确认 UniProt 目标', detail: selected ? `${selected.accession} · ${selected.organism || '物种未注明'}` : '需要选择一个候选', ok: Boolean(selected) },
    { label: selected?.fragment ? '已获取片段序列' : '已获取条目序列', detail: sequence ? `${sequence.length} aa · UniProt FASTA` : '等待读取序列', ok: Boolean(sequence) },
    { label: '结构任务输入可追溯', detail: ligands.length ? `${ligands.length} 个手动确认配体` : '无配体，执行蛋白结构预测', ok: Boolean(selected && sequence) },
  ], [ligands.length, selected, sequence]);
  const handleNext = () => {
    setError('');
    if (step === 'target') {
      if (!canContinue) {
        setError('请先搜索并确认一个 UniProt 记录。');
        return;
      }
      setStep('ligand');
    } else if (step === 'ligand') {
      setStep('predict');
    }
  };

  return (
    <div className={embedded ? '@container flex min-h-0 min-w-0 flex-col bg-transparent text-slate-100' : '@container fixed inset-0 z-[70] flex min-h-screen flex-col bg-[#080a0e] text-slate-100'}>
      <header className={embedded ? 'hidden' : 'flex items-center gap-3 border-b border-white/10 bg-[#0d1016]/95 px-5 py-4 backdrop-blur-xl'}>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-300/25 bg-cyan-300/10 text-cyan-200"><FlaskConical size={18} /></div>
        <div className="min-w-0">
          <div className="flex items-center gap-2"><h1 className="truncate text-sm font-semibold tracking-wide">结构分析工作台</h1><span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-200">OpenFold3</span></div>
          <p className="mt-0.5 text-[11px] text-slate-500">AI 协助确认目标，手动控制每一步计算</p>
        </div>
        <button type="button" onClick={onClose} className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-cyan-300/40 hover:text-white"><X size={15} />返回对话</button>
      </header>

      <div className={embedded ? 'flex min-h-0 flex-col' : 'grid min-h-0 flex-1 lg:grid-cols-[260px_minmax(0,1fr)]'}>
        <aside className={embedded ? 'hidden' : 'border-b border-white/10 bg-[#0b0e13] px-5 py-6 lg:border-b-0 lg:border-r'}>
          <p className="text-[10px] uppercase tracking-[2px] text-slate-500">工作流</p>
          <div className="mt-5 space-y-2">
            {steps.map((item, index) => {
              const active = item.id === step;
              const complete = steps.findIndex(current => current.id === step) > index;
              return <button type="button" key={item.id} onClick={() => (complete || active) && setStep(item.id)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${active ? 'border-cyan-300/35 bg-cyan-300/10' : 'border-transparent hover:border-white/10 hover:bg-white/[0.03]'}`}>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs ${complete ? 'border-emerald-300/40 bg-emerald-300/10 text-emerald-200' : active ? 'border-cyan-300/40 bg-cyan-300/10 text-cyan-100' : 'border-white/15 text-slate-500'}`}>{complete ? <Check size={14} /> : index + 1}</span>
                <span><span className="block text-xs text-slate-100">{item.title}</span><span className="mt-0.5 block text-[10px] text-slate-500">{item.caption}</span></span>
              </button>;
            })}
          </div>
          <div className="mt-8 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-[11px] leading-5 text-slate-500"><ShieldCheck size={15} className="mb-2 text-emerald-200" />所有候选、序列、配体和参数都会写入任务记录。搜索结果需要人工确认后才会进入计算。</div>
        </aside>

        <main className={embedded ? 'min-h-0 overflow-y-auto px-0 py-1' : 'min-h-0 overflow-y-auto px-5 py-6 md:px-10'}>
          <div className="mx-auto max-w-4xl">
            {embedded && <div className="mb-3 flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">{steps.map((item, index) => { const active = item.id === step; const complete = steps.findIndex(current => current.id === step) > index; return <button type="button" key={item.id} onClick={() => (complete || active) && setStep(item.id)} className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[10px] ${active ? 'bg-cyan-300/15 text-cyan-100' : complete ? 'text-emerald-200' : 'text-slate-500'}`}><span className="shrink-0">{complete ? '✓' : index + 1}</span><span className="truncate">{item.title}</span></button>; })}</div>}
            {step === 'target' && <section>
              <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[2px] text-cyan-200/70">目标蛋白</p><h2 className="mt-1 text-lg font-semibold text-white">搜索并确认</h2><p className="mt-1 hidden max-w-2xl text-sm leading-6 text-slate-400 sm:block">输入名称、功能或 UniProt accession。</p></div><Sparkles className="text-cyan-200" size={18} /></div>
              {!embedded && <div className="mt-5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.05] p-4"><div className="flex items-start gap-3"><Sparkles size={16} className="mt-0.5 shrink-0 text-cyan-200" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-medium text-cyan-100">智能意图预解析</p><span className={`rounded-full px-2 py-0.5 text-[10px] ${intent.confidence === 'high' ? 'bg-emerald-300/10 text-emerald-200' : intent.confidence === 'medium' ? 'bg-amber-300/10 text-amber-200' : 'bg-white/10 text-slate-300'}`}>{intent.confidence === 'high' ? '高置信' : intent.confidence === 'medium' ? '中置信' : '待补充'}</span></div><p className="mt-1 text-sm text-white">{intent.title}</p><p className="mt-1 text-[11px] leading-5 text-slate-400">{intent.summary}</p>{intent.normalizedQueries.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{intent.normalizedQueries.map(term => <button type="button" key={term} onClick={() => setQuery(term)} className="rounded-full border border-cyan-300/20 bg-black/10 px-2.5 py-1 text-[10px] text-cyan-100 transition hover:border-cyan-300/50">检索词：{term}</button>)}</div>}{intent.ligandHints.map(hint => <p key={hint} className="mt-2 text-[10px] leading-4 text-amber-100/80">{hint}</p>)}</div></div></div>}
              <div className="mt-3 grid gap-2 sm:mt-4 @min-[640px]:grid-cols-[minmax(0,1fr)_180px_auto]"><input value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => event.key === 'Enter' && void handleSearch()} aria-label="蛋白名称、功能或 UniProt ID" placeholder="蛋白名称、功能或 UniProt ID" className="h-10 min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50" /><input value={organism} onChange={event => setOrganism(event.target.value)} aria-label="物种（可选）" placeholder="物种（可选）" className="h-10 min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm outline-none transition placeholder:text-slate-600 focus:border-cyan-300/50" /><button type="button" onClick={() => void handleSearch()} disabled={searching} className="flex h-10 items-center justify-center gap-2 rounded-lg bg-cyan-300 px-3 text-sm font-medium text-slate-950 transition hover:bg-cyan-200 disabled:opacity-50">{searching ? <Loader2 className="animate-spin" size={16} /> : <Search size={16} />}搜索</button></div>
              {searchTrace && <p className="mt-3 text-[10px] text-slate-500">已合并检索：{searchTrace.terms.map((term, index) => `${term}（${searchTrace.counts[index] || 0} 条）`).join(' · ')}</p>}
              {candidates.length > 0 && <div className="mt-5 space-y-2">{candidates.map(candidate => <button type="button" key={candidate.accession} onClick={() => void selectCandidate(candidate)} className={`w-full rounded-xl border p-4 text-left transition ${selected?.accession === candidate.accession ? 'border-cyan-300/45 bg-cyan-300/10' : 'border-white/10 bg-white/[0.025] hover:border-cyan-300/30'}`}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-sm font-medium text-slate-100">{candidate.protein_name_zh || candidate.protein_name || candidate.entry_name || candidate.accession}</p>{candidate.protein_name_zh && candidate.protein_name && <p className="mt-1 truncate text-[10px] text-slate-500">{candidate.protein_name}</p>}<p className="mt-1 text-[11px] text-slate-400">{candidate.accession} · {candidate.organism || '物种未注明'} · {candidate.length || '--'} aa{candidate.fragment && <span className="ml-2 rounded bg-amber-300/10 px-1.5 py-0.5 text-amber-200">片段</span>}</p></div><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] ${candidate.reviewed ? 'bg-emerald-300/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{candidate.reviewed ? 'Swiss-Prot' : 'TrEMBL'}</span></div></button>)}</div>}
              {selected && <div className="mt-5 rounded-xl border border-cyan-300/25 bg-cyan-300/[0.06] p-3 sm:p-4"><div className="flex items-center justify-between"><div><p className="text-xs font-medium text-cyan-100">已确认目标</p><p className="mt-1 text-sm text-white">{selectedLabel}</p></div>{loadingSequence ? <Loader2 className="animate-spin text-cyan-200" size={18} /> : <Check className="text-emerald-200" size={18} />}</div><div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2"><div className="min-w-0"><p className="text-[10px] uppercase tracking-wider text-slate-500">UniProt accession</p><p className="mt-0.5 truncate font-mono text-xs text-slate-200">{selected.accession}</p></div><button type="button" onClick={() => void copyValue(selected.accession, 'accession')} className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2 py-1.5 text-[10px] text-slate-300 hover:border-cyan-300/40 hover:text-cyan-100"><Copy size={12} />{copiedField === 'accession' ? '已复制' : '复制'}</button></div>{selected.fragment && <p className="mt-3 text-xs text-amber-200" role="note">UniProt 标注为片段，本次仅预测这 {selected.length || sequence.length} 个残基。</p>}{sequence && <div className="mt-3 rounded-lg border border-white/10 bg-black/20"><div className="flex items-center justify-between border-b border-white/10 px-3 py-2"><p className="text-[10px] uppercase tracking-wider text-slate-500">氨基酸序列 · {sequence.length} aa</p><button type="button" onClick={() => void copyValue(sequence, 'sequence')} className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1.5 text-[10px] text-slate-300 hover:border-cyan-300/40 hover:text-cyan-100"><Copy size={12} />{copiedField === 'sequence' ? '已复制' : '复制序列'}</button></div><pre className="max-h-36 overflow-auto p-3 text-[10px] leading-4 text-slate-400">{sequence}</pre></div>}</div>}
            </section>}

            {step === 'ligand' && <section><p className="text-[10px] uppercase tracking-[2px] text-cyan-200/70">配体</p><h2 className="mt-1 text-lg font-semibold text-white">选择配体</h2><p className="mt-1 hidden max-w-2xl text-sm leading-6 text-slate-400 sm:block">没有配体时也可以继续预测蛋白结构。</p><div className="mt-4 grid gap-2 sm:mt-6 @min-[640px]:grid-cols-[180px_minmax(0,1fr)_auto]"><input value={ligandName} onChange={event => setLigandName(event.target.value)} aria-label="配体名称" placeholder="配体名称" className="h-10 min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm outline-none placeholder:text-slate-600 focus:border-cyan-300/50" /><input value={ligandSmiles} onChange={event => setLigandSmiles(event.target.value)} aria-label="配体 SMILES" placeholder="SMILES，例如 CCO" className="h-10 min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm outline-none placeholder:text-slate-600 focus:border-cyan-300/50" /><button type="button" onClick={addLigand} className="h-10 rounded-lg border border-cyan-300/40 px-4 text-sm text-cyan-100 transition hover:bg-cyan-300/10">添加</button></div>{ligands.length > 0 && <div className="mt-4 space-y-2">{ligands.map((ligand, index) => <div key={`${ligand.name}-${index}`} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs"><span className="text-slate-100">{ligand.name}</span><code className="max-w-[55%] truncate text-[10px] text-slate-500">{ligand.smiles}</code><button type="button" onClick={() => setLigands(current => current.filter((_, itemIndex) => itemIndex !== index))} className="text-slate-500 hover:text-red-200">移除</button></div>)}</div>}{ligands.length === 0 && <div className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-500">未选择配体</div>}</section>}

            {step === 'predict' && <section><p className="text-[10px] uppercase tracking-[2px] text-cyan-200/70">STEP 03 · PREDICT</p><h2 className="mt-2 text-xl font-semibold text-white">确认并启动 OpenFold3</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">计算前先检查目标、序列和配体，确认后再提交任务。任务启动后可以在右侧时间线查看阶段进度。</p><div className="mt-7 grid gap-3 @min-[600px]:grid-cols-2"><div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><p className="text-[10px] uppercase tracking-wider text-slate-500">目标</p><p className="mt-2 text-sm text-white">{selectedLabel}</p><p className="mt-1 text-[11px] text-slate-500">序列长度 {sequence.length} aa · 来源 UniProt</p></div><div className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><p className="text-[10px] uppercase tracking-wider text-slate-500">计算设置</p><p className="mt-2 text-sm text-white">MSA 自动构建 · 无模板</p><p className="mt-1 text-[11px] text-slate-500">OpenFold3 · 1 个 diffusion sample · Apple MPS</p></div></div><div className="mt-5 space-y-2">{preflightChecks.map(check => <div key={check.label} className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.025] px-3 py-2.5"><span className="mt-0.5">{check.ok ? <Check size={15} className="text-emerald-200" /> : <AlertTriangle size={15} className="text-amber-200" />}</span><div><p className="text-xs text-slate-200">{check.label}</p><p className="mt-0.5 text-[10px] text-slate-500">{check.detail}</p></div></div>)}</div><div className="mt-5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.05] p-4 text-xs leading-5 text-slate-300"><p className="font-medium text-cyan-100">即将执行</p><p className="mt-1">获取序列 → MSA → OpenFold3 预测 → 质量闸门 → 结构查看产物</p><p className="mt-2 text-[11px] text-slate-500">结构置信度只支持结构审查，不等同于酶活、亲和力或工业性能。</p></div></section>}

            {error && <div className="mt-4 rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">{error}</div>}
            <div className="sticky bottom-0 z-10 -mx-0 mt-6 flex items-center justify-between border-t border-white/10 bg-[#121518]/95 py-3 backdrop-blur sm:static sm:mt-8 sm:bg-transparent sm:pt-5"><button type="button" onClick={() => step === 'target' ? onClose() : setStep(step === 'predict' ? 'ligand' : 'target')} className="rounded-lg border border-white/10 px-4 py-2.5 text-xs text-slate-300 transition hover:border-white/25">{step === 'target' ? '取消' : '上一步'}</button>{step === 'predict' ? <button type="button" disabled={busy || loadingSequence || !canContinue} onClick={() => selected && void onStart(selected.accession, ligands)} className="flex items-center gap-2 rounded-lg bg-cyan-300 px-5 py-2.5 text-xs font-medium text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <Loader2 className="animate-spin" size={15} /> : <FlaskConical size={15} />}启动预测</button> : <button type="button" onClick={handleNext} className="flex items-center gap-2 rounded-lg bg-cyan-300 px-5 py-2.5 text-xs font-medium text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed">下一步 <ChevronRight size={15} /></button>}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
