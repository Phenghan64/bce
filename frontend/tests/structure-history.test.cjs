const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const ts=require('typescript');
function setup(){
 const source=fs.readFileSync(__dirname+'/../src/MarineApp.tsx','utf8');
 const body=source.slice(source.indexOf('  const viewStructureResult ='),source.indexOf('  useEffect(() => {\n    const receiveVinaMessage')).replace('const viewStructureResult =','this.open =').replace('const useStructureForDocking =','this.dock =');
 const s={structureRequest:{current:0},pollEpoch:{current:1},structureSelection:{current:null},conversationId:'c',run:{id:'latest-chat'},structureArtifact:null,error:'',
 getAgentRun:async id=>({id,conversation_id:'c',prompt:'UniProt P03252'}),getAgentReport:async id=>({structure_artifact:{status:'ready',manifest_url:id}}),extractUniProtAccession:()=> 'P03252',
 setStructureArtifact(v){s.structureArtifact=v},setStructureOpen(v){s.opened=v},setError(v){s.error=v},setVinaSourceRunId(v){s.vinaSource=v},setVinaResultRunId(){},setVinaSourceRequest(){},setVinaMounted(){},setVinaOpen(){}};
 vm.createContext(s);vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,s);return s;
}
test('old result handoff uses selected source not newest chat',async()=>{const s=setup();await s.open('protein-one');s.dock();assert.equal(s.vinaSource,'protein-one');assert.equal(s.run.id,'latest-chat');});
test('late older structure response cannot replace later selection',async()=>{const s=setup();let release;s.getAgentReport=id=>id==='slow'?new Promise(r=>release=r):Promise.resolve({structure_artifact:{status:'ready',manifest_url:id}});const old=s.open('slow');await s.open('new');release({structure_artifact:{status:'ready',manifest_url:'slow'}});await old;assert.equal(s.structureArtifact.source_run_id,'new');});
test('missing artifact clears old structure and permits retry',async()=>{const s=setup();await s.open('old');s.getAgentReport=async()=>({structure_artifact:{status:'unavailable',reason:'校验失败'}});await s.open('missing');assert.equal(s.structureArtifact,null);assert.equal(s.opened,false);assert.match(s.error,/校验失败/);s.dock();assert.equal(s.vinaSource,undefined);});
test('conversation switch invalidates pending structure response',async()=>{const s=setup();let release;s.getAgentReport=()=>new Promise(r=>release=r);const old=s.open('old');s.pollEpoch.current++;release({structure_artifact:{status:'ready',manifest_url:'old'}});await old;assert.equal(s.structureArtifact,null);});
