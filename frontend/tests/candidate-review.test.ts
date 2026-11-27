import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewLabel, reviewStateLabel, poseGateLabel } from '../src/utils/reviewLabels';

test('candidate docking review labels never imply experimental validation',()=>{
  assert.equal(reviewLabel('consistent_review_required'),'姿势一致 · 待复核');
  assert.equal(reviewLabel('divergent_review_required'),'姿势分歧 · 需复核');
  assert.equal(reviewLabel('single_seed_review_required'),'单种子 · 建议多种子复核');
  assert.equal(reviewLabel('analysis_unavailable'),'一致性分析不可用');
  assert.equal(reviewLabel(null),'未关联对接复核');
  assert.equal(reviewStateLabel('ready_for_experiment'),'待实验复核');
  assert.equal(reviewStateLabel('needs_pose_review'),'姿势分歧');
  assert.equal(poseGateLabel('consistency_passed_pose_accuracy_unproven'),'一致性通过 · 姿势正确性未证明');
  assert.equal(poseGateLabel('pose_consistency_failed'),'跨种子一致性未通过');
});
