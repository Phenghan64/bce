import { useEffect, useMemo, useRef, useState } from 'react';

export interface ConfidencePayload {
  plddt?: number[];
  residue_plddt?: number[];
  pae?: number[][];
}

interface ConfidencePlotsProps {
  payload: ConfidencePayload | null;
  proteinResidueCount?: number;
  mobilePanel?: string;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeSeries(payload: ConfidencePayload | null): number[] {
  const source = payload?.residue_plddt?.length ? payload.residue_plddt : payload?.plddt;
  return (source || []).filter(value => Number.isFinite(value)).map(value => clamp(value, 0, 100));
}

function plddtY(value: number, height: number, padding: number) {
  return padding + ((100 - value) / 100) * (height - padding * 2);
}

function PlddtChart({ values }: { values: number[] }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 640;
  const height = 176;
  const padding = 20;
  const path = useMemo(() => {
    if (!values.length) return '';
    return values.map((value, index) => {
      const x = padding + (index / Math.max(1, values.length - 1)) * (width - padding * 2);
      const y = plddtY(value, height, padding);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');
  }, [values]);
  const hoverValue = hoverIndex == null ? null : values[hoverIndex];

  if (!values.length) return <div className="flex h-32 items-center justify-center text-xs text-slate-500">暂无逐残基置信度</div>;

  return (
    <div>
      <div className="relative aspect-[3.6/1] min-h-[118px] w-full overflow-hidden rounded-md border border-white/10 bg-[#0a0d13]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full w-full touch-none"
          role="img"
          aria-label="逐残基 pLDDT 置信度曲线"
          onPointerMove={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
            setHoverIndex(Math.round(ratio * (values.length - 1)));
          }}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <rect x={padding} y={plddtY(50, height, padding)} width={width - padding * 2} height={height - padding - plddtY(50, height, padding)} fill="#7f1d1d" opacity=".16" />
          <rect x={padding} y={plddtY(70, height, padding)} width={width - padding * 2} height={plddtY(50, height, padding) - plddtY(70, height, padding)} fill="#a16207" opacity=".14" />
          <rect x={padding} y={plddtY(90, height, padding)} width={width - padding * 2} height={plddtY(70, height, padding) - plddtY(90, height, padding)} fill="#15803d" opacity=".14" />
          <rect x={padding} y={padding} width={width - padding * 2} height={plddtY(90, height, padding) - padding} fill="#1d4ed8" opacity=".12" />
          {[50, 70, 90].map(value => <line key={value} x1={padding} x2={width - padding} y1={plddtY(value, height, padding)} y2={plddtY(value, height, padding)} stroke="#94a3b8" strokeOpacity=".22" strokeDasharray="3 5" />)}
          <path d={path} fill="none" stroke="#67e8f9" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {hoverIndex != null && <>
            <line x1={padding + (hoverIndex / Math.max(1, values.length - 1)) * (width - padding * 2)} x2={padding + (hoverIndex / Math.max(1, values.length - 1)) * (width - padding * 2)} y1={padding} y2={height - padding} stroke="#e2e8f0" strokeOpacity=".45" />
            <circle cx={padding + (hoverIndex / Math.max(1, values.length - 1)) * (width - padding * 2)} cy={plddtY(values[hoverIndex], height, padding)} r="4" fill="#f8fafc" stroke="#22d3ee" strokeWidth="2" />
          </>}
        </svg>
        <div className="pointer-events-none absolute left-2 top-1 text-[9px] text-slate-500">100</div>
        <div className="pointer-events-none absolute bottom-1 left-2 text-[9px] text-slate-500">0</div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
        <span>{hoverIndex == null ? `${values.length} 个残基` : `残基 ${hoverIndex + 1} · pLDDT ${hoverValue?.toFixed(1)}`}</span>
        <span>低 → 高</span>
      </div>
    </div>
  );
}

function paeColor(value: number) {
  const ratio = clamp(value / 30, 0, 1);
  const hue = 222 - ratio * 214;
  return `hsl(${hue} 78% ${42 + (1 - ratio) * 12}%)`;
}

function PaeHeatmap({ matrix, proteinResidueCount }: { matrix: number[][]; proteinResidueCount?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; value: number } | null>(null);
  const matrixSize = Math.min(matrix.length, ...matrix.map(row => row.length));
  const proteinSize = clamp(proteinResidueCount || matrixSize, 1, matrixSize);
  const proteinMatrix = useMemo(() => matrix.slice(0, proteinSize).map(row => row.slice(0, proteinSize)), [matrix, proteinSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !proteinMatrix.length) return undefined;
    const draw = () => {
      const size = Math.max(1, canvas.clientWidth);
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(size * ratio);
      canvas.height = Math.round(size * ratio);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const cell = size / proteinMatrix.length;
      for (let y = 0; y < proteinMatrix.length; y += 1) {
        for (let x = 0; x < proteinMatrix.length; x += 1) {
          context.fillStyle = paeColor(Number(proteinMatrix[y][x]));
          context.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
        }
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [proteinMatrix]);

  if (!proteinMatrix.length) return <div className="flex aspect-square items-center justify-center rounded-md border border-white/10 bg-[#0a0d13] text-xs text-slate-500">暂无 PAE 数据</div>;

  return (
    <div>
      <div className="relative aspect-square w-full overflow-hidden rounded-md border border-white/10 bg-[#0a0d13]">
        <canvas
          ref={canvasRef}
          className="h-full w-full"
          role="img"
          aria-label="预测对齐误差 PAE 热图"
          onPointerMove={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            const x = clamp(Math.floor(((event.clientX - rect.left) / rect.width) * proteinMatrix.length), 0, proteinMatrix.length - 1);
            const y = clamp(Math.floor(((event.clientY - rect.top) / rect.height) * proteinMatrix.length), 0, proteinMatrix.length - 1);
            setHover({ x, y, value: Number(proteinMatrix[y][x]) });
          }}
          onPointerLeave={() => setHover(null)}
        />
        {hover && <div className="pointer-events-none absolute left-2 top-2 rounded bg-black/65 px-2 py-1 text-[10px] text-slate-100">残基 {hover.x + 1} × {hover.y + 1} · {hover.value.toFixed(1)} Å</div>}
      </div>
      <div className="mt-2 h-2 rounded-full bg-gradient-to-r from-[#193d9b] via-[#4fd7d3] via-[#ffd166] to-[#e45e4c]" />
      <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span>0 Å</span><span>15</span><span>30+ Å</span></div>
      <p className="mt-2 text-[10px] text-slate-500">显示蛋白 {proteinSize} × {proteinSize} 区域</p>
    </div>
  );
}

export default function ConfidencePlots({ payload, proteinResidueCount, mobilePanel }: ConfidencePlotsProps) {
  const plddtValues = normalizeSeries(payload);
  const pae = payload?.pae || [];
  return (
    <section className="structure-confidence-plots" data-mobile-panel={mobilePanel}>
      <div className="structure-pae-panel" id="structure-panel-pae" role="tabpanel" aria-labelledby="structure-tab-pae">
      <div>
        <p className="text-xs font-medium text-slate-100">预测对齐误差 PAE</p>
        <p className="mt-1 text-[11px] leading-5 text-slate-500">先查看残基相对位置是否可靠，再结合结构颜色判断局部置信度。</p>
      </div>
      <div className="mt-3"><PaeHeatmap matrix={pae} proteinResidueCount={proteinResidueCount} /></div>
      </div>
      <div className="structure-plddt-panel mt-6 border-t border-white/10 pt-5" id="structure-panel-plddt" role="tabpanel" aria-labelledby="structure-tab-plddt">
        <p className="text-xs font-medium text-slate-100">逐残基 pLDDT</p>
        <p className="mt-1 text-[11px] leading-5 text-slate-500">悬停查看每个残基的局部结构置信度。</p>
        <div className="mt-3"><PlddtChart values={plddtValues} /></div>
      </div>
    </section>
  );
}
