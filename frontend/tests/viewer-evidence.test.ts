import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMmcif, mergeMetrics } from '../src/services/structureArtifact';
import { hasScientificActivity, failureSummary, eventLabel } from '../src/services/agentExecution';
const cif = `data_test
loop_
_atom_site.group_PDB
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.B_iso_or_equiv
ATOM A 1 1 2 3 85
ATOM A 2 2 3 4 90
#`;
test('single-chain versus protein-ligand interface applicability uses all modeled chains', () => {
 assert.equal(validateMmcif(cif).chainCount, 1);
 const complex = cif.replace('\n#', '\nHETATM B . 4 5 6 75\n#');
 assert.equal(validateMmcif(complex).chainCount, 2);
 assert.equal(validateMmcif(complex).residueCount, 2);
 assert.equal(mergeMetrics({ptm: .89}, {ptm: .75}).ptm, .89);
});
test('greeting lifecycle is quiet but scientific tools remain visible', () => {
 const event = (name: string, type='stage') => ({id:1, created_at:'',event_type:type,payload:{name}});
 assert.equal(hasScientificActivity('agent', [event('started','started'),event('理解本轮请求'),event('agent_execution'),event('completed','completed')]), false);
 assert.equal(hasScientificActivity('agent',[event('blast','tool_call')]), true);
 assert.equal(hasScientificActivity('manual_openfold',[]), true);
 assert.equal(eventLabel(event('started','started')), '任务开始');
});
test('failure summary folds technical traces without rewriting normal scientific reports', () => {
 assert.equal(failureSummary('正常结果包含 ConnectionResetError 文献描述'),null);
 assert.match(failureSummary('任务执行失败：RuntimeError msa ConnectionResetError')!, /MSA/);
});
