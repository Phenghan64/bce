import { useEffect, useRef, useState } from 'react';
import type {DesignSubmit} from './DesignJobs';
import {loadViewer, type Viewer} from '../services/rfd3Viewer';

type Site = { key:string; chain:string; resi:number; resn:string; ligand:boolean; atoms:string[] };
const example = 'M0255_1mg5.pdb';
const initial: Record<string,string[]> = {A108:['ND2','CG'],A139:['OG','CB','CA'],A152:['OH','CZ'],A156:['NZ','CE','CD'],ACT:['OXT'],NAI:[]};
function parseSites(data:string) {
  const sites = new Map<string,Site>();
  if (/^MODEL /m.test(data) && (data.match(/^MODEL /gm) || []).length > 1) throw Error('请选择单个结构模型后导入。');
  for (const line of data.split(/\r?\n/)) {
    if (!/^(ATOM  |HETATM)/.test(line)) continue;
    const resn=line.slice(17,20).trim(), chain=line.slice(21,22).trim(), resi=Number(line.slice(22,26));
    if (['HOH','WAT','ORI'].includes(resn)) continue;
    const ligand=line.startsWith('HETATM'), key=ligand ? resn : chain+resi;
    if (!/^[A-Za-z]$/.test(chain) || resi < 1 || !Number.isInteger(resi) || line.slice(26,27).trim() || line.slice(16,17).trim()) throw Error('此编辑器需要单字母链、正整数编号且无替代构象的 PDB。');
    const site=sites.get(key) ?? {key,chain,resi,resn,ligand,atoms:[]};
    if(site.chain!==chain || site.resi!==resi || site.resn!==resn) throw Error('有重名配体或重叠编号，请提供只含所需实例的参考结构。');
    site.atoms.push(line.slice(12,16).trim()); sites.set(key,site);
  }
  if (![...sites.values()].some(s=>!s.ligand)) throw Error('文件中没有可选的蛋白残基。');
  return [...sites.values()];
}
type Source={name:string;data:string;sites:Site[]};
const field='rounded-lg border border-white/15 bg-bg-base px-3 py-2 text-sm text-text-main';
export default function Rfd3Motif({expanded,onRun,canRun}:{expanded:boolean;onRun?:DesignSubmit;canRun:boolean}) {
  const [source,setSource]=useState<Source>(), [fixed,setFixed]=useState<Record<string,string[]>>(initial);
  const [active,setActive]=useState('A108'), [length,setLength]=useState('180-200'), [error,setError]=useState(''), [visualError,setVisualError]=useState('');
  const [query,setQuery]=useState(''); const revision=useRef(0);
  const host=useRef<HTMLDivElement>(null), viewer=useRef<Viewer | undefined>(undefined);
  const [ready,setReady]=useState(0);
  async function open(file?:File) {
    const id=++revision.current;
    try {
      const data=file ? await file.text() : await fetch(import.meta.env.BASE_URL+'rfd3-examples/'+example).then(r=>{if(!r.ok)throw Error('示例读取失败');return r.text()});
      const sites=parseSites(data); if(id!==revision.current)return;
      setSource({name:file?.name??example,data,sites});setFixed(file?{}:initial);setActive(sites[0].key);setQuery('');setError('');
    } catch(e){if(id===revision.current)setError(String(e));}
  }
  useEffect(()=>{void open();return ()=>{revision.current++}},[]);
  useEffect(()=>{
    if(!source)return;
    let live=true;const el=host.current!;let observer:ResizeObserver|undefined;
    setVisualError('');
    loadViewer().then(mol=>{
      if(!live)return;
      const v=mol.createViewer(el,{backgroundColor:'#142232'});viewer.current=v;
      const model=v.addModel(source.data,'pdb');if(!model.selectedAtoms({}).length)throw Error('无可视原子');
      v.zoomTo();v.render();observer=new ResizeObserver(()=>{v.resize();v.render()});observer.observe(el);setReady(n=>n+1);
    }).catch(e=>{if(live)setVisualError(String(e))});
    return ()=>{live=false;observer?.disconnect();viewer.current?.clear();viewer.current=undefined;el.replaceChildren()};
  },[source]);
  useEffect(()=>{
    const v=viewer.current;if(!v||!source)return;
    v.setStyle({}, {cartoon:{color:'#8997ab'},line:{color:'#8997ab'}});
    for(const site of source.sites){
      const sel={chain:site.chain,resi:site.resi,resn:site.resn};
      const atoms=fixed[site.key];
      if(atoms || site.key===active) v.setStyle(sel,{stick:{radius:.15,color:site.ligand?'#60c7ef':'#bac9d5'}});
      if(atoms?.length)v.setStyle({...sel,atom:atoms},{stick:{radius:.22,color:'#ffc15e'},sphere:{scale:.27,color:'#ffc15e'}});
    }
    v.setStyle({resn:'ORI'},{});v.render();
  },[source,active,fixed,ready]);
  const site=source?.sites.find(s=>s.key===active);
  const included=(source?.sites??[]).filter(s=>fixed[s.key]!==undefined);
  const motif=included.filter(s=>!s.ligand), ligands=included.filter(s=>s.ligand);
  const spec={design:{input:source?.name,length,unindex:motif.map(s=>s.key).join(','),...(ligands.length?{ligand:ligands.map(s=>s.key).join(','),allow_ligand_on_existing_chain:true}:{}),select_fixed_atoms:Object.fromEntries(included.map(s=>[s.key,fixed[s.key].join(',')]))}};
  const limits=length.split('-').map(Number);
  const validLength=/^[1-9]\d*(-[1-9]\d*)?$/.test(length)&&limits.every(Number.isSafeInteger)&&(limits[1]??limits[0])>=limits[0]&&limits[0]>=motif.length;
  const valid=validLength && motif.length>0;
  function toggle(atom:string){if(!site)return;const old=fixed[site.key]??[],next=old.includes(atom)?old.filter(a=>a!==atom):[...old,atom];const updated={...fixed,[site.key]:next};if(!next.length&&!site.ligand)delete updated[site.key];setFixed(updated)}
  return <div className={expanded?'grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(270px,1fr)]':'grid gap-4'}>
    <section className="min-w-0 space-y-3"><div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="min-w-0 break-all text-sm font-medium">输入结构 · {source?.name ?? '载入中…'}</h3>
        <p aria-live="polite" aria-atomic="true" className="text-xs text-cyan-200">计划输出 · {validLength ? length.replace('-', '–')+' 残基' : '待填写有效长度'}</p>
      </div>
      <div className="relative overflow-hidden rounded-xl border border-white/15" style={{height:expanded?350:235}}><div className="absolute inset-0" ref={host}/>{visualError&&<p role="alert" className="absolute inset-x-2 top-2">{visualError}</p>}</div>
      <p className="text-xs text-text-dim"><span className="text-amber-300">● 固定原子</span>　<span className="text-sky-300">● 配体环境</span>　拖动旋转</p>
      <div className="flex flex-wrap items-center gap-3 text-xs"><label className="cursor-pointer rounded border border-white/20 px-2 py-1">导入 PDB<input className="sr-only" type="file" accept=".pdb" onChange={e=>{const file=e.target.files?.[0];if(file)void open(file);e.target.value=''}}/></label><button type="button" onClick={()=>void open()}>载入官方示例</button></div>
      <a className="text-xs text-cyan-200" href={import.meta.env.BASE_URL+'rfd3-examples/'+example} download>下载示例参考 PDB</a>
      {error&&<p role="alert">{error}</p>}
    </section>
    <section className="min-w-0 space-y-3"><h3 className="font-medium">基序约束</h3>
      <label className="block text-xs">输出长度范围 <input className={field+' w-full'} value={length} onChange={e=>setLength(e.target.value)}/></label>
      <label className="block text-xs">筛选链、残基或配体<input className={field+' w-full'} value={query} placeholder="如 A108 或 NAI" onChange={e=>setQuery(e.target.value)}/></label>
      <div className="flex max-h-32 flex-wrap gap-1 overflow-auto">{source?.sites.filter(s=>(s.key+' '+s.resn).toLowerCase().includes(query.toLowerCase())).map(s=><button type="button" key={s.key} aria-pressed={active===s.key} className={'rounded border px-2 py-1 text-xs '+(active===s.key?'border-cyan-300 text-cyan-200':'border-white/15')} onClick={()=>setActive(s.key)}>{s.key} {s.ligand?'':s.resn}</button>)}</div>
      {site&&<fieldset><legend className="text-xs">{site.key} · 固定原子</legend>{site.ligand&&<label className="mt-1 block text-xs"><input type="checkbox" checked={fixed[site.key]!==undefined} onChange={()=>{const next={...fixed};if(next[site.key])delete next[site.key];else next[site.key]=[];setFixed(next)}}/> 纳入配体环境</label>}
      <div className="mt-2 flex flex-wrap gap-2">{site.atoms.map(a=><label key={a} className="text-xs"><input type="checkbox" checked={fixed[site.key]?.includes(a)??false} onChange={()=>toggle(a)}/> {a}</label>)}</div></fieldset>}
      <p className="text-xs text-text-dim">{motif.length} 个基序残基 · {ligands.length} 个配体 · {Object.values(fixed).flat().length} 个固定原子</p>
      <details><summary className="cursor-pointer text-xs">查看 RFD3 输入规范</summary><pre className="overflow-auto text-xs">{JSON.stringify(spec,null,2)}</pre></details>
      {!valid&&<p role="alert" className="text-xs text-amber-200">请固定至少一个蛋白原子，并填写有效的长度范围。</p>}
      <button disabled={!valid||!source} className="rounded-lg bg-cyan-200 px-3 py-2 text-sm text-slate-950 disabled:opacity-40" onClick={()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(spec,null,2)],{type:'application/json'}));a.href=url;a.download='motif-design.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>导出约束 JSON</button>
      {onRun && <button className="ml-2 rounded-lg bg-cyan-200 px-3 py-2 text-sm text-slate-950 disabled:opacity-40" disabled={!source||!valid||!canRun} onClick={()=>onRun(spec.design,source?.data)}>运行 RFD3</button>}
    </section>
  </div>;
}
