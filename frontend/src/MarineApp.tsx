import { createPortal } from 'react-dom';
import React, { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Activity, Bot, CheckCircle2, ChevronRight, CircleAlert, Clock3, FlaskConical, FolderOpen, Loader2, Lock, Maximize2, Menu, ShieldCheck, Sparkles, SquarePen, Target, User, X, XCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion } from 'motion/react';
import { CanvasNebula } from './components/CanvasNebula';
import { InputArea } from './components/InputArea';
import { AgentEvent, AgentRun, AgentConversationSummary, cancelAgentRun, continueAgentRun, createAgentRun, createManualOpenFoldRun, getAgentConversation, getAgentEvents, getAgentReport, getAgentRun, listAgentConversations, marineAuthApi, type MarineSessionUser, type StructureArtifact } from './services/marineAgentService';
import StructureWorkflowPanel, { type WorkflowLigand } from './components/StructureWorkflowPanel';
import MarineRunSidebar from './components/MarineRunSidebar';
import ResearchProjectPanel from './components/ResearchProjectPanel';
import ClaimEvidencePanel from './components/ClaimEvidencePanel';
import OpenFoldProgress from './components/OpenFoldProgress';
import DesignJobs,{publishedDesign,localDesign,designSessionKey,newDesignSession} from './components/DesignJobs';
import ResearchWorkspace from './components/ResearchWorkspace';
import { openfoldProgress } from './services/openfoldProgress';
import type { ResearchProject } from './services/marineAgentService';
import { executionLabel as statusLabel, eventDisplayStatus, isTerminalRun, restoreConversationMessages, compactStageEvents, eventLabel, hasScientificActivity, failureSummary, vinaProgress, upsertRunResult, type ConversationMessage } from './services/agentExecution';

const StructureViewerPreview = lazy(() => import('./components/StructureViewerPreview'));

const ACTIVE_CONVERSATION_STORAGE_KEY = 'eyoson-marine-agent-active-conversation';

const marineMarkdownComponents = {
  table: ({ children, ...props }: React.TableHTMLAttributes<HTMLTableElement>) => (
    <div className="marine-markdown-table" role="region" aria-label="可横向查看的数据表" tabIndex={0}>
      <table {...props}>{children}</table>
    </div>
  ),
};

const designSession: AgentConversationSummary = {
  id: 'foundry-cyclic10', title: '无靶蛋白环肽设计 · 10 残基',
  created_at: '2026-11-18T14:03:08+08:00', updated_at: '2026-11-18T14:03:08+08:00',
  latest_run_status: 'succeeded',
};
const designMessages: ConversationMessage[] = [
  { id: 'cyclic10-request', role: 'user', content: '帮我做一个不依赖靶蛋白的环肽单体测试。非常小的测试即可。' },
  { id: 'cyclic10-result', role: 'assistant', runId: designSession.id,
    content: '已生成一个 10 残基的单链环肽候选。模型推理耗时 19.87 秒，首尾 C–N 距离为 1.296 Å。首尾几何符合闭环条件，原始结构文件未显式记录闭环键。',
    executionLabel: '已完成 · 共享历史记录（只读）' },
];

const filledSession: AgentConversationSummary = {
  id: 'foundry-cyclic12', title: '环肽骨架与序列设计 · 12 残基',
  created_at: '2026-11-18T15:01:33+08:00', updated_at: '2026-11-18T15:01:33+08:00', latest_run_status: 'succeeded',
};
const filledMessages: ConversationMessage[] = [
  {id:'cyclic12-request', role:'user', content:'重新做一轮环肽设计，包含骨架设计、序列设计和填充，并展示结果。'},
  {id:'cyclic12-result',role:'assistant',runId:filledSession.id,content:'已生成 12 残基骨架和 4 条不同的候选序列。第一条 EVNEKGRVNEKG 已完成侧链填充，可查看结构并下载带首尾共价键的 SDF。',executionLabel:'已完成 · 共享历史记录（只读）'},
];
const plastocyaninSession: AgentConversationSummary = {
  id:'openfold-p00289', title:'菠菜质体蓝素 · OpenFold3 0.5.1 复测',
  created_at:'2026-11-18T16:58:21+08:00', updated_at:'2026-11-18T17:00:16+08:00', latest_run_status:'succeeded',
};
const plastocyaninMessages: ConversationMessage[] = [
  {id:'p00289-request',role:'user',content:'再重新做个测试'},
  {id:'p00289-result',role:'assistant',runId:plastocyaninSession.id,content:'使用 UniProt P00289 完整序列（168 个残基），经公共 ColabFold MSA 和本机 OpenFold3 0.5.1 完成预测。全流程 115 秒，其中 MSA 78.7 秒。平均 pLDDT 72.42，pTM 0.604。原子 pLDDT 第 10 百分位为 34.16，低于门控阈值 50，已阻止后续对接。',executionLabel:'计算已完成 · 质量门控未通过 · 共享历史记录（只读）'},
];
const designRecords = [
  {session:plastocyaninSession, messages:plastocyaninMessages, path:'refold-viewer.html?run=openfold-p00289', label:'查看结构与置信度'},
  {session:designSession, messages:designMessages, label:'查看设计结果',path:'foundry-design/'},
  {session:filledSession, messages:filledMessages, label:'查看设计结果',path:'foundry-cyclic12/'},
];
const recordFromHash = () => designRecords.find(record => location.hash === '#session/' + record.session.id);

const CAPABILITIES = [
  {
    icon: <Bot className="h-4 w-4 shrink-0 text-primary" />,
    label: '检索蛋白与酶的可靠证据',
    prompt: '帮我检索一个海洋微生物蛋白酶候选，整理序列来源、功能证据和下一步验证建议。',
  },
  {
    icon: <Target className="h-4 w-4 shrink-0 text-primary" />,
    label: '执行结构预测与质量检查',
    prompt: '帮我评估当前候选酶是否适合进行 OpenFold3 结构预测，并说明需要检查的质量指标。',
  },
  {
    icon: <Activity className="h-4 w-4 shrink-0 text-primary" />,
    label: '把计算结果整理成科研结论',
    prompt: '帮我把当前蛋白分析结果整理成可复核、可继续实验验证的科研报告。',
  },
];

