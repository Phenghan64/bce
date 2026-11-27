const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
function setup(requestJson) {
  const elements={}; const applied=[];
  const $=id=>elements[id]||=( {textContent:'',style:{},replaceChildren(){},classList:{add(){},remove(){}}});
  const ctx={window:{},AbortController,requestJson,$,applied,API:'/api',
    runBusy:false,preparationBusy:false,readingFiles:false,lastResultRequest:'',sourceEpoch:0,
    historyLoading:false,historicalReport:null,poseState:{activeId:'old'},lastReport:{old:true},resultSignature:null,
    clearViewer(){applied.push('clear');},showStep(){},showProgress(){},updateWizard(){},
    renderResult(report){applied.push(report.run_id);},showError(message){applied.push(message);}};
  vm.createContext(ctx);
  vm.runInContext(readFileSync(__dirname+'/../public/vina-scene.js','utf8'),ctx);
  ctx.resultLoader=new ctx.window.VinaScene.LatestRequest();
  const js=readFileSync(__dirname+'/../public/vina-workbench.js','utf8');
  vm.runInContext(js.slice(js.indexOf('  function resetHistoricalResult('),js.indexOf('  function fileToBase64(')),ctx);
  return ctx;
}
const report=id=>({run_id:id,status:'partial',vina:{configuration:{box:{}},results:[]}});
test('history opens an existing report once without submitting new computation',async()=>{
  const calls=[];const s=setup(async(url,options)=>{calls.push([url,options]);return report('saved');});
  await s.openExistingResult('saved',1); await s.openExistingResult('saved',1);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/runs/saved/report');
  assert.equal(calls[0][1].method,undefined);
  assert.equal(s.historicalReport.run_id,'saved');assert.equal(s.historyLoading,false);
  assert.deepEqual(s.applied,['clear','saved']);
});
test('slow old history response cannot replace the last selected run',async()=>{
  let release;const s=setup(url=>url.includes('/old/')?new Promise(r=>release=r):Promise.resolve(report('new')));
  const slow=s.openExistingResult('old',1);await s.openExistingResult('new',2);
  release(report('old'));await slow;
  assert.equal(s.historicalReport.run_id,'new');assert.ok(!s.applied.includes('old'));
});
test('missing/unauthorized report clears stale pose and permits retry',async()=>{
  let attempt=0;const s=setup(async()=>{if(!attempt++)throw Error('登录已失效');return report('saved');});
  await s.openExistingResult('saved',1);
  assert.equal(s.historicalReport,null);assert.equal(s.historyLoading,false);
  assert.equal(s.poseState.activeId,null);assert.ok(s.applied.includes('登录已失效'));
  await s.openExistingResult('saved',1);assert.equal(s.historicalReport.run_id,'saved');
});
test('opening history cannot interrupt active computation',async()=>{
  const s=setup(()=>{throw Error('should not request');});s.runBusy=true;
  await s.openExistingResult('other',1);
  assert.equal(s.lastReport.old,true);assert.equal(s.poseState.activeId,'old');
});
