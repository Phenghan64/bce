/* Shared docking scene. Coordinates are never aligned or recentered. */
(() => {
  const types={A:'C',C:'C',N:'N',NA:'N',NS:'N',O:'O',OA:'O',OS:'O',S:'S',SA:'S',H:'H',HD:'H',HS:'H',P:'P',F:'F',Cl:'Cl',Br:'Br',I:'I',Mg:'Mg',Mn:'Mn',Zn:'Zn',Ca:'Ca',Fe:'Fe',Cu:'Cu',Si:'Si',B:'B'};
  function parse(text,mode=1) {
    if (!Number.isInteger(mode) || mode<1) throw Error('无效姿态编号');
    const models=[...text.matchAll(/^MODEL\s+(\d+)\s*\r?\n([\s\S]*?)(?=^ENDMDL|^MODEL|$(?![\s\S]))/gm)];
    let source=text;
    if (models.length) {
      const chosen=models.find(x=>Number(x[1])===mode);
      if (!chosen) throw Error(`文件中没有 Mode ${mode}`);
      source=chosen[2];
    } else if (mode!==1) throw Error(`文件中没有 Mode ${mode}`);
    const atoms=[];const lines=[];
    for (const line of source.split(/\r?\n/)) {
      if (!/^(ATOM  |HETATM)/.test(line)) continue;
      const xyz=[line.slice(30,38),line.slice(38,46),line.slice(46,54)];
      if (xyz.some(x=>!x.trim() || !Number.isFinite(Number(x)))) throw Error('原子坐标损坏');
      const type=line.slice(77).trim();const elem=types[type];
      if (!elem) throw Error(`不支持的 PDBQT 原子类型：${type || '空'}`);
      atoms.push({x:Number(xyz[0]),y:Number(xyz[1]),z:Number(xyz[2]),serial:Number(line.slice(6,11)),atom:line.slice(12,16).trim(),chain:line.slice(21,22).trim(),resi:Number(line.slice(22,26)),icode:line.slice(26,27).trim(),resn:line.slice(17,20).trim(),elem});
      lines.push(line.slice(0,66).padEnd(76,' ')+elem.padStart(2,' '));
    }
    if (!atoms.length) throw Error('未读取到结构原子');
    return {atoms,pdb:lines.join('\n')+'\nEND\n',mode};
  }
  function boxGeometry(box) {
    if (!box || !Array.isArray(box.center) || !Array.isArray(box.size) || box.center.length!==3 || box.size.length!==3 || box.center.some(x=>!Number.isFinite(x)||Math.abs(x)>1000) || box.size.some(x=>!Number.isFinite(x)||x<1||x>200)) throw Error('请填写有效搜索盒');
    const corners=Array.from({length:8},(_,i)=>Object.fromEntries(['x','y','z'].map((axis,j)=>[axis,box.center[j]+((i>>j)&1?1:-1)*box.size[j]/2])));
    const edges=[];
    for(let i=0;i<8;i++) for(let j=0;j<3;j++) if(!(i&(1<<j))) edges.push([corners[i],corners[i|(1<<j)]]);
    return {corners,edges};
  }
  function pocketAtoms(receptor,ligand,radius=5) {
    const key=a=>`${a.chain}:${a.resi}:${a.icode || ''}`;
    const residues=new Set();
    const heavy=ligand.filter(a=>a.elem!=='H');
    for(const a of receptor) if(a.elem!=='H' && heavy.some(b=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2<=radius**2)) residues.add(key(a));
    return receptor.filter(a=>residues.has(key(a)));
  }
  class LatestRequest {
    constructor(){this.version=0;this.abort=null;}
    cancel(){this.version++;this.abort?.abort();}
    async run(load,commit,fail){
      this.cancel();const version=this.version;this.abort=new AbortController();
      try{const value=await load(this.abort.signal);if(version!==this.version)return false;commit(value);return true;}
      catch(error){if(version!==this.version || error.name==='AbortError')return false;fail(error);return false;}
    }
  }
  async function readText(url,signal){
    const response=await fetch(url,{signal});
    if([401,403].includes(response.status))throw Error('登录已失效，请重新登录；计算任务不受影响。');
    if(!response.ok)throw Error(`结构文件加载失败（${response.status}），可重试。`);
    return response.text();
  }
  class Scene {
    constructor(element){
      if(!window.$3Dmol)throw Error('三维资源加载失败');
      // A single-cell viewport selects 3Dmol's direct canvas WebGL path.
      // Its shared OffscreenCanvas/ImageBitmap path fails on some Safari versions.
      this.element=element;this.viewer=window.$3Dmol.createViewer(element,{backgroundColor:'#0b1118',antialias:true,rows:1,cols:1,row:0,col:0});
      this.shapes=[];this.receptor=null;this.ligand=null;this.receptorModel=null;this.ligandModel=null;this.box=null;this.pocket=[];
      this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(element);
      // The bundled viewer uses a legacy wheelDelta formula that can reverse
      // direction for large deltas. Normalize standard wheel events first.
      element.addEventListener('wheel',event=>{event.preventDefault();event.stopPropagation();const unit=event.deltaMode===1?16:event.deltaMode===2?element.clientHeight:1;const delta=Math.max(-100,Math.min(100,event.deltaY*unit));this.viewer.zoom(Math.exp(-delta*.002));},{capture:true,passive:false});
    }
    clear(){this.viewer.clear();this.shapes=[];this.receptor=null;this.ligand=null;this.receptorModel=null;this.ligandModel=null;this.box=null;this.pocket=[];this.viewer.render();}
    setReceptor(parsed){
      this.clear();this.receptor=parsed;
      this.receptorModel=this.viewer.addModel(parsed.pdb,'pdb',{keepH:true});
      this.receptorModel.setStyle({},{cartoon:{color:'spectrum',opacity:.82}});
      this.viewer.zoomTo();this.viewer.render();
    }
    setBox(box){
      for(const shape of this.shapes)this.viewer.removeShape(shape);this.shapes=[];this.box=null;
      if(!box){this.viewer.render();return;}
      const geometry=boxGeometry(box);
      for(const [start,end] of geometry.edges)this.shapes.push(this.viewer.addLine({start,end,color:'#f6c977',linewidth:2}));
      this.box=JSON.parse(JSON.stringify(box));this.viewer.render();
    }
    setPose(parsed){
      if(!this.receptor)throw Error('请先加载受体');
      if(this.ligandModel)this.viewer.removeModel(this.ligandModel);
      this.ligand=parsed;this.ligandModel=this.viewer.addModel(parsed.pdb,'pdb',{keepH:true});
      this.ligandModel.setStyle({},{stick:{colorscheme:'cyanCarbon',radius:.18},sphere:{colorscheme:'cyanCarbon',scale:.25}});
      this.pocket=pocketAtoms(this.receptor.atoms,parsed.atoms);
      this.receptorModel.setStyle({},{cartoon:{color:'spectrum',opacity:.65}});
      this.viewer.addStyle({model:this.receptorModel,serial:this.pocket.filter(a=>a.elem!=='H').map(a=>a.serial)},{stick:{colorscheme:'whiteCarbon',radius:.12}});
      this.focusPocket();
    }
    focusPocket(){if(this.ligandModel && this.pocket.length)this.viewer.zoomTo({model:this.receptorModel,serial:this.pocket.map(a=>a.serial)});else if(this.ligandModel)this.viewer.zoomTo({model:this.ligandModel});else if(this.box)this.viewer.zoomTo({predicate:a=>['x','y','z'].every((axis,j)=>Math.abs(a[axis]-this.box.center[j])<=this.box.size[j]/2)});this.viewer.render();}
    whole(){this.viewer.zoomTo();this.viewer.render();}
    resize(){if(this.element.clientWidth && this.element.clientHeight){this.viewer.resize();this.viewer.render();}}
    stats(){
      const audit=(parsed,model)=>{if(!parsed||!model)return null;const actual=model.selectedAtoms({});return {countMatches:actual.length===parsed.atoms.length,maxCoordinateError:actual.length===parsed.atoms.length?Math.max(0,...actual.flatMap((a,i)=>['x','y','z'].map(k=>Math.abs(a[k]-parsed.atoms[i][k])))):null,elementMismatches:actual.filter((a,i)=>a.elem!==parsed.atoms[i]?.elem).length};};
      return {receptorAtoms:this.receptor?.atoms.length || 0,ligandAtoms:this.ligand?.atoms.length || 0,renderedReceptorAtoms:this.receptorModel?.selectedAtoms({}).length || 0,renderedLigandAtoms:this.ligandModel?.selectedAtoms({}).length || 0,coordinateAudit:{receptor:audit(this.receptor,this.receptorModel),ligand:audit(this.ligand,this.ligandModel)},pocketResidues:[...new Set(this.pocket.map(a=>`${a.chain}:${a.resi}${a.icode||''}`))],box:this.box,edges:this.shapes.length,canvasCount:this.element.querySelectorAll('canvas').length,view:this.viewer.getView()};
    }
  }
  window.VinaScene={parse,boxGeometry,pocketAtoms,LatestRequest,readText,Scene};
})();
