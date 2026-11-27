const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const context={window:{}};
vm.runInNewContext(readFileSync(`${__dirname}/../public/vina-flow.js`,'utf8'),context);
const {checkStep,firstError}=context.window.VinaFlow;
const valid=()=>({receptor:{name:'prepared.pdbqt'},ligands:[{id:'caffeine'}],
  box:{center:[0,-10,20],size:[20,30,40]},siteConfirmed:true,
  params:{exhaustiveness:8,num_modes:9,energy_range:4,seed:0,cpu:1}});

test('a complete preparation permits running, including zero coordinates and seed',()=>{
  assert.equal(firstError(valid()),null);
});
test('forward navigation checks only prerequisites and reports the earliest missing input',()=>{
  const c=valid(); c.receptor=null;c.ligands=[];c.box.center[0]=NaN;
  assert.equal(firstError(c,1),null);
  assert.equal(firstError(c,2).step,1);
  c.receptor={name:'prepared.pdbqt'};
  assert.equal(firstError(c,3).step,2);
  c.ligands=[{id:'caffeine'}];
  assert.equal(firstError(c,3),null);
  assert.equal(firstError(c,4).field,'cx');
});
test('ligand task limit counts expanded chemical states',()=>{
  const c=valid(); c.ligands=[];
  assert.equal(checkStep(2,c).step,2);
  c.ligands=[{states:Array(100).fill({})}];
  assert.equal(checkStep(2,c),null);
  c.ligands.push({id:'extra'});
  assert.match(checkStep(2,c).message,/100/);
});
test('blank, nonnumeric and out of range coordinates cannot become a zero-valued box',()=>{
  for(const value of [NaN,undefined,null,'',Infinity,1001,-1001]){
    const c=valid();c.box.center[0]=value;
    assert.equal(checkStep(3,c).field,'cx');
  }
  for(const size of [0,201,NaN]){
    const c=valid();c.box.size[2]=size;
    assert.equal(checkStep(3,c).field,'sz');
  }
});
test('integer parameters and server bounds are enforced; energy range may be fractional',()=>{
  const c=valid(); c.params.energy_range=3.5;assert.equal(checkStep(3,c),null);
  for(const key of ['cpu','seed','num_modes','exhaustiveness']){
    const c=valid();c.params[key]=1.5;assert.equal(checkStep(3,c).field,key);
  }
  for(const [key,value] of [['cpu',33],['exhaustiveness',65],['seed',2147483648],['num_modes',0],['energy_range',21]]){
    const c=valid();c.params[key]=value;assert.equal(checkStep(3,c).field,key);
  }
});
test('a geometrically valid search box still requires site confirmation',()=>{
  const c=valid();c.siteConfirmed=false;
  assert.equal(firstError(c).field,'site-confirm');
});
test('page DOM has unique IDs and every literal controller target exists',()=>{
  const html=readFileSync(`${__dirname}/../public/vina-workbench.html`,'utf8');
  const js=readFileSync(`${__dirname}/../public/vina-workbench.js`,'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,id] of js.matchAll(/\$\(['"]([^'"]+)['"]\)/g)) assert.ok(ids.includes(id),`Missing DOM target ${id}`);
  assert.equal([...html.matchAll(/data-panel="[1-4]"/g)].length,4);
  assert.equal([...html.matchAll(/data-step="[1-4]"/g)].length,4);
});

test('Vina profiles and persistent ligand upload control are explicit',()=>{
  const html=readFileSync(`${__dirname}/../public/vina-workbench.html`,'utf8');
  const js=readFileSync(`${__dirname}/../public/vina-workbench.js`,'utf8');
  assert.match(html,/id="evaluation-profile"/);
  assert.match(html,/快速预览 · E8 · 单种子/);
  assert.match(html,/标准评估 · E32 · 3 个种子/);
  assert.match(html,/id="ligand-file"[^>]*type="file"/);
  assert.match(js,/\$\('evaluation-profile'\)\.addEventListener\('change'/);
  assert.match(js,/\$\('ligand-file'\)\.addEventListener\('change'/);
  assert.match(js,/\[42,2026,20261021\]/);
  assert.match(js,/top_pose_consistency/);
  assert.match(js,/recommended_review_task_id/);
  assert.doesNotMatch(js,/document\.createElement\("input"\)/);
});
