import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executionLabel, eventDisplayStatus, isTerminalRun, restoreConversationMessages, compactStageEvents, vinaProgress, upsertRunResult } from '../src/services/agentExecution';
import type { AgentEvent } from '../src/services/marineAgentService';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/vina-partial.json', import.meta.url), 'utf8'));

test('real partial Vina history is terminal, closes spinners and preserves the failed ligand', () => {
  assert.equal(isTerminalRun('partial'), true);
  assert.match(executionLabel('partial'), /部分失败/);
  const statuses = fixture.events.filter((event: AgentEvent) => ['started', 'stage', 'completed'].includes(event.event_type))
    .map((event: AgentEvent) => eventDisplayStatus(event, 'partial', fixture.ligandStatuses));
  assert.deepEqual(statuses, ['succeeded', 'succeeded', 'succeeded', 'succeeded', 'failed', 'partial']);
});

test('real historical result links to its own run, never the latest conversation run', () => {
  const { messages, runs } = fixture.conversation;
  const restored = restoreConversationMessages(messages, runs);
  assert.equal(restored[0].vinaRunId, undefined);
  assert.equal(restored[1].vinaRunId, runs[0].id);
  const later = { ...runs[0], id: 'later-structure', mode: 'manual_openfold', status: 'succeeded' };
  assert.equal(restoreConversationMessages(messages, [...runs, later])[1].vinaRunId, runs[0].id);
  assert.equal(restoreConversationMessages([{ ...messages[1], run_id: later.id }], [...runs, later])[0].vinaRunId, undefined);
});

test('running tasks keep a live indicator and failed tasks do not claim pending stages succeeded', () => {
  const event = fixture.events.find((item: AgentEvent) => item.event_type === 'started');
  assert.equal(eventDisplayStatus(event, 'running'), 'running');
  assert.equal(eventDisplayStatus(event, 'failed'), 'stopped');
  assert.equal(isTerminalRun('running'), false);
  assert.equal(eventDisplayStatus({ ...event, event_type: 'failed' }, 'failed'), 'failed');
});

test('explicit stage failures remain failures even when the parent task succeeds', () => {
  const event = { id: 1, created_at: '', event_type: 'stage', payload: { status: 'failed' } };
  assert.equal(eventDisplayStatus(event, 'succeeded'), 'failed');
});

test('progress counts actual completions rather than ligand start indices', () => {
  const events: AgentEvent[] = [
    {id:1,created_at:'',event_type:'stage',payload:{stage:'对接计算',ligand_id:'a',index:1,total:2,status:'running'}},
    {id:2,created_at:'',event_type:'stage',payload:{stage:'对接计算',ligand_id:'b',index:2,total:2,status:'running'}},
  ];
  assert.deepEqual(vinaProgress(events, {}, 'running'), {total:2,completed:0,failed:0,active:2});
  events.push({id:3,created_at:'',event_type:'stage',payload:{ligand_id:'a',status:'failed',completed:1,total:2}});
  assert.deepEqual(vinaProgress(events, {}, 'running'), {total:2,completed:1,failed:1,active:1});
  assert.equal(compactStageEvents(events).length,2);
  assert.equal(compactStageEvents(events)[0].payload.status,'failed');
  assert.deepEqual(vinaProgress(events, {b:'succeeded'}, 'partial'), {total:2,completed:2,failed:1,active:0});
});

test('polling after history restoration updates the existing report without duplicating it', () => {
  const restored=restoreConversationMessages(fixture.conversation.messages,fixture.conversation.runs);
  const result={...restored[1],id:'poll-result',content:'最新报告'};
  const merged=upsertRunResult(restored,result);
  assert.equal(merged.length,restored.length);
  assert.equal(merged[1].id,restored[1].id);
  assert.equal(merged[1].content,'最新报告');
});


test('continuation action restores only from server-approved source and clears after success', () => {
  const base=fixture.conversation.runs[0];
  const runs=[{...base,id:'old',status:'stopped',can_continue:false}, {...base,id:'retry',status:'stopped',can_continue:true}];
  const messages=[{id:1,role:'assistant',content:'已停止',run_id:'old'}, {id:2,role:'user',content:'继续',run_id:'retry'}, {id:3,role:'assistant',content:'已停止',run_id:'retry'}];
  const restored=restoreConversationMessages(messages as any,runs as any);
  assert.deepEqual(restored.map(m=>m.continueRunId),[undefined,undefined,'retry']);
  const complete=upsertRunResult(restored,{id:'result',runId:'retry',role:'assistant',content:'已完成'});
  assert.equal(complete[2].continueRunId,undefined);
  assert.equal(complete.length,3);
});

test('reading project history is not a new scientific calculation', async () => {
  const { hasScientificActivity, eventLabel } = await import('../src/services/agentExecution');
  const read = { id: 1, created_at: '', event_type: 'tool_call', payload: {name:'调用工具：inspect_project_task', tool:'inspect_project_task'}};
  assert.equal(hasScientificActivity('general', [read]), false);
  assert.equal(eventLabel(read), '读取项目记录');
  assert.equal(hasScientificActivity('manual_openfold', [read]), true);
});

test('evidence entry survives restoring a conversation and remains attached to its own run', () => {
  const restored = restoreConversationMessages([
    {id: 901, role: 'assistant', content: '记录值 [1](#evidence-E1)', run_id: 'evidence-run', created_at: '2026-11-08'},
    {id: 902, role: 'assistant', content: '普通对话', run_id: 'chat-run', created_at: '2026-11-08'},
  ], [
    {id: 'evidence-run', prompt: '核对', mode: 'general', status: 'succeeded', current_stage: 'completed', created_at: '2026-11-08', has_claim_evidence: true},
    {id: 'chat-run', prompt: '你好', mode: 'general', status: 'succeeded', current_stage: 'completed', created_at: '2026-11-08'},
  ]);
  assert.equal(restored[0].hasClaimEvidence, true);
  assert.equal(restored[0].runId, 'evidence-run');
  assert.equal(restored[1].hasClaimEvidence, undefined);
});

test('InterPro scan progress stays compact and preserves separate analyses', async () => {
  const { eventLabel } = await import('../src/services/agentExecution');
  const events: AgentEvent[] = [
    {id:1,created_at:'',event_type:'stage',payload:{stage_id:'interpro_scan:a',name:'InterProScan 完整扫描',status:'running',phase:'queued'}},
    {id:2,created_at:'',event_type:'stage',payload:{stage_id:'interpro_scan:a',name:'InterProScan 完整扫描',status:'running',phase:'running',completed_processes:8,cached_processes:3}},
    {id:3,created_at:'',event_type:'stage',payload:{stage_id:'interpro_scan:b',name:'InterProScan 完整扫描',status:'running',phase:'queued'}},
  ];
  const rows=compactStageEvents(events);
  assert.equal(rows.length,2);
  assert.equal(eventLabel(rows[0]),'InterProScan · 8 个步骤 · 复用 3');
  assert.equal(eventDisplayStatus(rows[0],'running'),'running');
  assert.equal(eventLabel(rows[1]),'等待结构域扫描');
  assert.equal(eventDisplayStatus(rows[0],'succeeded'),'succeeded');
  const waiting: AgentEvent={id:4,created_at:'',event_type:'recovery_pending',payload:{name:'等待扫描节点确认停止'}};
  assert.equal(compactStageEvents([waiting]).length,1);
});