function statusIcon(status?: string) {
  if (status === 'succeeded') return <CheckCircle2 size={16} className="text-emerald-300" />;
  if (status === 'partial') return <CircleAlert size={16} className="text-amber-300" />;
  if (status === 'failed') return <XCircle size={16} className="text-red-300" />;
  if (status === 'stopped') return <XCircle size={16} className="text-text-dim" />;
  if (status === 'running' || status === 'cancelling') return <Loader2 size={16} className="animate-spin text-primary" />;
  return <Clock3 size={16} className="text-text-dim" />;
}

// Older task reports may predate the accession field on structure_artifact.
// Keep those runs usable by recovering the UniProt accession from the prompt.
function extractUniProtAccession(value?: string | null) {
  if (!value) return null;
  return value.match(/\b(?:[A-Z][0-9][A-Z0-9]{4}|A0A[A-Z0-9]{7})\b/)?.[0] || null;
}

export default function MarineApp() {
  const [evidenceView,setEvidenceView] = useState<{runId:string;sourceId?:string}|null>(null);
  const [projectOpen, setProjectOpen] = useState(false);
  const [currentProject, setCurrentProject] = useState<ResearchProject | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [run, setRun] = useState<AgentRun | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [ligandStatuses, setLigandStatuses] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [stopRequestedId, setStopRequestedId] = useState<string | null>(null);
  const [rfdVisited, setRfdVisited] = useState(false);
  const [localId,setLocalId]=useState(()=>localDesign ? sessionStorage.getItem(designSessionKey)||newDesignSession() : '');
  const [designHistory,setDesignHistory]=useState<AgentConversationSummary[]>(()=>localDesign&&!publishedDesign?JSON.parse(localStorage.getItem('bce-design-history')||'[]'):[]);
  const [designNotes,setDesignNotes]=useState<ConversationMessage[]>([]);
  const [workspaceTool, setWorkspaceTool] = useState<'OpenFold3' | 'RFD3' | 'MPNN'>('OpenFold3');
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [vinaOpen, setVinaOpen] = useState(false);
  const [vinaMounted, setVinaMounted] = useState(false);
  const [vinaSourceRequest, setVinaSourceRequest] = useState(0);
  const [vinaSourceRunId, setVinaSourceRunId] = useState<string | null>(null);
  const [vinaResultRunId, setVinaResultRunId] = useState<string | null>(null);
  const vinaLaunchRef = useRef<HTMLButtonElement>(null);
  const vinaCloseRef = useRef<HTMLButtonElement>(null);
  const vinaFrameRef = useRef<HTMLIFrameElement>(null);
  const [designExample, setDesignExample] = useState(recordFromHash);
  useEffect(() => {
    const sync = () => setDesignExample(recordFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const leaveExample = () => {
    if (recordFromHash()) {
      window.history.replaceState(null, '', location.pathname + location.search);
      setDesignExample(undefined);
    }
  };
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<AgentConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [structureArtifact, setStructureArtifact] = useState<StructureArtifact | null>(null);
  const [viewerState, setViewerState] = useState({ url: '', status: 'loading' });
  const viewerLabel = viewerState.url === structureArtifact?.manifest_url ? ({ready: '已就绪', loading: '加载中', error: '加载失败，可重试'} as Record<string,string>)[viewerState.status] : '加载中';
  const [structureOpen, setStructureOpen] = useState(false);
  const [structureHost] = useState(() => document.createElement('div'));
  const structureDockRef = useRef<HTMLDivElement>(null);
  const [currentUser, setCurrentUser] = useState<MarineSessionUser | null>(null);
  const historyKey=publishedDesign?'bce-design-history:'+currentUser?.id:'bce-design-history';
  useEffect(()=>{if(publishedDesign){setDesignNotes([]);setDesignHistory(currentUser?JSON.parse(localStorage.getItem(historyKey)||'[]'):[])}},[historyKey]);
  const [authBooting, setAuthBooting] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [loginAccount, setLoginAccount] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const pollTimer = useRef<number | null>(null);
  const pollEpoch = useRef(0);
  const attachedVinaRuns = useRef(new Set<string>());
  const attachVinaRef = useRef<((runId: string) => Promise<void>) | null>(null);
  const eventCursor = useRef(0);
  const restoredConversationRef = useRef(false);
  const structureRequest = useRef(0);
  const structureSelection = useRef<string | null>(null);
  const structureAccession = structureArtifact?.accession || null;

  const stageEvents = useMemo(
    () => compactStageEvents(events),
    [events],
  );
  const dockingProgress = run?.mode === 'vina' ? vinaProgress(events, ligandStatuses, run.status) : null;
  const hasFoldProgress = !!openfoldProgress(events, run);

  const refreshHistory = async () => {
    if (!currentUser) return;
    setHistoryLoading(true);
    try {
      const result = await listAgentConversations();
      setHistory(result.conversations);
      return result.conversations;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取科研任务历史');
      return [];
    } finally {
      setHistoryLoading(false);
    }
  };

  const stopPolling = () => {
    pollEpoch.current += 1;
    if (pollTimer.current !== null) {
      window.clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  };

  useEffect(() => () => stopPolling(), []);

  useEffect(() => {
    if (vinaOpen) {
      vinaCloseRef.current?.focus();
      vinaFrameRef.current?.contentWindow?.postMessage({ type: 'vina-workspace-visible' }, window.location.origin);
      if (vinaSourceRunId) vinaFrameRef.current?.contentWindow?.postMessage({ type: 'vina-openfold-source', runId: vinaSourceRunId, requestId: vinaSourceRequest }, window.location.origin);
      if (vinaResultRunId) vinaFrameRef.current?.contentWindow?.postMessage({ type: 'vina-open-result', runId: vinaResultRunId, requestId: vinaSourceRequest }, window.location.origin);
    }
  }, [vinaOpen, vinaSourceRunId, vinaResultRunId, vinaSourceRequest]);

  const sendVinaContext = () => vinaFrameRef.current?.contentWindow?.postMessage({ type: 'vina-agent-context', conversationId, busy: loading }, window.location.origin);
  useEffect(() => { sendVinaContext(); }, [conversationId, loading, vinaOpen]);

  const viewDockingResult = (runId: string) => {
    setVinaSourceRunId(null);
    setVinaResultRunId(runId);
    setVinaSourceRequest(value => value + 1);
    setVinaMounted(true);
    setVinaOpen(true);
  };

  const viewStructureResult = async (runId: string) => {
    const request = ++structureRequest.current;
    const epoch = pollEpoch.current;
    structureSelection.current = runId;
    setStructureArtifact(null);
    setStructureOpen(false);
    setError('');
    try {
      const [record, report] = await Promise.all([getAgentRun(runId), getAgentReport(runId)]);
      if (request !== structureRequest.current || epoch !== pollEpoch.current) return;
      if (record.conversation_id !== conversationId) throw new Error('结构不属于当前会话，请重新选择记录。');
      if (!report.structure_artifact?.manifest_url || report.structure_artifact.status !== 'ready') throw new Error(report.structure_artifact?.reason || '这份结构暂不可用，请稍后重试。');
      setStructureArtifact({...report.structure_artifact, source_run_id: runId,
        accession: report.structure_artifact.accession || extractUniProtAccession(record.prompt)});
      setStructureOpen(true);
    } catch (reason) {
      if (request === structureRequest.current && epoch === pollEpoch.current) setError(reason instanceof Error ? reason.message : '无法读取结构结果');
    }
  };

  const useStructureForDocking = () => {
    if (!structureArtifact?.source_run_id || !structureArtifact?.manifest_url) return;
    setVinaSourceRunId(structureArtifact.source_run_id);
    setVinaResultRunId(null);
    setVinaSourceRequest(value => value + 1);
    setVinaMounted(true);
    setStructureOpen(false);
    setVinaOpen(true);
  };

  useEffect(() => {
    const receiveVinaMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== vinaFrameRef.current?.contentWindow) return;
      if (event.data?.type === 'vina-workspace-close') closeVina();
      if (event.data?.type === 'vina-run-submitted' && typeof event.data.runId === 'string' && /^[a-f0-9-]{36}$/i.test(event.data.runId)) void attachVinaRef.current?.(event.data.runId);
    };
    window.addEventListener('message', receiveVinaMessage);
    return () => window.removeEventListener('message', receiveVinaMessage);
  }, []);

  useLayoutEffect(() => {
    if (!structureArtifact?.manifest_url) return;
    const target = structureOpen ? document.body : structureDockRef.current;
    if (!target) return;
    target.appendChild(structureHost);
    structureHost.className = structureOpen
      ? 'fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-black'
      : 'h-full w-full';
    const previousOverflow = document.body.style.overflow;
    if (structureOpen) document.body.style.overflow = 'hidden';
    return () => {
      structureHost.remove();
      if (structureOpen) document.body.style.overflow = previousOverflow;
    };
  }, [structureArtifact?.manifest_url, structureOpen, structureHost]);

  const closeVina = () => {
    setVinaOpen(false);
    setWorkspaceOpen(false);
    vinaLaunchRef.current?.focus();
  };

  useEffect(() => {
    let cancelled = false;
    marineAuthApi.me().then((user) => {
      if (!cancelled) setCurrentUser(user);
    }).catch(() => {
      if (!cancelled) setShowLogin(true);
    }).finally(() => {
      if (!cancelled) setAuthBooting(false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (authBooting || !currentUser || restoredConversationRef.current) return;
    restoredConversationRef.current = true;
    void (async () => {
      const conversations = await refreshHistory();
      const savedConversationId = window.localStorage.getItem(ACTIVE_CONVERSATION_STORAGE_KEY);
      const savedConversationExists = savedConversationId && conversations?.some((item) => item.id === savedConversationId);
      // The local hint is useful for an exact restore, but the server list is
      // the durable source of truth. This fallback covers private browsing,
      // PWA relaunches, and browsers that evict localStorage under pressure.
      const restoreId = savedConversationExists ? savedConversationId : conversations?.[0]?.id;
      if (restoreId) void handleSelectHistory(restoreId);
    })();
  }, [authBooting, currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    if (conversationId) window.localStorage.setItem(ACTIVE_CONVERSATION_STORAGE_KEY, conversationId);

  }, [conversationId, currentUser]);

  const pollRun = async (runId: string, epoch = pollEpoch.current, failures = 0, vina = false) => {
    try {
      const [nextRun, nextEvents] = await Promise.all([
        getAgentRun(runId, vina),
        getAgentEvents(runId, eventCursor.current),
      ]);
      if (epoch !== pollEpoch.current) return;
      if (failures) setError('');
      setRun(nextRun);
      if (nextRun.continuation_of) setMessages(current => current.map(message => message.continueRunId === nextRun.continuation_of ? { ...message, continueRunId: undefined } : message));
      if (nextRun.conversation_id) setConversationId(nextRun.conversation_id);
      if (nextEvents.events.length) {
        eventCursor.current = nextEvents.events[nextEvents.events.length - 1].id;
        setEvents((current) => [...current, ...nextEvents.events]);
      }
      if (isTerminalRun(nextRun.status)) {
        const report = await getAgentReport(runId);
        if (epoch !== pollEpoch.current) return;
        setLigandStatuses(Object.fromEntries((report.vina?.results || []).map(item => [item.id, item.status])));
        if (!structureSelection.current || structureSelection.current === runId) setStructureArtifact(report.structure_artifact ? {...report.structure_artifact, source_run_id: runId, accession: report.structure_artifact.accession || extractUniProtAccession(nextRun.prompt)} : null);
        // Keep the viewer mounted in the task panel so the structure and
        // confidence plots preload before the user expands them.
        if (!structureSelection.current && report.status === 'succeeded' && report.structure_artifact?.manifest_url) setStructureOpen(false);
        setMessages((current) => upsertRunResult(current, {
            id: `${runId}-result`,
            runId,
            role: 'assistant',
            hasClaimEvidence: !!report.has_claim_evidence,
            ...(report.structure_artifact ? {structureRunId: runId} : {}),
            ...(report.execution?.kind !== 'dialogue' && report.execution?.label ? {executionLabel: report.execution.label} : {}),
            ...(nextRun.can_continue ? { continueRunId: runId } : {}),
            ...(nextRun.mode === 'vina' && report.vina?.results?.some(item => item.status === 'succeeded') ? { vinaRunId: runId } : {}),
            content: report.status !== 'failed'
              ? report.final_text || (report.status === 'stopped' ? '任务已停止。' : '任务已完成，但 Agent 没有返回可展示的文字报告。')
              : `任务执行失败：${report.error || nextRun.error || '未知错误'}`,
          }));
        setLoading(false);
        stopPolling();
        void refreshHistory();
        return;
      }
      pollTimer.current = window.setTimeout(() => void pollRun(runId, epoch, 0, vina), 1200);
    } catch (reason) {
      if (epoch !== pollEpoch.current) return;
      const status = (reason as Error & { status?: number }).status;
      if (status === 401 || status === 403) {
        setError('登录已失效，请重新登录；后台任务继续运行。'); setLoading(false); stopPolling(); return;
      }
      setError('进度连接暂时中断，正在自动重连；后台任务继续运行。');
      pollTimer.current = window.setTimeout(() => void pollRun(runId, epoch, failures + 1, vina), Math.min(10000, 1500 * (failures + 1)));
    }
  };

  const handleSend = async (prompt: string) => {
    if (!currentUser) {
      setShowLogin(true);
      return;
    }
    if (loading || (run && !isTerminalRun(run.status))) return;
    setError('');
    setLoading(true);
    structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
    setMessages((current) => [...current, { id: `${Date.now()}-user`, role: 'user', content: prompt }]);
    eventCursor.current = 0;
    setEvents([]);
    setLigandStatuses({});
    try {
      const created = await createAgentRun(prompt, 'auto', conversationId);
      if (created.conversation_id) setConversationId(created.conversation_id);
      setRun({ id: created.run_id, prompt, mode: 'auto', status: created.status, current_stage: 'queued', created_at: created.created_at });
      void refreshHistory();
      await pollRun(created.run_id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法创建科研任务');
      setMessages((current) => [...current, { id: `${Date.now()}-error`, role: 'assistant', content: '科研任务没有成功提交，请检查 Agent API 和服务状态。' }]);
      setLoading(false);
    }
  };

  const handleManualStart = async (accession: string, ligands: WorkflowLigand[]) => {
    if (!currentUser) {
      setShowLogin(true);
      return;
    }
    setError('');
    setLoading(true);
    structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
    const prompt = `手动选择 UniProt ${accession}，执行 MSA 与 OpenFold3 结构预测${ligands.length ? `，联合输入 ${ligands.length} 个配体` : ''}。`;
    setMessages((current) => [...current, { id: `${Date.now()}-user`, role: 'user', content: prompt }]);
    eventCursor.current = 0;
    setEvents([]);
    setLigandStatuses({});
    setStructureArtifact(null);
    try {
      const created = await createManualOpenFoldRun(accession, ligands, conversationId);
      if (created.conversation_id) setConversationId(created.conversation_id);
      setRun({ id: created.run_id, prompt, mode: 'manual_openfold', status: created.status, current_stage: 'queued', created_at: created.created_at });
      void refreshHistory();
      await pollRun(created.run_id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法创建结构预测任务');
      setMessages((current) => [...current, { id: `${Date.now()}-error`, role: 'assistant', content: '结构预测任务没有成功提交，请检查 Agent API 和服务状态。' }]);
      setLoading(false);
    }
  };

  const continueSubmitting = useRef(false);
  const handleContinue = async (sourceRunId: string) => {
    if (!currentUser) { setShowLogin(true); return; }
    if (continueSubmitting.current || loading || (run && !isTerminalRun(run.status))) return;
    continueSubmitting.current = true;
    setLoading(true); setError('');
    try {
      const created = await continueAgentRun(sourceRunId);
      stopPolling(); eventCursor.current = 0;
      setConversationId(created.conversation_id || conversationId);
      setMessages(current => [...current.map(message => message.continueRunId === sourceRunId ? { ...message, continueRunId: undefined } : message),
        { id: `${created.run_id}-user`, role: 'user', content: '继续上次任务', runId: created.run_id }]);
      setEvents([]); setLigandStatuses({}); setStructureArtifact(null);
      setRun({ id: created.run_id, prompt: '继续上次任务', mode: 'general', status: created.status, current_stage: 'queued', created_at: created.created_at });
      void refreshHistory();
      await pollRun(created.run_id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '继续请求未成功，请重试。');
      setLoading(false);
    } finally { continueSubmitting.current = false; }
  };

  const handleStop = async () => {
    if (!run || isTerminalRun(run.status) || run.status === 'cancelling' || stopRequestedId === run.id) return;
    const runId = run.id, epoch = pollEpoch.current;
    setStopRequestedId(runId);
    setError('');
    try {
      const response = await cancelAgentRun(runId);
      if (epoch !== pollEpoch.current) return;
      setRun(current => current?.id === runId && !isTerminalRun(current.status) ? { ...current, status: response.status, current_stage: response.status === 'cancelling' ? 'cancelling' : current.current_stage } : current);
    } catch (reason) {
      if (epoch === pollEpoch.current) setError(reason instanceof Error ? reason.message : '停止请求未送达，请重试；任务仍在运行。');
    } finally {
      setStopRequestedId(current => current === runId ? null : current);
    }
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoginError('');
    try {
      const user = await marineAuthApi.login(loginAccount.trim(), loginPassword);
      setCurrentUser(user);
      setShowLogin(false);
      setLoginPassword('');
      setError('');
      const result = await listAgentConversations();
      setHistory(result.conversations);
    } catch (reason) {
      setLoginError(reason instanceof Error ? reason.message : '登录失败，请检查账号和密码');
    }
  };

  const handleLogout = async () => {
    setVinaOpen(false);
    setVinaMounted(false);
    setVinaSourceRunId(null);
    setVinaResultRunId(null);
    try { await marineAuthApi.logout(); } catch { /* session may already be expired */ }
    stopPolling();
    setCurrentUser(null);
    setHistory([]);
    structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
    setConversationId(null);
    setCurrentProject(null);
    setEvents([]);
    setMessages([]);
    setStructureArtifact(null);
    restoredConversationRef.current = false;
    window.localStorage.removeItem(ACTIVE_CONVERSATION_STORAGE_KEY);
    setShowLogin(true);
  };

  const handleCreate = () => {
    if(localDesign){setLocalId(newDesignSession());setDesignNotes([])}
    stopPolling();
    setHistoryOpen(false);
    structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
    setConversationId(null);
    setCurrentProject(null);
    setEvents([]);
    setMessages([]);
    setStructureArtifact(null);
    setStructureOpen(false);
    restoredConversationRef.current = true;
    window.localStorage.removeItem(ACTIVE_CONVERSATION_STORAGE_KEY);
    setError('');
    setLoading(false);
    eventCursor.current = 0;
  };

  const handleSelectHistory = async (selectedConversationId: string) => {
    stopPolling();
    const epoch = pollEpoch.current;
    setHistoryOpen(false);
    setError('');
    setLoading(true);
    structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
    try {
      const conversation = await getAgentConversation(selectedConversationId);
      if (epoch !== pollEpoch.current) return;
      setCurrentProject(conversation.project || null);
      const selected = conversation.runs.at(-1) as AgentRun | undefined;
      const runId = selected?.id;
      if (!selected || !runId) {
        setConversationId(selectedConversationId);
        structureRequest.current += 1; structureSelection.current = null;
    setStructureArtifact(null); setStructureOpen(false);
    setRun(null);
        setEvents([]);
        setStructureArtifact(null);
        setMessages(restoreConversationMessages(conversation.messages, conversation.runs));
        setLoading(false);
        return;
      }
      const eventResult = await getAgentEvents(runId, 0);
      if (epoch !== pollEpoch.current) return;
      eventCursor.current = eventResult.events.at(-1)?.id || 0;
      setRun(selected);
      setConversationId(selectedConversationId);
      setEvents(eventResult.events);
      const report = isTerminalRun(selected.status) ? await getAgentReport(runId) : null;
      if (epoch !== pollEpoch.current) return;
      setLigandStatuses(Object.fromEntries((report?.vina?.results || []).map(item => [item.id, item.status])));
      setStructureArtifact(report?.structure_artifact ? {...report.structure_artifact, source_run_id: runId, accession: report.structure_artifact.accession || extractUniProtAccession(selected.prompt)} : null);
      setStructureOpen(false);
      setMessages(restoreConversationMessages(conversation.messages, conversation.runs));
      void refreshHistory();
      if (!isTerminalRun(selected.status)) {
        await pollRun(runId, epoch, 0, selected.mode === 'vina');
      } else {
        setLoading(false);
      }
    } catch (reason) {
      if (epoch !== pollEpoch.current) return;
      setError(reason instanceof Error ? reason.message : '无法恢复科研对话');
      setLoading(false);
    }
  };

  attachVinaRef.current = async (runId: string) => {
    if (!currentUser || attachedVinaRuns.current.has(runId)) return;
    attachedVinaRuns.current.add(runId);
    const epoch = pollEpoch.current;
    try {
      // Read the authoritative record through the authenticated API, rather
      // than trusting conversation IDs or task status from an iframe message.
      const record = await getAgentRun(runId, true);
      if (epoch !== pollEpoch.current) return;
      if (record.mode !== 'vina' || !record.conversation_id) throw new Error('对接任务未能关联会话，请从任务历史恢复。');
      if (conversationId && record.conversation_id !== conversationId) { void refreshHistory(); return; }
      setVinaSourceRunId(null); setVinaResultRunId(null);
      await handleSelectHistory(record.conversation_id);
    } catch (reason) {
      attachedVinaRuns.current.delete(runId);
      if (epoch === pollEpoch.current) setError(reason instanceof Error ? reason.message : '无法同步对接任务');
    }
  };

  const visibleMessages = designExample?.messages ?? (localDesign && designNotes.length ? [...messages,...designNotes]:messages);
  const sidebarHistory = useMemo(() => [...designHistory,...history, ...designRecords.map(record => record.session)].sort(
    (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)
  ), [history,designHistory]);

  return (
    <div className="relative flex h-dvh min-h-screen w-full overflow-hidden bg-bg-base font-sans text-text-main">
      <CanvasNebula />
      <main inert={vinaOpen || projectOpen || !!evidenceView} className="relative z-10 flex min-w-0 flex-1 flex-col bg-surface/10 backdrop-blur-[4px]">
        <header className="relative z-20 flex items-center bg-transparent px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] md:px-6">
          <button type="button" onClick={() => setHistoryOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary transition-colors hover:bg-primary/20" title="打开对话记录" aria-label="打开对话记录"><Menu size={22} /></button>
          {currentUser && <button type="button" onClick={() => setProjectOpen(true)} className="ml-3 flex min-w-0 max-w-[45%] items-center gap-1.5 rounded-full border border-white/10 px-3 py-2 text-xs text-text-dim hover:text-text-main" aria-label="打开研究项目"><FolderOpen size={15} className="shrink-0"/><span className="truncate">{currentProject?.name || '研究项目'}</span></button>}
          <div className="ml-auto flex items-center">
            <button type="button" onClick={() => { leaveExample(); handleCreate(); }} disabled={loading} className="rounded-full border border-primary/30 bg-primary/10 p-2 text-primary transition-colors hover:bg-primary/20 disabled:opacity-40" title="重新对话" aria-label="重新对话"><SquarePen size={18} /></button>
            {currentUser && <button type="button" onClick={() => void handleLogout()} className="ml-3 hidden max-w-[130px] truncate rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-text-dim hover:border-primary/30 hover:text-text-main sm:block" title="退出登录">{currentUser.displayName || currentUser.account} · 退出</button>}
            <button type="button" onClick={() => setWorkspaceOpen(value => !value)} className={`ml-3 rounded-full border p-2 transition-colors ${workspaceOpen ? 'border-cyan-300/50 bg-cyan-300/10 text-cyan-100' : 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20'}`} title="打开工作区" aria-label="打开工作区"><Sparkles size={18} /></button>
          </div>
        </header>

        <section className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 md:px-8">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
            {visibleMessages.length === 0 ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                <div className="doho-loader-wrapper eyoson-loader-wrapper" aria-label="EYOSON">
                  <div className="doho-loader" />
                  {['E', 'Y', 'O', 'S', 'O', 'N'].map((letter) => <span className="doho-letter" key={letter}>{letter}</span>)}
                </div>
                <div className="mt-8 flex w-full max-w-[320px] flex-col space-y-3 px-4">
                  {CAPABILITIES.map((item, index) => <motion.button key={item.label} type="button" onClick={() => void handleSend(item.prompt)} disabled={loading} initial={{ opacity: 0, x: -15 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + index * 0.2, duration: 0.4, ease: 'easeOut' }} className="flex items-center gap-2.5 self-start rounded-2xl rounded-tl-sm border border-white/5 bg-surface/80 px-3.5 py-2.5 text-left text-[14px] text-text-main shadow-sm backdrop-blur-md transition hover:border-primary/30 hover:bg-surface disabled:opacity-50">{item.icon}<span>{item.label}</span></motion.button>)}
                </div>
              </div>
            ) : visibleMessages.map((message) => (
              <div key={message.id} className={`marine-message-row ${message.role === 'user' ? 'marine-message-row-user' : 'marine-message-row-assistant'}`}>
                <div className={`marine-message-content ${message.role === 'user' ? 'marine-user-message' : 'marine-assistant-message'}`}>
                  {message.role === 'assistant' ? (
                    <div className="marine-markdown">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{...marineMarkdownComponents, a: ({href,children,title}) => {
                        const match=href?.match(/^#evidence-(E[1-9][0-9]*)$/);
                        if(match && message.runId && message.hasClaimEvidence) return <button type="button" aria-label={`查看依据 ${match[1].slice(1)}`} onClick={()=>setEvidenceView({runId:message.runId!,sourceId:match[1]})} className="mx-0.5 inline-flex min-h-7 min-w-7 items-center justify-center rounded-md bg-primary/10 px-1 text-xs text-primary hover:bg-primary/20">{children}</button>;
                        return <a href={href} title={title}>{children}</a>;
                      }}}>{failureSummary(message.content) || message.content}</ReactMarkdown>
                      {failureSummary(message.content) && <details className="mt-2 text-xs text-text-dim"><summary className="cursor-pointer">错误详情</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px]">{message.content}</pre></details>}
                      {message.hasClaimEvidence && message.runId && <button type="button" onClick={()=>setEvidenceView({runId:message.runId!})} className="mt-2 block text-xs text-primary hover:underline">查看结论依据</button>}
                      {message.executionLabel && <p className="mt-2 text-[11px] text-text-dim">{message.executionLabel}</p>}
                      {designExample && message.runId === designExample.session.id && <a href={import.meta.env.BASE_URL + designExample.path} className="mr-2 mt-3 inline-flex min-h-11 items-center rounded-xl border border-cyan-300/25 px-4 py-2 text-xs text-cyan-100 hover:bg-cyan-300/10">{designExample.label}</a>}
                      {message.structureRunId && <button type="button" onClick={() => void viewStructureResult(message.structureRunId!)} className="mr-2 mt-3 min-h-11 rounded-xl border border-cyan-300/25 px-4 py-2 text-xs text-cyan-100 hover:bg-cyan-300/10">查看这份结构与置信度</button>}
                      {message.continueRunId && <button type="button" onClick={() => void handleContinue(message.continueRunId!)} disabled={loading || Boolean(run && !isTerminalRun(run.status))} className="mr-2 mt-3 min-h-11 rounded-xl border border-cyan-300/25 bg-cyan-300/[.06] px-4 py-2 text-xs text-cyan-100 hover:bg-cyan-300/10 disabled:opacity-40">继续任务</button>}
                      {message.vinaRunId && <button type="button" onClick={() => viewDockingResult(message.vinaRunId!)} className="mt-3 min-h-11 rounded-xl border border-amber-300/25 bg-amber-300/[.06] px-4 py-2 text-xs text-amber-100 hover:bg-amber-300/10">查看对接结果 · 3D 姿态 →</button>}
                    </div>
                  ) : <p className="marine-user-text">{message.content}</p>}
                </div>
              </div>
            ))}
            {!designExample && run && (hasScientificActivity(run.mode, events) || !isTerminalRun(run.status) || run.status !== 'succeeded') && (
              <section className="rounded-2xl border border-border-main bg-surface/65 p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-text-main">执行过程</p>
                    <p className="mt-1 text-[10px] text-text-dim">{run.mode === 'vina' ? (run.status === 'queued' ? '等待本机计算' : run.current_stage === 'input_validation' ? '检查输入' : run.current_stage === 'vina_worker' ? '提交本机计算' : isTerminalRun(run.status) ? '对接已结束' : '本机分子对接') : '实时执行记录'}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-text-dim">{statusIcon(run.status)}{statusLabel(run.status)}</div>
                </div>
                {dockingProgress && dockingProgress.total > 0 && <div className="mt-3" aria-live="polite"><p className="text-xs text-text-dim">已结束 {dockingProgress.completed} / {dockingProgress.total} 个对接任务{dockingProgress.active ? ` · 运行中 ${dockingProgress.active}` : ''}{dockingProgress.failed ? ` · 失败 ${dockingProgress.failed}` : ''}</p><div role="progressbar" aria-label="对接任务完成进度" aria-valuemin={0} aria-valuemax={dockingProgress.total} aria-valuenow={dockingProgress.completed} className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-cyan-300 transition-[width]" style={{width:`${dockingProgress.completed / dockingProgress.total * 100}%`}} /></div></div>}
                {hasFoldProgress ? <div className="mt-3"><OpenFoldProgress events={events} run={run} /></div> : <details key={run.id + (isTerminalRun(run.status) ? '-ended' : '-active')} open={!isTerminalRun(run.status)} className="mt-3"><summary className="cursor-pointer text-xs text-text-dim">执行详情 · {stageEvents.length} 条记录</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {stageEvents.length === 0 ? <p className="text-xs text-text-dim">任务已提交，正在等待第一条执行事件。</p> : stageEvents.map((event) => {
                    const eventStatus = eventDisplayStatus(event, run?.status, ligandStatuses);
                    return (
                      <div key={event.id} className="flex items-start gap-2 rounded-lg border border-border-main/70 bg-bg-base/35 px-3 py-2 text-xs">
                        <div className="mt-0.5">{statusIcon(eventStatus)}</div>
                        <div className="min-w-0 break-words"><p className="break-words text-text-main">{eventLabel(event)}{event.payload.ligand_id ? ` · ${String(event.payload.ligand_id)} · ${statusLabel(eventStatus)}` : ''}</p><p className="mt-0.5 text-[10px] text-text-dim">{new Date(event.created_at).toLocaleTimeString()}</p></div>
                      </div>
                    );
                  })}
                </div></details>}
                {structureArtifact?.manifest_url && (
                  <button type="button" onClick={() => setStructureOpen(true)} className="mt-4 flex w-full items-center justify-between rounded-xl border border-emerald-300/25 bg-emerald-300/[0.06] px-4 py-3 text-left transition hover:border-emerald-300/45 hover:bg-emerald-300/10">
                    <span><span className="block text-xs font-medium text-emerald-100">全屏查看结构</span><span className="mt-1 block text-[10px] text-slate-500">3D 结构 · pLDDT · PAE · {viewerLabel}</span></span><Maximize2 size={15} className="text-emerald-200" />
                  </button>
                )}
                {structureArtifact?.manifest_url && <button type="button" onClick={useStructureForDocking} className="mt-2 min-h-11 w-full rounded-xl border border-amber-300/25 bg-amber-300/[.06] px-4 py-3 text-left text-xs text-amber-100 hover:bg-amber-300/10">用此结构进行分子对接 →</button>}
              </section>
            )}
            {!designExample && error && <div className="flex items-center gap-2 rounded-xl border border-red-300/20 bg-red-300/5 px-4 py-3 text-xs text-red-200"><CircleAlert size={15} />{error}</div>}
          </div>
        </section>
        {!designExample && <InputArea onSend={handleSend} disabled={loading} onStop={handleStop} taskState={run && !isTerminalRun(run.status) ? (run.status === 'cancelling' || stopRequestedId === run.id ? 'cancelling' : 'running') : loading ? 'submitting' : 'idle'} />
        }
      </main>

      {evidenceView && currentUser && <ClaimEvidencePanel runId={evidenceView.runId} sourceId={evidenceView.sourceId} onClose={()=>setEvidenceView(null)}/>}
      {projectOpen && currentUser && <ResearchProjectPanel current={currentProject} conversationId={conversationId} busy={loading} onClose={() => setProjectOpen(false)} onLinked={setCurrentProject} onConversation={id => { leaveExample(); void handleSelectHistory(id); }} />}
      <MarineRunSidebar open={historyOpen} conversations={sidebarHistory} activeId={designExample?.session.id ?? conversationId ?? localId} loading={historyLoading} onClose={() => setHistoryOpen(false)} onCreate={() => { leaveExample(); handleCreate(); }} onSelect={(id) => { if(localDesign && designHistory.some(s=>s.id===id)){leaveExample();setLocalId(id);sessionStorage.setItem(designSessionKey,id);setDesignNotes([]);setRfdVisited(true);setWorkspaceTool('RFD3');setWorkspaceOpen(true);setHistoryOpen(false);return;} if (designRecords.some(record => record.session.id === id)) { location.hash = '#session/' + id; setHistoryOpen(false); return; } leaveExample(); void handleSelectHistory(id); }} />

      {structureArtifact?.manifest_url && createPortal(<Suspense fallback={<div className="flex h-full min-h-40 items-center justify-center bg-[#090b0f] text-sm text-slate-400">正在加载结构查看器…</div>}><StructureViewerPreview manifestUrl={structureArtifact.manifest_url} onStatusChange={(url, status) => setViewerState({url, status})} accession={structureAccession} mode={structureOpen ? 'full' : 'compact'} onClose={() => setStructureOpen(false)} onToggleFullscreen={() => setStructureOpen(value => !value)} onUseForDocking={useStructureForDocking} /></Suspense>, structureHost)}

      {authBooting && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#070b12]/95 backdrop-blur-sm"><div className="flex flex-col items-center gap-3 text-center"><Loader2 className="animate-spin text-cyan-300" size={28} /><p className="text-sm text-slate-100">正在恢复科研工作台会话</p><p className="text-[11px] text-slate-500">仅首次登录需要输入账号密码</p></div></div>}

      {showLogin && !authBooting && !currentUser && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
        <form onSubmit={handleLogin} className="login-form-container mx-auto w-full max-w-md">
          <div className="login-content-z">
            <div className="flex flex-col items-center mb-4">
              <div className="relative mb-5 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-primary/30 bg-gradient-to-br from-primary/20 to-transparent shadow-[0_0_30px_rgba(103,232,249,0.15)]"><div className="absolute inset-0 rounded-full bg-primary/10" /><Lock size={32} className="relative z-10 text-primary" /></div>
              <p className="login-heading">EYOSON</p>
              <p className="login-subheading">生物工程智能平台</p>
            </div>
            <div className="space-y-5">
              <div className="login-field group"><User className="login-input-icon" /><input type="text" placeholder="登录账号" className="login-input-field" value={loginAccount} onChange={(event) => setLoginAccount(event.target.value)} autoComplete="username" required /></div>
              <div className="login-field group"><Lock className="login-input-icon" /><input type="password" placeholder="安全口令" className="login-input-field" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} autoComplete="current-password" required /></div>
            </div>
            {loginError && <p className="mt-5 rounded-xl border border-accent/20 bg-accent/10 py-2.5 text-center text-[12px] font-medium text-accent">{loginError}</p>}
            <div className="login-btn-row"><button type="submit" className="premium-login-btn group/btn"><div className="premium-login-btn-inner">进入 EYOSON <ChevronRight size={20} className="text-primary" /></div></button></div>
          </div>
        </form>
      </div>}

      <ResearchWorkspace subtitle={workspaceTool} open={workspaceOpen} inert={vinaOpen} onClose={() => setWorkspaceOpen(false)} footer={workspaceTool === 'OpenFold3' && <button ref={vinaLaunchRef} type="button" onClick={() => { setVinaMounted(true); setVinaOpen(true); }} className="flex w-full items-center justify-between rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-4 py-3 text-left transition hover:border-amber-300/45 hover:bg-amber-300/10"><span><span className="block text-xs font-medium text-amber-100">打开 Vina 工作台</span><span className="mt-1 block text-[10px] text-slate-500">应用内对接 · 保留对话与当前进度</span></span><Maximize2 size={15} className="text-amber-200" /></button>}>
        {expanded => <><nav aria-label="科研工具" className="mb-5 flex gap-1 rounded-xl border border-white/10 p-1">{(['RFD3', 'MPNN', 'OpenFold3'] as const).map(tool => <button key={tool} type="button" disabled={tool === 'MPNN' && !localDesign} title={tool} aria-pressed={workspaceTool === tool} onClick={() => { if (tool !== 'OpenFold3') setRfdVisited(true); setWorkspaceTool(tool); }} className={`flex-1 rounded-lg py-2 text-xs disabled:opacity-35 ${workspaceTool === tool ? 'bg-cyan-200/15 text-cyan-100' : 'text-text-dim'}`}>{tool}</button>)}</nav>
        {rfdVisited && (!publishedDesign||currentUser) && <div hidden={workspaceTool === 'OpenFold3'}><DesignJobs key={(currentUser?.id??'')+(localId || conversationId || 'draft')} session={localId || conversationId || 'draft'} tool={workspaceTool} expanded={expanded} onMode={()=>setWorkspaceTool('MPNN')} onSummary={rows=>{
            if(!rows.length)return;
            const first=rows[rows.length-1], latest=rows[0];
            const title=first.request.name?'序列设计 · '+first.request.name:'骨架与序列设计 · '+(first.request.spec?.length??'')+' 残基';
            const record:AgentConversationSummary={id:localId,title,created_at:new Date(first.created*1000).toISOString(),updated_at:new Date(latest.created*1000).toISOString(),latest_run_status:latest.status==='done'?'succeeded':latest.status==='failed'?'failed':'running'};
            setDesignHistory(old=>{if(JSON.stringify(old.find(x=>x.id===localId))===JSON.stringify(record))return old;const next=[record,...old.filter(x=>x.id!==localId)];localStorage.setItem(historyKey,JSON.stringify(next));return next});
            setDesignNotes(rows.slice().reverse().map(row=>({id:row.id,role:'assistant',content:(row.request.name??row.request.model??'RFD3')+' · '+row.id.slice(0,8)+' · '+({done:'已完成',queued:'排队中',running:'运行中',failed:'失败'}[row.status])+(row.result?.sequences?' · '+row.result.sequences.length+' 条候选序列':'')})));
          }}/></div>}
        <div hidden={workspaceTool !== 'OpenFold3'}><div className={expanded ? 'grid min-w-0 gap-7 lg:grid-cols-[minmax(0,1fr)_320px]' : 'grid min-w-0 gap-5'}>
          <div className="min-w-0"><StructureWorkflowPanel embedded onClose={() => setWorkspaceOpen(false)} onStart={handleManualStart} busy={loading} /></div>
          <div className="min-w-0">
          <div className="rounded-xl border border-border-main bg-bg-base/45 p-4">
            <p className="text-[10px] uppercase tracking-[2px] text-text-dim">当前任务</p>
            <div className="mt-3 flex items-center gap-2 text-sm text-text-main">{statusIcon(run?.status)} {statusLabel(run?.status)}</div>
            {run?.runtime_seconds != null && <p className="mt-2 text-xs text-text-dim">运行时间 {run.runtime_seconds.toFixed(1)} 秒</p>}
          </div>
          <div className="mt-5 flex items-center justify-between"><p className="text-[10px] uppercase tracking-[2px] text-text-dim">执行过程</p><ShieldCheck size={15} className="text-emerald-200" /></div>
          <div className="mt-3 space-y-3">
            {hasFoldProgress && run ? <OpenFoldProgress events={events} run={run} /> : stageEvents.length === 0 ? <p className="rounded-xl border border-dashed border-border-main p-4 text-xs text-text-dim">提交任务后显示执行记录。</p> : stageEvents.map((event) => <div key={event.id} className="flex items-start gap-2 text-xs text-text-dim"><div className="mt-0.5">{statusIcon(eventDisplayStatus(event, run?.status, ligandStatuses))}</div><div><p className="text-text-main">{eventLabel(event)}{event.payload.ligand_id ? ` · ${String(event.payload.ligand_id)} · ${statusLabel(eventDisplayStatus(event, run?.status, ligandStatuses))}` : ''}</p><p className="mt-0.5 text-[10px]">{new Date(event.created_at).toLocaleTimeString()}</p></div></div>)}
          </div>
          {structureArtifact?.manifest_url && <button type="button" onClick={() => setStructureOpen(true)} className="mt-3 flex w-full items-center justify-between rounded-xl border border-emerald-300/25 bg-emerald-300/[0.06] px-4 py-3 text-left transition hover:border-emerald-300/45 hover:bg-emerald-300/10"><span><span className="block text-xs font-medium text-emerald-100">查看结构与置信度</span><span className="mt-1 block text-[10px] text-slate-500">3D 结构 · pLDDT · PAE · {viewerLabel}</span></span><Maximize2 size={15} className="text-emerald-200" /></button>}
          {structureArtifact?.manifest_url && <div ref={structureDockRef} className="mt-4 h-[360px] overflow-hidden rounded-xl border border-white/10 bg-[#090b0f] shadow-xl" />}
          {structureArtifact?.manifest_url && <button type="button" onClick={useStructureForDocking} className="mt-2 min-h-11 w-full rounded-xl border border-amber-300/25 bg-amber-300/[.06] px-4 py-3 text-left text-xs text-amber-100 hover:bg-amber-300/10">用此结构进行分子对接 →</button>}
          <div className="mt-5 rounded-xl border border-border-main bg-bg-base/60 p-4 text-xs leading-5 text-text-dim">结果只代表当前输入、数据库版本、结构和参数下的计算证据。序列相似性、结构置信度和 Vina 分数都不能直接等同于酶活或生产性能。</div>
          </div>
        </div></div></>}
      </ResearchWorkspace>
      {vinaMounted && currentUser && <div hidden={!vinaOpen} className="fixed inset-0 z-[85] bg-bg-base" onKeyDown={(event) => { if (event.key === 'Escape') closeVina(); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="vina-workspace-title" className="flex h-full min-h-0 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 pb-3 pt-[max(.75rem,env(safe-area-inset-top))]">
            <div className="min-w-0"><h2 id="vina-workspace-title" className="text-sm font-medium text-amber-100">AutoDock Vina</h2><p className="mt-1 text-[11px] text-text-dim">科研工作区 · 分子对接</p></div>
            <button ref={vinaCloseRef} type="button" onClick={closeVina} className="flex min-h-11 items-center gap-2 rounded-lg border border-white/15 px-3 text-xs text-text-main hover:bg-white/5"><X size={16} />收起工作台</button>
          </header>
          <iframe ref={vinaFrameRef} onLoad={() => { sendVinaContext(); const runId = vinaResultRunId || vinaSourceRunId; if (runId) vinaFrameRef.current?.contentWindow?.postMessage({type: vinaResultRunId ? 'vina-open-result' : 'vina-openfold-source', runId, requestId: vinaSourceRequest}, window.location.origin); }} title="AutoDock Vina 分子对接工作台" src={`${import.meta.env.BASE_URL}vina-workbench.html?embedded=1&v=20261031-task-stop`} className="min-h-0 w-full flex-1 border-0" allow="fullscreen" />
        </section>
      </div>}
    </div>
  );
}
