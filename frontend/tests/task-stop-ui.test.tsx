import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InputArea } from '../src/components/InputArea';
import { eventDisplayStatus, isTerminalRun, restoreConversationMessages } from '../src/services/agentExecution';

test('idle composer presents a disabled up arrow, with a separate voice control', () => {
  const html = renderToStaticMarkup(<InputArea onSend={() => {}} onStop={() => {}} />);
  assert.match(html, /lucide-arrow-up/);
  assert.match(html, /aria-label="发送消息"/);
  assert.match(html, /切换到语音输入/);
});

test('an active task always has an enabled stop control even when empty input is disabled', () => {
  const html = renderToStaticMarkup(<InputArea onSend={() => {}} onStop={() => {}} disabled taskState="running" />);
  const button = html.match(/<button[^>]*aria-label="停止当前任务"[^>]*>/)?.[0];
  assert.ok(button); assert.doesNotMatch(button, /disabled/); assert.match(html, /lucide-square/);
});

test('submitting and cancelling prevent duplicate control requests and expose their state', () => {
  for (const [state, label] of [['submitting', '正在提交任务'], ['cancelling', '正在停止任务']] as const) {
    const html = renderToStaticMarkup(<InputArea onSend={() => {}} onStop={() => {}} taskState={state} />);
    assert.match(html, new RegExp(`<button[^>]*disabled[^>]*aria-label="${label}"`));
    assert.match(html, /lucide-loader-circle/);
  }
});

test('stopping closes pending indicators without inventing success and restores saved Vina results', () => {
  assert.equal(isTerminalRun('cancelling'), false); assert.equal(isTerminalRun('stopped'), true);
  const event = { id: 1, created_at: '', event_type: 'stage', payload: { status: 'running' } };
  assert.equal(eventDisplayStatus(event, 'stopped'), 'stopped');
  const runs = [{ id: 'run', mode: 'vina', status: 'stopped' as const, prompt: '', current_stage: 'stopped', created_at: '' }];
  const messages = restoreConversationMessages([{ id: 1, role: 'assistant', run_id: 'run', created_at: '', content: '## AutoDock Vina 已停止' }], runs);
  assert.equal(messages[0].vinaRunId, 'run');
  const queued = restoreConversationMessages([{ id: 2, role: 'assistant', run_id: 'run', created_at: '', content: '任务已停止。' }], runs);
  assert.equal(queued[0].vinaRunId, undefined);
});
