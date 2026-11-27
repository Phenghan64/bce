export function reviewLabel(status?: string | null) {
  return ({consistent_review_required:'姿势一致 · 待复核',divergent_review_required:'姿势分歧 · 需复核',
    analysis_unavailable:'一致性分析不可用',single_seed_review_required:'单种子 · 建议多种子复核'} as Record<string,string>)[status || ''] || '未关联对接复核';
}

export function reviewStateLabel(state?: string) {
  return ({needs_computation:'待关联计算',needs_evidence:'待补证据',needs_multiseed_review:'建议多种子复核',
    needs_pose_review:'姿势分歧',needs_analysis_review:'分析不可用',ready_for_experiment:'待实验复核',
    experimental_records_present:'已有实验记录'} as Record<string,string>)[state || ''] || '未分类';
}

export function poseGateLabel(status?: string) {
  return ({pose_consistency_failed:'跨种子一致性未通过',pose_analysis_failed:'姿势分析失败',
    insufficient_seeds:'种子不足',consistency_passed_pose_accuracy_unproven:'一致性通过 · 姿势正确性未证明',
    not_assessed:'未评估'} as Record<string,string>)[status || ''] || '未评估';
}
