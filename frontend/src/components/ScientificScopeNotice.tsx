import React from 'react';
import type { ProteinCandidate } from '../services/marineAgentService';

type Scope = NonNullable<ProteinCandidate['scientific_scope']>;
export default function ScientificScopeNotice({scope}: {scope: Scope}) {
  return <div className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-2 text-xs" data-testid="scientific-scope-notice">
    <p className="text-amber-100">活性预测未验证 · 不得仅凭 Vina 分数推荐</p>
    <p className="mt-1 text-text-dim">{scope.scope_note}</p>
  </div>;
}
