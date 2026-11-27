const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
function setup(requestJson) {
  const messages=[],elements={};
  const $=id=>elements[id]||={textContent:'',style:{}};
  const s={crypto:require('node:crypto').webcrypto,window:{VinaFlow:{firstError:()=>null}},parent:{postMessage:(data,origin)=>messages.push({data,origin})},
    location:{origin:'https://test.example'},$,requestJson,messages,API:'/api',
    historicalReport:null,runBusy:false,preparationBusy:false,readingFiles:false,agentBusy:false,lastReport:null,
    ligands:[],payload:()=>({conversation_id:'existing-conversation'}),flowConfig(){},inputSignature(){},
    updateWizard(){},activeRunId:null,cancelInFlight:false,showStep(){},closeLibrary(){},showProgress(){},showError(){},setRunBusy(value){s.runBusy=value},poll:async()=>{},
    setInterval:()=>1};
  vm.createContext(s);
  const js=readFileSync(__dirname+'/../public/vina-workbench.js','utf8');
  vm.runInContext(js.slice(js.indexOf('  async function run()'),js.indexOf('  async function loadDemo()')),s);
  return s;
}
test('submit notifies once; a second click cancels that task instead of submitting another',async()=>{
  const calls=[];const s=setup(async(url,options)=>{calls.push([url,options.body?JSON.parse(options.body):null]);return {run_id:'run-1',conversation_id:'existing-conversation'};});
  await s.run();await s.run();
  assert.equal(calls.length,2);assert.equal(calls[0][1].conversation_id,'existing-conversation');
  assert.match(calls[0][1].request_id,/^[a-f0-9-]{36}$/);
  assert.equal(calls[1][0],'/api/runs/run-1/cancel');
  assert.equal(s.messages.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(s.messages[0])),{data:{type:'vina-run-submitted',runId:'run-1',conversationId:'existing-conversation'},origin:'https://test.example'});
});
test('a rejected submit does not invent a task or notify parent',async()=>{
  const s=setup(async()=>{throw Error('invalid input');});
  await s.run();assert.equal(s.messages.length,0);assert.equal(s.runBusy,false);
});
test('another active Agent task prevents a new workbench submission',async()=>{
  const s=setup(async()=>{throw Error('must not request');});s.agentBusy=true;
  await s.run();assert.equal(s.messages.length,0);
});
