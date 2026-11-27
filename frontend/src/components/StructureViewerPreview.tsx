import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Copy, Download, Info, Loader2, Maximize2, RefreshCw, Rotate3d, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import './structureViewer.css';
import ConfidencePlots, { type ConfidencePayload } from './ConfidencePlots';
import { getUniProtSequence } from '../services/marineAgentService';
import {
  loadArtifactManifest,
  mergeMetrics,
  validateMmcif,
  type LoadedStructureArtifact,
  type StructureMetrics,
} from '../services/structureArtifact';

type PreviewStatus = 'loading' | 'ready' | 'error';

const BASE_URL = import.meta.env.BASE_URL || '/';
const DEFAULT_MANIFEST_URL = new URLSearchParams(window.location.search).get('structure-manifest')
  || import.meta.env.VITE_STRUCTURE_ARTIFACT_MANIFEST_URL
  || `${BASE_URL}structure-preview/manifest.json`;

interface StructureViewerPreviewProps {
  manifestUrl?: string;
  accession?: string | null;
  onClose?: () => void;
  mode?: 'full' | 'compact';
  onToggleFullscreen?: () => void;
  onUseForDocking?: () => void;
  onStatusChange?: (manifestUrl: string, status: PreviewStatus) => void;
}

function formatMetric(value: number | undefined, digits = 2) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '未提供';
}

