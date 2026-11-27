import React from 'react';
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import ScientificScopeNotice from '../src/components/ScientificScopeNotice';

test('candidate scope notice rejects Vina-only activity recommendations',()=>{
  const html=renderToStaticMarkup(<ScientificScopeNotice scope={{
    activity_prediction_status:'not_validated',vina_activity_ranking_allowed:false,
    pose_gate_status:'consistency_passed_pose_accuracy_unproven',
    scope_note:'候选排序不得仅凭 Vina 分数解释为酶活。'
  }}/>);
  assert.match(html,/活性预测未验证/);assert.match(html,/不得仅凭 Vina 分数推荐/);
  assert.match(html,/候选排序不得仅凭 Vina 分数解释为酶活/);
});
