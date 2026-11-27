import { useEffect, useRef, useState } from 'react';
import type {DesignSubmit} from './DesignJobs';
import { Download } from 'lucide-react';

import Rfd3Motif from './Rfd3Motif';

import {loadViewer, type Viewer} from '../services/rfd3Viewer';

export default function Rfd3Workspace({ expanded,onRun,canRun }: { expanded: boolean;onRun?:DesignSubmit;canRun:boolean }) {
  const [mode,setMode]=useState<'motif'|'free'>('motif');
  const [cyclic, setCyclic] = useState(false);
  const [length, setLength] = useState('32');
  const [sample, setSample] = useState('foundry-cyclic12/backbone.cif');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const valid = /^\d+$/.test(length) && Number.isSafeInteger(Number(length)) && Number(length) > 0;
  const spec = { design: { length, ...(cyclic ? { cyclic_chains: ['A'] } : {}) } };
  useEffect(() => {
    if(mode!=='free') return;
    const controller = new AbortController();
    const element = host.current!;
    let viewer: Viewer | undefined;
    const observer = new ResizeObserver(() => viewer?.resize());
    setError(''); setLoaded(false);
    Promise.all([loadViewer(), fetch(import.meta.env.BASE_URL + sample, { signal: controller.signal }).then(r => {
      if (!r.ok) throw Error('结构文件读取失败'); return r.text();
    })]).then(([mol, content]) => {
      if (controller.signal.aborted) return;
      viewer = mol.createViewer(element, { backgroundColor: '#101b24' });
      const model = viewer.addModel(content, 'cif');
      if (!model.selectedAtoms({}).length) throw Error('结构文件没有可显示的原子');
      viewer.setStyle({}, { stick: { radius: 0.16, colorscheme: 'cyanCarbon' } });
      viewer.zoomTo(); viewer.render(); observer.observe(element); setLoaded(true);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => { controller.abort(); observer.disconnect(); viewer?.clear(); element.replaceChildren(); };
  }, [sample,mode]);
  const field = 'w-full rounded-lg border border-white/15 bg-bg-base px-3 py-2 text-sm text-text-main';
  return <><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">骨架设计</h2><label className="flex items-center gap-2 text-xs">设计任务<select className={field} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="motif">功能基序支架设计</option><option value="free">无约束骨架与环肽</option></select></label></div>
    <div hidden={mode!=='motif'}><Rfd3Motif expanded={expanded} onRun={onRun} canRun={canRun}/></div>{mode==='free'&&<div className={expanded ? 'grid gap-6 lg:grid-cols-[minmax(260px,360px)_1fr]' : 'grid gap-5'}>
    <section className="space-y-4"><h2 className="text-lg font-semibold">生成骨架</h2>
      <label className="block space-y-2 text-xs text-text-dim"><span>单链拓扑</span><select className={field} value={cyclic ? 'cyclic' : 'linear'} onChange={e => setCyclic(e.target.value === 'cyclic')}><option value="linear">线性链</option><option value="cyclic">首尾环化 · 链 A</option></select></label>
      <label className="block space-y-2 text-xs text-text-dim"><span>链长（残基）</span><input className={field} type="number" min="1" step="1" value={length} aria-invalid={!valid} onChange={e => setLength(e.target.value)}/></label>
      {!valid && <p role="alert" className="text-xs text-amber-200">请输入正整数残基数。</p>}
      <details className="text-xs text-text-dim"><summary className="cursor-pointer">查看 RFD3 输入 JSON</summary><pre className="mt-2 overflow-auto">{JSON.stringify(spec, null, 2)}</pre></details>
      <button disabled={!valid} className="flex items-center gap-2 rounded-lg bg-cyan-200 px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-40" onClick={() => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a'); a.href = url; a.download = 'rfd3-input.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}><Download size={15}/>导出设计输入</button>
      {onRun ? <button disabled={!canRun||!valid} className="rounded-lg bg-cyan-200 px-3 py-2 text-sm text-slate-950 disabled:opacity-40" onClick={()=>onRun(spec.design)}>运行 RFD3</button> : <p className="text-xs text-text-dim">当前环境仅支持输入预览。</p>}
    </section>
    <section className="space-y-3"><label className="block space-y-2 text-xs text-text-dim"><span>已计算的设计骨架</span><select className={field} value={sample} onChange={e => setSample(e.target.value)}><option value="foundry-cyclic12/backbone.cif">12 残基环肽 · RFD3</option><option value="foundry-design/structure.cif">10 残基环肽 · RFD3</option></select></label>
      <div className="relative overflow-hidden rounded-xl border border-white/10" style={{ height: expanded ? 420 : 240 }}><div className="absolute inset-0" ref={host}/>{!loaded && <span role="status" className="absolute left-3 top-3 text-xs">{error || '加载结构…'}</span>}</div>
      <div className="flex justify-between text-xs text-text-dim"><span>拖动旋转 · 滚轮缩放</span><a className="text-cyan-200" download href={import.meta.env.BASE_URL + sample}>下载 mmCIF</a></div>
    </section>
  </div>}</>;
}