export default function StructureViewerPreview({ manifestUrl = DEFAULT_MANIFEST_URL, accession, onClose, mode = 'full', onToggleFullscreen, onUseForDocking, onStatusChange }: StructureViewerPreviewProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const pluginRef = useRef<any>(null);
  const [status, setStatus] = useState<PreviewStatus>('loading');
  const [statusText, setStatusText] = useState('准备结构查看器');
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [metrics, setMetrics] = useState<StructureMetrics>({});
  const [artifact, setArtifact] = useState<LoadedStructureArtifact | null>(null);
  const [quality, setQuality] = useState({ atomCount: 0, residueCount: 0, confidenceCount: 0, chainCount: 0 });
  const [confidence, setConfidence] = useState<ConfidencePayload | null>(null);
  const statusCallback = useRef(onStatusChange);
  statusCallback.current = onStatusChange;
  const [panel, setPanel] = useState<'pae' | 'plddt' | 'details'>('pae');
  const [timings, setTimings] = useState({ engine: 0, data: 0, render: 0 });
  const [loadedMs, setLoadedMs] = useState<number | null>(null);
  const [sequence, setSequence] = useState<string | null>(null);
  const [sequenceLoading, setSequenceLoading] = useState(false);
  const [sequenceError, setSequenceError] = useState('');
  const [copied, setCopied] = useState<'accession' | 'sequence' | null>(null);

  useEffect(() => {
    if (!accession) {
      setSequence(null);
      setSequenceError('');
      return undefined;
    }
    let disposed = false;
    setSequenceLoading(true);
    setSequenceError('');
    void getUniProtSequence(accession).then((result) => {
      if (disposed) return;
      if (result.status !== 'succeeded' || !result.sequence) throw new Error(result.reason || '序列读取失败');
      setSequence(result.sequence);
    }).catch((reason) => {
      if (!disposed) setSequenceError(reason instanceof Error ? reason.message : '序列读取失败');
    }).finally(() => {
      if (!disposed) setSequenceLoading(false);
    });
    return () => { disposed = true; };
  }, [accession]);

  const copyValue = async (value: string, field: 'accession' | 'sequence') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      window.setTimeout(() => setCopied(current => current === field ? null : current), 1600);
    } catch {
      setSequenceError('复制失败，请手动选择文本复制。');
    }
  };

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    let instance: any = null;
    const target = viewerRef.current;
    if (!target) return undefined;

    const loadStructure = async () => {
      const started = performance.now();
      try {
        setStatus('loading');
        setError('');
        setArtifact(null); setConfidence(null); setMetrics({});
        setQuality({ atomCount: 0, residueCount: 0, confidenceCount: 0, chainCount: 0 });
        statusCallback.current?.(manifestUrl, 'loading');
        setStatusText('加载 3D 引擎');

        const artifactPromise = (async () => {
          const manifest = await loadArtifactManifest(manifestUrl);
          const read = async (url: string, json: boolean) => {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) throw new Error(`结构产物请求失败（${response.status}）`);
            return json ? response.json() : response.text();
          };
          const [cifText, validation, confidencePayload] = await Promise.all([
            read(manifest.structureUrl, false),
            manifest.validationUrl ? read(manifest.validationUrl, true) : {},
            manifest.confidenceUrl ? read(manifest.confidenceUrl, true) : null,
          ]);
          return { manifest, cifText, validation, confidencePayload, elapsed: performance.now() - started };
        })();
        // Attach failure handling immediately while the engine imports run.
        const artifactOutcome = artifactPromise.then(value => ({ value }), error => ({ error }));
        const [{ createPluginUI }, { renderReact18 }, { DefaultPluginUISpec }, { PluginSpec }, { MAQualityAssessment }] = await Promise.all([
          import('molstar/lib/mol-plugin-ui/index.js'),
          import('molstar/lib/mol-plugin-ui/react18.js'),
          import('molstar/lib/mol-plugin-ui/spec.js'),
          import('molstar/lib/mol-plugin/spec.js'),
          import('molstar/lib/extensions/model-archive/quality-assessment/behavior.js'),
          import('molstar/lib/mol-plugin-ui/skin/dark.scss'),
        ]);
        if (disposed) return;

        const engineMs = performance.now() - started;
        const spec = DefaultPluginUISpec();
        spec.behaviors = [
          ...spec.behaviors,
          PluginSpec.Behavior(MAQualityAssessment, { autoAttach: true, showTooltip: false }),
        ];
        spec.components = {
          ...spec.components,
          controls: { top: 'none', left: 'none', right: 'none', bottom: 'none' },
        };
        spec.layout = {
          initial: {
            isExpanded: false,
            showControls: false,
            regionState: { left: 'hidden', right: 'hidden', top: 'hidden', bottom: 'hidden' },
            controlsDisplay: 'reactive',
            expandToFullscreen: false,
          },
        };

        const plugin = await createPluginUI({ target, render: renderReact18, spec });
        if (disposed) {
          plugin.dispose();
          return;
        }
        instance = plugin;
        pluginRef.current = plugin;

        setStatusText('读取结构产物');
        const outcome = await artifactOutcome;
        if ('error' in outcome) throw outcome.error;
        const { manifest, cifText, validation, confidencePayload, elapsed: dataMs } = outcome.value;
        const structureQuality = validateMmcif(cifText);
        if (disposed) return;
        setArtifact(manifest);
        setQuality(structureQuality);
        setMetrics({ ...mergeMetrics(manifest.metrics, validation), protein_residues_predicted:
          manifest.confidence?.protein_residue_count ?? mergeMetrics(manifest.metrics, validation).protein_residues_predicted });
        setConfidence(confidencePayload);

        const renderStarted = performance.now();
        setStatusText('解析坐标与置信度');
        const data = await plugin.builders.data.rawData({ data: cifText, label: manifest.title });
        const trajectory = await plugin.builders.structure.parseTrajectory(data, manifest.structure.format);
        setStatusText('构建蛋白质表示');
        await plugin.builders.structure.hierarchy.applyPreset(trajectory, 'default', {
          representationPreset: 'polymer-cartoon',
          representationPresetParams: { theme: { globalName: 'plddt-confidence' } },
        });
        if (disposed) return;
        plugin.managers.camera.reset(undefined, 450);
        setLoadedMs(Math.round(performance.now() - started));
        setTimings({ engine: Math.round(engineMs), data: Math.round(dataMs), render: Math.round(performance.now() - renderStarted) });
        setStatus('ready');
        statusCallback.current?.(manifestUrl, 'ready');
        setStatusText('结构已就绪');
      } catch (reason) {
        if (disposed) return;
        setStatus('error');
        statusCallback.current?.(manifestUrl, 'error');
        setStatusText('结构加载失败');
        setError(reason instanceof Error ? reason.message : '无法加载结构文件');
      }
    };

    void loadStructure();
    return () => {
      disposed = true;
      controller.abort();
      instance?.dispose();
      if (pluginRef.current === instance) pluginRef.current = null;
      if (target) target.replaceChildren();
    };
  }, [reloadToken, manifestUrl]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => pluginRef.current?.handleResize());
    return () => cancelAnimationFrame(frame);
  }, [mode, status]);

  useEffect(() => {
    if (!viewerRef.current) return;
    const observer = new ResizeObserver(() => pluginRef.current?.handleResize());
    observer.observe(viewerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { if (mode === 'compact' && panel === 'details') setPanel('pae'); }, [mode, panel]);

  const resetCamera = () => pluginRef.current?.managers.camera.reset(undefined, 450);
  const enterFullscreen = () => viewerRef.current?.requestFullscreen?.();
  const toggleFullscreen = () => onToggleFullscreen ? onToggleFullscreen() : enterFullscreen();

  return (
    <div data-structure-viewer data-viewer-status={status} data-viewer-mode={mode} data-active-panel={panel} className={mode === 'compact' ? 'flex h-full min-h-0 flex-col bg-[#090b0f] text-slate-100' : 'min-h-screen bg-[#090b0f] text-slate-100'}>
      <header className={mode === 'compact' ? 'flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#0d1016]/95 px-3 py-2.5 backdrop-blur-xl' : 'sticky top-0 z-30 border-b border-white/10 bg-[#0d1016]/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl sm:px-5 sm:pb-4'}>
        <div className="mx-auto flex w-full max-w-[1440px] items-center gap-4">
        {mode !== 'compact' && onClose && <button type="button" onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/20 text-slate-400 transition hover:border-cyan-300/35 hover:bg-black/45 hover:text-slate-200" title="返回科研对话" aria-label="返回科研对话"><ArrowLeft size={15} /></button>}
        <div className={mode === 'compact' ? 'flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-300/25 bg-cyan-300/10 text-cyan-200' : 'flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-300/25 bg-cyan-300/10 text-cyan-200'}>
          <Rotate3d size={20} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="structure-heading truncate text-sm font-semibold tracking-wide">{mode === 'compact' ? (artifact?.title || '结构预览') : '结构分析'}</h1>
            {mode !== 'compact' && <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-200">OpenFold3</span>}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-slate-400">{artifact?.title || '结构产物'} · {artifact?.id || '加载中'}</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={resetCamera} disabled={status !== 'ready'} className={mode === 'compact' ? 'flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-40' : 'flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-cyan-300/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40'} title="重置视角">
            <RefreshCw size={14} />
            {mode !== 'compact' && <span className="hidden sm:inline">重置视角</span>}
          </button>
          <button type="button" onClick={toggleFullscreen} disabled={status !== 'ready'} className={mode === 'compact' ? 'flex h-7 w-7 items-center justify-center rounded-md text-cyan-200 hover:bg-cyan-300/10 disabled:opacity-40' : 'flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-cyan-300/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40'} title={mode === 'full' && onToggleFullscreen ? '退出全屏' : '全屏查看'}>
            <Maximize2 size={14} />
            {mode !== 'compact' && <span className="hidden sm:inline">{onToggleFullscreen ? '退出全屏' : '全屏'}</span>}
          </button>
          <a href={artifact?.structureUrl} download={`${artifact?.id || 'structure'}.${artifact?.structure.format || 'cif'}`} className={mode === 'compact' ? 'hidden' : 'flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-slate-300 transition hover:border-cyan-300/40 hover:text-white'} title="下载结构文件">
            <Download size={14} />
            <span className="hidden sm:inline">下载</span>
          </a>
        </div>
        </div>
      </header>

      <div className={mode === 'compact' ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-[1440px] px-3 sm:px-5'}>
        <div className={mode === 'compact' ? 'hidden' : 'border-b border-white/10 py-3 sm:py-4'}>
          <div className="grid grid-cols-2 gap-2 text-[9px] text-slate-400 sm:grid-cols-4 sm:gap-3 sm:text-[10px]">
            <div><p className="mb-1 text-center">很高 ≥ 90</p><div className="h-1.5 rounded-full bg-blue-500" /></div>
            <div><p className="mb-1 text-center">较高 70–90</p><div className="h-1.5 rounded-full bg-cyan-400" /></div>
            <div><p className="mb-1 text-center">较低 50–70</p><div className="h-1.5 rounded-full bg-yellow-300" /></div>
            <div><p className="mb-1 text-center">很低 &lt; 50</p><div className="h-1.5 rounded-full bg-orange-400" /></div>
          </div>
          <div className="mt-2 flex items-center justify-center gap-4 text-[11px] text-slate-400"><span>ipTM <strong className="font-medium text-slate-200">{status !== 'ready' ? '加载中' : quality.chainCount === 1 ? '单链不适用' : formatMetric(metrics.iptm)}</strong></span><span>pTM <strong className="font-medium text-slate-200">{formatMetric(metrics.ptm)}</strong></span><span className="text-cyan-300">置信度图例</span></div>
        </div>

      <main className={mode === 'compact' ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'structure-result-grid grid items-start lg:grid-cols-[minmax(0,1.6fr)_minmax(360px,0.85fr)]'}>
        <section className={mode === 'compact' ? 'structure-canvas relative shrink-0 border-b border-white/10 bg-[#07090d]' : 'structure-canvas relative border-b border-white/10 bg-[#07090d] lg:border-r'}>
          <div ref={viewerRef} className="absolute inset-0" />
          {status !== 'ready' && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#07090d]/85 backdrop-blur-sm">
              <div className="flex max-w-sm flex-col items-center px-6 text-center">
                {status === 'error' ? <AlertTriangle className="text-amber-300" size={28} /> : <Loader2 className="animate-spin text-cyan-300" size={28} />}
                <p className="mt-4 text-sm font-medium text-slate-100">{statusText}</p>
                {status === 'loading' && <p className="mt-2 text-xs leading-5 text-slate-400">正在加载结构与置信度数据，查看器会在完成后保持当前页面状态。</p>}
                {status === 'error' && <p className="mt-2 text-xs leading-5 text-amber-200/80">{error}</p>}
                {status === 'error' && <button type="button" onClick={() => setReloadToken(value => value + 1)} className="mt-4 flex items-center gap-2 rounded-lg border border-amber-300/30 px-3 py-2 text-xs text-amber-100 hover:bg-amber-200/10"><RefreshCw size={14} />重试</button>}
              </div>
            </div>
          )}
          <div className={mode === 'compact' ? 'pointer-events-none absolute bottom-2 left-2 rounded-md border border-white/10 bg-black/35 px-2 py-1 text-[10px] text-slate-300 backdrop-blur-md' : 'pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 rounded-lg border border-white/10 bg-black/35 px-3 py-2 text-[11px] text-slate-300 backdrop-blur-md'}>
            <span className="h-2 w-2 rounded-full bg-cyan-300" />拖动旋转
            <span className="ml-2 h-2 w-2 rounded-full bg-slate-400" />滚轮缩放
          </div>
        </section>

        <aside data-mobile-panel={panel} className={mode === 'compact' ? 'bg-[#0d1016] px-3 pb-3' : 'overflow-y-auto border-t border-white/10 bg-[#0d1016] px-4 py-5 sm:px-5 lg:border-l lg:border-t-0'}>
          <div className="structure-panel-tabs" role="tablist" aria-label="结构结果面板">{([['pae', 'PAE'], ['plddt', '置信度'], ['details', '详情']] as const).filter(([key]) => mode === 'full' || key !== 'details').map(([key, label]) => <button type="button" role="tab" id={`structure-tab-${key}`} aria-controls={`structure-panel-${key}`} aria-selected={panel === key} key={key} onClick={() => setPanel(key)}>{label}</button>)}</div>
          <ConfidencePlots mobilePanel={panel} payload={confidence} proteinResidueCount={artifact?.confidence?.protein_residue_count || metrics.protein_residues_predicted} />

          <div className="structure-details-panel" id="structure-panel-details" role="tabpanel" aria-labelledby="structure-tab-details">
          <div className={mode === 'compact' ? 'hidden' : 'flex items-start gap-3'}>
            <Info className="mt-0.5 shrink-0 text-cyan-200" size={16} />
            <div>
              <p className="text-xs font-medium text-slate-100">预测结构质量</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">颜色映射使用产物提供的每原子置信度，用于结构审查和定位不确定区域。</p>
            </div>
          </div>

          <div className={mode === 'compact' ? 'hidden' : `mt-4 flex items-start gap-3 rounded-lg border p-3 ${artifact?.quality?.status === 'pass' ? 'border-emerald-300/25 bg-emerald-300/10' : 'border-amber-300/25 bg-amber-300/10'}`}>
            {artifact?.quality?.status === 'pass' ? <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-300" size={16} /> : <ShieldAlert className="mt-0.5 shrink-0 text-amber-300" size={16} />}
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-100">{artifact?.quality?.status === 'pass' ? '结构审查闸门通过' : status !== 'ready' ? '正在读取质量信息' : '需要进一步审查'}</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">{artifact?.quality?.status === 'pass' ? '可进入人工结构审查。该状态不代表结合或酶活性已被证明。' : (status !== 'ready' ? '加载完成后显示审查结果。' : artifact?.quality?.reasons?.join('；') || '置信度证据不足，暂不建议进入后续结构决策。')}</p>
            </div>
          </div>

          <div className={mode === 'compact' ? 'hidden' : 'mt-6 grid grid-cols-2 gap-2'}>
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">平均 pLDDT</p><p className="mt-1 text-xl font-semibold text-cyan-200">{formatMetric(metrics.avg_plddt)}</p></div>
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">pTM</p><p className="mt-1 text-xl font-semibold text-slate-100">{formatMetric(metrics.ptm)}</p></div>
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">预测残基</p><p className="mt-1 text-xl font-semibold text-slate-100">{metrics.protein_residues_predicted ?? '未提供'}</p></div>
            <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">推理耗时</p><p className="mt-1 text-xl font-semibold text-slate-100">{metrics.model_runtime_seconds == null ? '未提供' : `${formatMetric(metrics.model_runtime_seconds, 1)} 秒`}</p></div>
          </div>

          <div className={mode === 'compact' ? 'hidden' : 'mt-6 space-y-3 border-t border-white/10 pt-5 text-xs text-slate-400'}>
            <div className="flex items-center justify-between"><span>蛋白 Cα RMSD</span><span className="text-slate-200">{metrics.protein_ca_rmsd_angstrom == null ? '未提供参考比对' : `${formatMetric(metrics.protein_ca_rmsd_angstrom)} Å`}</span></div>
            <div className="flex items-center justify-between"><span>ipTM</span><span className="text-slate-200">{status !== 'ready' ? '加载中' : quality.chainCount === 1 ? '单链不适用' : formatMetric(metrics.iptm)}</span></div>
            <div className="flex items-center justify-between"><span>原子 / 残基</span><span className="text-slate-200">{quality.atomCount || '--'} / {quality.residueCount || '--'}</span></div>
            <div className="flex items-center justify-between"><span>置信度记录</span><span className="text-slate-200">{quality.confidenceCount || '--'}</span></div>
            <div className="flex items-center justify-between"><span>查看器加载</span><span className="text-slate-200">{loadedMs == null ? '--' : `${loadedMs} ms`}</span></div>
          </div>

          <details className="mt-3 text-[11px] text-slate-500"><summary>加载详情</summary><p>引擎下载 {timings.engine} ms · 数据读取 {timings.data} ms · 渲染 {timings.render} ms</p></details>
          <div className={mode === 'compact' ? 'hidden' : 'mt-6 rounded-lg border border-white/10 bg-black/15 p-3 text-[11px] leading-5 text-slate-500'}>
            <span className="text-slate-300">产物来源：</span>{artifact?.provenance?.model || '结构预测'}{artifact?.provenance?.seed == null ? '' : ` · seed ${artifact.provenance.seed}`}{artifact?.provenance?.templates === false ? ' · 无模板' : ''}。结构文件保留原始格式，便于接入真实任务产物。
          </div>

          </div>
        </aside>
      </main>

      {mode === 'full' && onUseForDocking && <div className="border-t border-white/10 px-4 py-3 sm:px-5"><button type="button" onClick={onUseForDocking} disabled={status !== 'ready'} className="min-h-11 w-full rounded-lg border border-amber-300/25 bg-amber-300/[.06] px-4 text-xs text-amber-100 transition hover:bg-amber-300/10 disabled:opacity-40 sm:w-auto">用此结构进行分子对接 →</button></div>}

      <section data-structure-info className={mode === 'compact' ? 'hidden' : 'border-t border-white/10 bg-[#0d1016] px-4 py-5 sm:px-5 sm:py-6'}>
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-sm font-medium text-slate-100">信息</p><p className="mt-1 text-[11px] text-slate-500">结构、预测来源与可复核产物</p></div>
          <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2.5 py-1 text-[10px] text-cyan-200">{artifact?.provenance?.model || 'OpenFold3'}</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-white/10">
          <div className="grid grid-cols-2 divide-x divide-white/10 sm:grid-cols-4">
            <div className="px-3 py-3"><p className="text-[10px] text-slate-500">结构 ID</p><p className="mt-1 truncate text-xs text-slate-200">{artifact?.id || '--'}</p></div>
            <div className="px-3 py-3"><p className="text-[10px] text-slate-500">预测残基</p><p className="mt-1 text-xs text-slate-200">{artifact?.confidence?.protein_residue_count || metrics.protein_residues_predicted || '--'}</p></div>
            <div className="border-t border-white/10 px-3 py-3 sm:border-t-0"><p className="text-[10px] text-slate-500">Seed</p><p className="mt-1 text-xs text-slate-200">{artifact?.provenance?.seed ?? '--'}</p></div>
            <div className="border-t border-white/10 px-3 py-3 sm:border-t-0"><p className="text-[10px] text-slate-500">模板</p><p className="mt-1 text-xs text-slate-200">{artifact?.provenance?.templates === false ? '未使用' : artifact?.provenance?.templates === true ? '已使用' : '--'}</p></div>
          </div>
          <div className="border-t border-white/10 px-3 py-3 text-[11px] text-slate-400"><span className="text-slate-500">科学边界：</span>结构置信度支持结构审查，不等同于结合、酶活或工业性能。</div>
        </div>
      </section>
      {mode !== 'compact' && accession && <section data-structure-info className="border-t border-white/10 bg-[#0d1016] px-4 py-5 sm:px-5 sm:py-6">
        <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium text-slate-100">序列信息</p><p className="mt-1 text-[11px] text-slate-500">任务目标的 UniProt 记录与完整氨基酸序列</p></div><span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-2.5 py-1 font-mono text-[10px] text-cyan-200">{accession}</span></div>
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/15 px-3 py-2.5"><div className="min-w-0"><p className="text-[10px] uppercase tracking-wider text-slate-500">UniProt accession</p><p className="mt-1 truncate font-mono text-xs text-slate-200">{accession}</p></div><button type="button" onClick={() => void copyValue(accession, 'accession')} className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[10px] text-slate-300 hover:border-cyan-300/40 hover:text-cyan-100">{copied === 'accession' ? <Check size={12} /> : <Copy size={12} />}{copied === 'accession' ? '已复制' : '复制编号'}</button></div>
        <div className="mt-3 overflow-hidden rounded-lg border border-white/10 bg-black/15"><div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5"><p className="text-[10px] uppercase tracking-wider text-slate-500">氨基酸序列{sequence ? ` · ${sequence.length} aa` : ''}</p><button type="button" disabled={!sequence} onClick={() => sequence && void copyValue(sequence, 'sequence')} className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[10px] text-slate-300 hover:border-cyan-300/40 hover:text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40">{copied === 'sequence' ? <Check size={12} /> : <Copy size={12} />}{copied === 'sequence' ? '已复制' : '复制序列'}</button></div>{sequenceLoading ? <p className="px-3 py-4 text-xs text-slate-500">正在读取 UniProt 序列…</p> : sequence ? <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all p-3 text-[10px] leading-4 text-slate-400">{sequence}</pre> : <p className="px-3 py-4 text-xs text-amber-200/80">{sequenceError || '暂未获取到序列'}</p>}</div>
      </section>}
      </div>
    </div>
  );
}
