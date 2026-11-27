import { useEffect, useRef, useState } from 'react';
import Rfd3Workspace from './Rfd3Workspace';
import { loadViewer, type Viewer } from '../services/rfd3Viewer';

type Ligand={chain:string;number:number;name:string;atoms:number};
type Model='protein_mpnn'|'ligand_mpnn';
type Job={id:string;kind:'rfd3'|'mpnn'|'upload';created:number;status:'queued'|'running'|'done'|'failed';error?:string;
  request:{name?:string;parent?:string;model?:Model;spec?:{length:string}};result?:{chains:Record<string,string[]>;fixed:string[];ligands:Ligand[];sequences?:{seed:number;sequence:string}[]}};
export type DesignSubmit=(spec:object,reference?:string)=>void;
export const publishedDesign=location.origin==='https://bce.dohoo.chat' && location.pathname.startsWith('/marine-agent/');
export const localDesign=publishedDesign || location.hostname==='127.0.0.1' && location.pathname.endsWith('/rfd3-preview.html');
export const designSessionKey='marine-design-session';
export function newDesignSession(){const id='design-'+crypto.randomUUID();sessionStorage.setItem(designSessionKey,id);return id}
const statusText={done:'已完成',queued:'排队中',running:'运行中',failed:'失败'};
const action='rounded-lg border border-cyan-200/40 px-3 py-2 text-xs text-cyan-200 disabled:opacity-40';
function Backbone({url}:{url:string}){
 const ref=useRef<HTMLDivElement>(null);const [error,setError]=useState('');
 useEffect(()=>{let active=true;let v:Viewer|undefined;const el=ref.current!;setError('');
 const obs=new ResizeObserver(()=>{v?.resize();v?.render()});
 Promise.all([loadViewer(),fetch(url).then(r=>{if(!r.ok)throw Error('结构读取失败');return r.text()})]).then(([mol,data])=>{
 if(!active)return;v=mol.createViewer(el,{backgroundColor:'#132133'});const m=v.addModel(data,'cif');if(!m.selectedAtoms({}).length)throw Error('结构中没有原子');
 v.setStyle({},{cartoon:{color:'#70c9df'},stick:{radius:.1,colorscheme:'cyanCarbon'}});v.zoomTo();v.render();obs.observe(el);
 }).catch(e=>{if(active)setError(String(e))});return()=>{active=false;obs.disconnect();v?.clear();el.replaceChildren()}},[url]);
 return <div><div ref={ref} className="relative h-64 rounded-xl overflow-hidden"/>{error&&<p role="alert">{error}</p>}</div>
}
export default function DesignJobs({tool,onMode,session,expanded,onSummary}:{tool:string;onMode:()=>void;session:string;expanded:boolean;onSummary:(jobs:Job[])=>void}){
 const [jobs,setJobs]=useState<Job[]>([]),[parent,setParent]=useState(''),[model,setModel]=useState<Model>('protein_mpnn');
 const [scope,setScope]=useState<'chain'|'sites'>('chain'),[sites,setSites]=useState<string[]>([]);
 function resetScope(){setScope('chain');setSites([])}
 const [chain,setChain]=useState(''),[lig,setLig]=useState(''),[count,setCount]=useState(2),[temp,setTemp]=useState(.2);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[online,setOnline]=useState(false),[view,setView]=useState('');
 const base=(publishedDesign?'/marine-agent/design-api/':'/design-api/')+encodeURIComponent(session);const summary=useRef(onSummary);summary.current=onSummary;
 const reload=useRef<()=>void>(()=>{});
 useEffect(()=>{if(!localDesign)return;let alive=true,timer=0,epoch=0;
 async function load(){const seq=++epoch;clearTimeout(timer);try{const r=await fetch(base,{cache:'no-store'});if(!r.ok)throw Error('任务记录读取失败');const rows=await r.json() as Job[];
 if(!alive||seq!==epoch)return;setJobs(rows);setOnline(true);summary.current(rows);
 }catch{if(alive&&seq===epoch)setOnline(false)}finally{if(alive&&seq===epoch)timer=window.setTimeout(load,2500)}}
 reload.current=load;void load();return()=>{alive=false;clearTimeout(timer)}},[base]);
 async function submit(input:object){if(busy)return;setBusy(true);setError('');
 try{const r=await fetch(base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,seed:crypto.getRandomValues(new Uint32Array(1))[0]%1000000000})});const data=await r.json();if(!r.ok)throw Error(data.error||'提交失败');if(data.kind==='upload'){resetScope();setJobs(old=>[data,...old.filter(j=>j.id!==data.id)]);setParent(data.id);setChain('');setLig('')}reload.current()}
 catch(e){setError(String(e))}finally{setBusy(false)}}
 const start:DesignSubmit=(spec,reference)=>void submit({kind:'rfd3',spec,reference});
 const bones=jobs.filter(j=>j.kind!=='mpnn'&&j.status==='done'),source=bones.find(j=>j.id===parent)??bones[0],result=source?.result;
 const chains=Object.keys(result?.chains??{}),actualChain=chains.includes(chain)?chain:chains[0];
 const actualLig=result?.ligands.find(x=>[x.chain,x.number,x.name].join('/')===lig);
 const residues=result?.chains[actualChain]??[];
 const permitted=residues.filter(r=>!result?.fixed.includes(r));
 const designed=scope==='chain'?permitted:permitted.filter(r=>sites.includes(r));
 function handoff(j:Job,m:Model){resetScope();setParent(j.id);setChain(Object.keys(j.result!.chains)[0]);setLig('');setModel(m);onMode()}
 const visible=jobs.filter(j=>tool==='MPNN'?j.kind==='mpnn':j.kind==='rfd3');
 return <><div hidden={tool!=='RFD3'}><Rfd3Workspace expanded={expanded} onRun={localDesign?start:undefined} canRun={online&&!busy}/></div>
 {tool==='MPNN'&&<section className="space-y-4 text-sm"><h2 className="text-lg font-semibold">序列设计</h2>
 <label className="block">导入自己的三维结构 <input type="file" accept=".pdb,.cif,.mmcif" disabled={!online||busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{await submit({kind:'upload',name:file.name,reference:await file.text()})}catch(err){setError(String(err))}}}/></label>
 <label className="block">来源骨架 <select value={source?.id??''} onChange={e=>{resetScope();setParent(e.target.value);setChain('');setLig('')}}><option value="" disabled>选择本次会话的骨架</option>{bones.map(j=><option key={j.id} value={j.id}>{j.request.name??j.id.slice(0,8)} · {Object.values(j.result!.chains).flat().length} 残基</option>)}</select></label>
 <label className="block">设计模型 <select value={model} onChange={e=>setModel(e.target.value as Model)}><option value="protein_mpnn">ProteinMPNN</option><option value="ligand_mpnn">LigandMPNN</option></select></label>
 {result&&<><label>设计链 <select value={actualChain} onChange={e=>{resetScope();setChain(e.target.value)}}>{chains.map(c=><option key={c}>{c}</option>)}</select></label><p>保留基序位点 · {result.fixed.join('、')||'无'}</p></>}
 {source&&result&&<div className={expanded?'grid gap-4 lg:grid-cols-2':'grid gap-3'}>
 <div><h3 className="mb-2 text-sm font-medium">输入骨架 · {source.id.slice(0,8)}</h3><Backbone url={base+'/'+source.id+'/backbone.cif'}/></div>
 <fieldset className="space-y-3"><legend className="font-medium">设计范围</legend>
 <label className="flex items-center gap-2"><input type="radio" checked={scope==='chain'} onChange={()=>setScope('chain')}/>整条链的可变位点</label>
 <label className="flex items-center gap-2"><input type="radio" checked={scope==='sites'} onChange={()=>setScope('sites')}/>只重新设计所选位点</label>
 {scope==='sites'&&<div className="flex max-h-44 flex-wrap gap-1 overflow-auto">{residues.map(r=><button type="button" key={r} disabled={result.fixed.includes(r)} title={result.fixed.includes(r)?'RFD3 固定基序':r} aria-pressed={sites.includes(r)} onClick={()=>setSites(old=>old.includes(r)?old.filter(x=>x!==r):[...old,r])} className={'rounded border px-2 py-1 text-xs disabled:opacity-40 '+(sites.includes(r)?'bg-cyan-200 text-slate-950':'border-white/20')}>{r}</button>)}</div>}
 <p className="text-xs text-text-dim">设计 {designed.length} 个位点 · 保留链内其余 {residues.length-designed.length} 个位点</p>
 </fieldset></div>}
 {model==='ligand_mpnn'&&<label className="block">配体实例 <select value={actualLig?lig:''} onChange={e=>setLig(e.target.value)}><option value="">请选择结构中的配体</option>{result?.ligands.map(x=>{const id=[x.chain,x.number,x.name].join('/');return <option key={id} value={id}>{id} · {x.atoms} 原子</option>})}</select></label>}
 <label className="block">候选数 <input type="number" min={1} max={16} value={count} onChange={e=>setCount(Number(e.target.value))}/></label>
 <label className="block">采样温度 <input type="number" min=".01" max="1" step=".01" value={temp} onChange={e=>setTemp(Number(e.target.value))}/></label>
 <button className={action} disabled={!online||busy||!source||!actualChain||!designed.length||(model==='ligand_mpnn'&&!actualLig)||!Number.isInteger(count)||count<1||count>16||temp<=0||temp>1} onClick={()=>void submit({kind:'mpnn',parent:source.id,model,count,temperature:temp,chain:actualChain,designed:scope==='sites'?designed:undefined,ligand:actualLig})}>运行 {model==='ligand_mpnn'?'LigandMPNN':'ProteinMPNN'}</button>
 </section>}
 {error&&<p role="alert" className="text-red-200">{error}</p>}
 {localDesign&&tool!=='OpenFold3'&&<section className="mt-5 space-y-3"><h3>本次 Session 的任务</h3>{!online&&<p>正在连接本机执行器…</p>}{online&&!visible.length&&<p className="text-xs text-text-dim">暂无任务</p>}
 {visible.map(j=><article key={j.id} className="space-y-2 rounded-xl border border-white/15 p-3 text-sm"><strong>{j.request.model??'RFD3'} · {j.id.slice(0,8)}</strong>　{statusText[j.status]}
 {j.error&&<p role="alert">{j.error}</p>}
 {j.kind==='rfd3'&&j.result&&<><p>链 {Object.keys(j.result.chains).join('、')} · {Object.values(j.result.chains).flat().length} 残基</p>
 <button className={action} onClick={()=>setView(view===j.id?'':j.id)}>查看生成骨架</button> <a href={base+'/'+j.id+'/backbone.cif'} download>下载 mmCIF</a>
 {view===j.id&&<Backbone url={base+'/'+j.id+'/backbone.cif'}/>}<div className="flex flex-wrap gap-2">
 <button className={action} onClick={()=>handoff(j,'protein_mpnn')}>用 ProteinMPNN 设计</button><button className={action} disabled={!j.result.ligands.length} title={!j.result.ligands.length?'此骨架没有配体坐标':undefined} onClick={()=>handoff(j,'ligand_mpnn')}>用 LigandMPNN 设计</button></div></>}
 {j.request.parent&&<p className="text-xs">来源骨架 · {j.request.parent.slice(0,8)}</p>}
 {j.result?.sequences?.map((s,i)=><p key={s.seed} className="break-all font-mono">候选 {i+1} · {s.sequence}</p>)}</article>)}</section>}</>
}
