const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const sceneSource=readFileSync(__dirname+'/../public/vina-scene.js','utf8');
const workbench=readFileSync(__dirname+'/../public/vina-workbench.js','utf8');
const library=readFileSync(__dirname+'/../public/3Dmol-min.js','utf8');

test('single viewport uses the bundled renderer direct WebGL path, bypassing Safari bitmap transfers',()=>{
  let options;
  const sceneCtx={window:{$3Dmol:{createViewer(element,config){options=config;return {};}}},
    ResizeObserver:class{observe(){}},AbortController};
  vm.createContext(sceneCtx);vm.runInContext(sceneSource,sceneCtx);
  new sceneCtx.window.VinaScene.Scene({addEventListener(){}});
  const init=library.slice(library.indexOf('initGL(){'),library.indexOf('isWebGL1(){',library.indexOf('initGL(){')));
  let offscreenCount=0;
  const gl={VERSION:1,getParameter(){return 'WebGL 2.0';},isContextLost(){return false;}};
  const ctx={me:null,ve:null,console,OffscreenCanvas:class{
    constructor(){offscreenCount++;}getContext(){return gl;}
    transferToImageBitmap(){return null;}
  }};
  vm.createContext(ctx);vm.runInContext(`this.TestRenderer=class {${init}}`,ctx);
  const renderer=new ctx.TestRenderer();
  const contexts=[];
  Object.assign(renderer,options,{_canvas:{getContext(type){contexts.push(type);return type==='bitmaprenderer'?{transferFromImageBitmap(){}}:gl;}}});
  renderer.initGL();
  assert.equal(offscreenCount,0);assert.deepEqual(contexts,['webgl2']);assert.equal(renderer._gl,gl);
  // Reproduce the failing branch with the actual bundled renderer and transfer code.
  const legacy=new ctx.TestRenderer();legacy._canvas=renderer._canvas;legacy.initGL();
  assert.equal(offscreenCount,1);
  const transfer=library.match(/const e=this\._offscreen\.transferToImageBitmap\(\);[^}]+e\.close\(\)/)[0];
  assert.throws(()=>new Function(transfer).call(legacy),/close/);
});

test('completed scores and downloads survive an existing viewer cleanup failure',()=>{
  const elements={};const classes=()=>({add(){},remove(){}});
  const $=id=>elements[id]||={classList:classes(),textContent:'',innerHTML:'',querySelectorAll:()=>[]};
  const errors=[],opened=[];
  const ctx={$,console:{warn(...x){errors.push(x)}},poseLoader:{cancel(){}},
    poseScene:{clear(){throw new TypeError("null is not an object (evaluating 'e.close')")},viewer:{}},
    poseState:{},structureCache:new Map(),submittedSignature:'input',renderLigands(){},
    escapeHtml:x=>String(x),statusLabel:x=>x,artifactUrl:(run,path)=>`/${run}/${path}`,
    resultArtifactPath:(run,item)=>item.output,updateWizard(){},openPose:id=>opened.push(id)};
  vm.createContext(ctx);
  vm.runInContext(workbench.slice(workbench.indexOf('  function clearViewer()'),workbench.indexOf('  async function renderPose(')),ctx);
  vm.runInContext(workbench.slice(workbench.indexOf('  function renderResult('),workbench.indexOf('  async function poll(')),ctx);
  const report={run_id:'saved-run',vina:{results:[{id:'ligand',name:'咖啡因',output:'ligand.pdbqt',status:'succeeded',scores:[{mode:1,affinity_kcal_mol:-5.8}]}]}};
  assert.doesNotThrow(()=>ctx.renderResult(report));
  assert.match(elements.result.innerHTML,/-5.8/);assert.match(elements.result.innerHTML,/PDBQT/);
  assert.equal(ctx.lastReport,report);assert.deepEqual(opened,['ligand']);assert.equal(errors.length,1);
  assert.doesNotThrow(()=>ctx.showPoseError('WebGL unavailable'));
  assert.match(elements['pose-loading'].textContent,/评分与文件仍可查看/);
});

test('pose load failures are caught inside the request boundary and offer retry',async()=>{
  const elements={};const messages=[];
  const ctx={window:{},AbortController,$:id=>elements[id]||={classList:{add(){},remove(){}},textContent:''},
    poseScene:{clear(){throw Error('context lost')}},poseState:{report:{run_id:'saved'},detailById:{ligand:{scores:[{mode:1}]}}},
    showPoseError:message=>messages.push(message)};
  vm.createContext(ctx);vm.runInContext(sceneSource,ctx);
  ctx.poseLoader=new ctx.window.VinaScene.LatestRequest();
  vm.runInContext(workbench.slice(workbench.indexOf('  async function renderPose('),workbench.indexOf('  async function openPose(')),ctx);
  await ctx.renderPose('ligand',1);
  assert.deepEqual(messages,['context lost']);
});
