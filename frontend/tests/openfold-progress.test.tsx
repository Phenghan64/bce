import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { openfoldProgress } from '../src/services/openfoldProgress';
import OpenFoldProgress from '../src/components/OpenFoldProgress';
import type { AgentEvent, AgentRun } from '../src/services/marineAgentService';

const events: AgentEvent[] = JSON.parse(readFileSync(new URL('./fixtures/openfold-P09543-events.json', import.meta.url), 'utf8'));
const base: AgentRun = {id:'replay',prompt:'',mode:'manual_openfold',status:'running',current_stage:'prediction',created_at:events[0].created_at};
function through(stage: string) {
  const index = events.findIndex(e => e.payload.source === 'worker' && e.payload.stage === stage);
  assert.ok(index >= 0);
  return events.slice(0, index + 1);
}

test('real P09543 replay closes prior nodes and never shows multiple serial spinners', () => {
  for (const [stage, expected] of [
    ['sequence', ['running','waiting','waiting','waiting']],
    ['msa', ['succeeded','running','waiting','waiting']],
    ['prediction', ['succeeded','succeeded','running','waiting']],
    ['viewer_export', ['succeeded','succeeded','succeeded','running']],
  ] as const) {
    const input=through(stage);
    const steps=openfoldProgress(input, {...base,current_stage:stage})!;
    assert.deepEqual(steps.map(s=>s.status),expected);
    assert.equal((renderToStaticMarkup(<OpenFoldProgress events={input} run={base} />).match(/animate-spin/g)||[]).length,1);
    assert.equal(steps.length,4);
  }
});

test('premature server MSA declaration does not start a second node', () => {
  const input=events.slice(0,events.findIndex(e=>e.payload.source==='worker'));
  assert.deepEqual(openfoldProgress(input,base)!.map(s=>s.status),['running','waiting','waiting','waiting']);
});

test('historical completion restores exact durations without spinners or duplicate nodes', () => {
  const run={...base,status:'succeeded' as const,completed_at:'2026-11-17T08:48:26.749327+00:00'};
  const steps=openfoldProgress(events,run)!;
  assert.deepEqual(steps.map(s=>s.status),Array(4).fill('succeeded'));
  assert.equal(steps[1].elapsedSeconds,84.867);
  assert.equal(steps[2].elapsedSeconds,250.979);
  assert.doesNotMatch(renderToStaticMarkup(<OpenFoldProgress events={events} run={run} />),/animate-spin/);
});

test('failed, stopped and cancelling tasks preserve finished nodes and never claim unstarted export succeeded', () => {
  for (const status of ['failed','stopped','cancelling'] as const) {
    const steps=openfoldProgress(through('prediction'),{...base,status,completed_at:'2026-11-17T08:45:00Z'})!;
    assert.deepEqual(steps.map(s=>s.status),['succeeded','succeeded',status,'waiting']);
  }
});

test('MSA failure before worker progress is still attributed to MSA', () => {
  const input=[...through('sequence'),{id:999,created_at:'2026-11-17T08:43:00Z',event_type:'stage',payload:{name:'MSA 获取失败',status:'failed'}}];
  assert.deepEqual(openfoldProgress(input,{...base,status:'failed'})!.map(s=>s.status),['succeeded','failed','waiting','waiting']);
});

test('waiting for MPS is queued with no spinner and MSA already finished', () => {
  const input=[...through('msa'),{id:999,created_at:'2026-11-17T08:44:13Z',event_type:'stage',payload:{source:'worker',stage:'prediction_queue'}}];
  assert.deepEqual(openfoldProgress(input,base)!.map(s=>s.status),['succeeded','succeeded','queued','waiting']);
});

test('elapsed prediction time advances from actual start, not from event list length', () => {
  const input=through('prediction');
  const start=Date.parse(input[input.length-1].created_at);
  assert.equal(openfoldProgress(input,base,start+90000)![2].elapsedSeconds,90);
  assert.equal(openfoldProgress(input,base,start+120000)![2].elapsedSeconds,120);
});

test('sequence input uses structure nodes; Vina and multi-tool plans keep independent parallel progress', () => {
  assert.equal(openfoldProgress(events,{...base,mode:'vina'}),null);
  assert.equal(openfoldProgress(events,{...base,mode:'general'}),null);
  const input=[{id:1,created_at:base.created_at,event_type:'stage',payload:{name:'识别内嵌蛋白序列'}}];
  assert.equal(openfoldProgress(input,{...base,mode:'general'})?.length,4);
});

test('MSA provider states survive serial projection and retain the original stage timer', () => {
  const input = through('msa');
  const startedAt = input[input.length - 1].created_at;
  for (const state of ['pending', 'searching', 'downloading', 'retrying'] as const) {
    const updated = [...input, {id: 999, created_at: '2026-11-17T08:45:00Z', event_type: 'stage', payload: {
      source: 'worker', stage: 'msa', name: '构建 MSA', status: 'running', msa_state: state,
      updated_at: '2026-11-17T08:45:00Z', resumed: true,
    }}];
    const steps = openfoldProgress(updated, base, Date.parse('2026-11-17T08:45:10Z'))!;
    assert.equal(steps[1].startedAt, startedAt);
    assert.ok(steps[1].detail);
    assert.equal(steps[1].lastCheckedAt, '2026-11-17T08:45:00Z');
    assert.deepEqual(steps.map(s=>s.status), ['succeeded','running','waiting','waiting']);
    const html = renderToStaticMarkup(<OpenFoldProgress events={updated} run={base} />);
    assert.equal((html.match(/animate-spin/g) || []).length, 1);
    if (state === 'pending') assert.match(html, /公共 MSA 服务排队中/);
  }
});

test('MSA failure and completion remove stale running explanations', () => {
  const input = [...through('msa'), {id: 999, created_at: '2026-11-17T08:45:00Z', event_type: 'stage', payload: {
    source: 'worker', stage: 'msa', name: '构建 MSA', msa_state: 'timed_out', reason: '服务端仍在排队，任务已保存',
  }}];
  const failed = {...base, status: 'failed' as const, completed_at: '2026-11-17T08:45:01Z'};
  const html = renderToStaticMarkup(<OpenFoldProgress events={input} run={failed} />);
  assert.match(html, /任务已保存/);
  assert.doesNotMatch(html, /animate-spin|最近确认|状态更新较慢/);
  assert.equal(openfoldProgress(input, {...base,status:'succeeded'})![1].detail, undefined);
});
