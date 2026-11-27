const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const ts=require('typescript');
function setup(getAgentRun) {
  const source=readFileSync(__dirname+'/../src/MarineApp.tsx','utf8');
  const body=source.slice(source.indexOf('  const pollRun ='),source.indexOf('  const handleSend =')).replace('const pollRun =','this.pollRun =');
  const helpers=readFileSync(__dirname+'/../src/services/agentExecution.ts','utf8').replace(/^import .*$/m,'').replaceAll('export ','');
  const s={getAgentRun,getAgentEvents:async()=>({events:[]}),getAgentReport:async()=>({status:'partial',final_text:'report',vina:{results:[{id:'good',status:'succeeded'},{id:'bad',status:'failed'}]}}),
    structureSelection:{current:null},extractUniProtAccession:()=>null,
    pollEpoch:{current:1},eventCursor:{current:0},pollTimer:{current:null},timers:[],messages:[],loading:true,
    setRun(value){s.run=value},setEvents(){},setConversationId(){},setLigandStatuses(){},setStructureArtifact(){},setStructureOpen(){},
    setMessages(update){s.messages=update(s.messages)},setLoading(value){s.loading=value},setError(value){s.error=value},
    stopPolling(){s.pollEpoch.current++;s.pollTimer.current=null},refreshHistory(){},
    window:{setTimeout(fn,delay){s.timers.push({fn,delay});return s.timers.length}}};
  vm.createContext(s);vm.runInContext(ts.transpileModule(helpers+'\n'+body,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,s);
  return s;
}
test('network failure reconnects automatically and ends with one report',async()=>{
  let calls=0;const s=setup(async()=>{if(!calls++)throw Error('temporary disconnect');return {id:'run',mode:'vina',status:'partial'};});
  await s.pollRun('run');assert.equal(s.loading,true);assert.match(s.error,/自动重连/);assert.equal(s.timers.length,1);
  await s.timers[0].fn();await new Promise(r=>setImmediate(r));
  assert.equal(s.loading,false);assert.equal(s.error,'');assert.equal(s.messages.length,1);assert.equal(s.messages[0].vinaRunId,'run');
});
test('a delayed old poll cannot overwrite a newly selected conversation',async()=>{
  let release;const s=setup(()=>new Promise(r=>release=r));const old=s.pollRun('old');
  s.pollEpoch.current++;release({id:'old',mode:'vina',status:'running'});await old;
  assert.equal(s.run,undefined);assert.equal(s.messages.length,0);assert.equal(s.timers.length,0);
});
test('restored terminal report is updated instead of appended twice',async()=>{
  const s=setup(async()=>({id:'run',mode:'vina',status:'partial'}));
  s.messages=[{id:'stored',runId:'run',role:'assistant',content:'stored report'}];
  await s.pollRun('run');assert.equal(s.messages.length,1);assert.equal(s.messages[0].id,'stored');assert.equal(s.messages[0].content,'report');
});
test('expired login stops polling and explains that background computation continues',async()=>{
  const s=setup(async()=>{throw Object.assign(Error('unauthorized'),{status:401})});
  await s.pollRun('run');assert.equal(s.loading,false);assert.match(s.error,/登录已失效/);assert.equal(s.timers.length,0);
});
