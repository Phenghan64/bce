import React, { useEffect, useId, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';

export default function ResearchWorkspace({ open, subtitle, inert = false, onClose, children, footer }: {
  open: boolean; subtitle: string; inert?: boolean; onClose: () => void;
  children: (expanded: boolean) => React.ReactNode; footer?: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open || inert) return;
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus({ preventScroll: true });
    return () => { if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [open, inert]);

  return <>
    {open && <button type="button" tabIndex={-1} aria-label="关闭工作区遮罩" className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[1px]" onClick={onClose} />}
    <aside ref={panel} inert={!open || inert} role="dialog" aria-modal={open && !inert ? true : undefined} aria-labelledby={titleId} aria-hidden={!open || inert ? true : undefined}
      data-workspace-layout={expanded ? 'expanded' : 'compact'}
      onKeyDown={event => {
        if (event.defaultPrevented) return;
        if (event.key === 'Escape') { event.stopPropagation(); expanded ? setExpanded(false) : onClose(); }
        if (event.key === 'Tab') {
          const nodes = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]') || []).filter(node => node.getClientRects().length && !node.closest('[inert]'));
          const first = nodes[0], last = nodes[nodes.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }}
      className={`fixed inset-y-0 right-0 z-40 flex max-w-[1600px] flex-col border-l border-border-main bg-[#121518]/[.97] shadow-2xl backdrop-blur-xl transition-transform duration-300 motion-reduce:transition-none ${expanded ? 'w-screen sm:w-[96vw]' : 'w-[min(92vw,410px)]'} ${open ? 'translate-x-0' : 'translate-x-full'}`}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-main px-5 py-3">
        <div className="min-w-0"><h2 id={titleId} className="text-sm font-medium text-text-main">科研工作区</h2><p className="mt-1 text-[10px] text-text-dim">{subtitle}</p></div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-label={expanded ? '还原工作区' : '展开工作区'} aria-pressed={expanded} title={expanded ? '还原工作区（Esc）' : '展开工作区'} onClick={() => setExpanded(value => !value)} className="flex h-11 items-center gap-2 rounded-lg px-3 text-text-dim hover:bg-white/5 hover:text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">
            {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}<span className="hidden text-xs sm:inline">{expanded ? '还原' : '展开'}</span>
          </button>
          <button ref={closeButton} type="button" onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-lg text-text-dim hover:bg-white/5 hover:text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300" aria-label="关闭工作区"><X size={17} /></button>
        </div>
      </header>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 ${expanded ? 'sm:px-8 sm:py-7' : ''}`}>{children(expanded)}</div>
      {footer && <footer className="shrink-0 border-t border-border-main px-5 py-4">{footer}</footer>}
    </aside>
  </>;
}
