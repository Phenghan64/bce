import { CheckCircle2, CircleAlert, Clock3, FlaskConical, Loader2, Plus, X, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AgentConversationSummary, AgentRunStatus } from '../services/marineAgentService';
import { executionLabel as statusLabel } from '../services/agentExecution';

interface Props {
  open: boolean;
  conversations: AgentConversationSummary[];
  activeId?: string | null;
  loading?: boolean;
  onClose: () => void;
  onCreate: () => void;
  onSelect: (id: string) => void;
}

function groupLabel(value: string) {
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.floor((today.getTime() - target.getTime()) / 86400000);
  if (days === 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 7) return '最近 7 天';
  return '更早';
}

function statusIcon(status: AgentRunStatus) {
  if (status === 'succeeded') return <CheckCircle2 size={14} className="text-emerald-300" />;
  if (status === 'partial') return <CircleAlert size={14} className="text-amber-300" />;
  if (status === 'failed') return <XCircle size={14} className="text-red-300" />;
  if (status === 'stopped') return <XCircle size={14} className="text-text-dim" />;
  if (status === 'running' || status === 'cancelling') return <Loader2 size={14} className="animate-spin text-primary" />;
  return <Clock3 size={14} className="text-text-dim" />;
}

export default function MarineRunSidebar({ open, conversations, activeId, loading, onClose, onCreate, onSelect }: Props) {
  const groups = conversations.reduce<Record<string, AgentConversationSummary[]>>((result, conversation) => {
    const label = groupLabel(conversation.updated_at);
    (result[label] ||= []).push(conversation);
    return result;
  }, {});

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button
            type="button"
            aria-label="关闭科研任务侧边栏"
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="fixed inset-y-0 left-0 z-50 flex w-[min(88vw,330px)] flex-col border-r border-border-main bg-[#121315]/95 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-text-dim transition-colors hover:bg-white/5 hover:text-text-main" aria-label="关闭侧边栏">
                <X size={19} />
              </button>
              <button type="button" onClick={onCreate} disabled={loading} className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-border-main bg-white/[0.03] text-sm text-text-main transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50">
                <Plus size={17} /> 新建科研任务
              </button>
            </div>

            <div className="flex items-center gap-2 px-4 pb-3 text-[10px] uppercase tracking-[2px] text-text-dim">
              <FlaskConical size={13} className="text-primary" /> 科研任务历史
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-3">

              {conversations.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-text-dim">暂无个人对话记录</div>
              ) : Object.entries(groups).map(([label, items]) => (
                <section key={label} className="mb-4">
                  <h2 className="px-3 py-2 text-[11px] text-text-dim">{label}</h2>
                  <div className="space-y-0.5">
                    {items.map((conversation) => (
                      <button
                        type="button"
                        key={conversation.id}
                        onClick={() => onSelect(conversation.id)}
                        className={`flex w-full items-start gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${activeId === conversation.id ? 'bg-primary/10 text-primary' : 'text-text-main hover:bg-white/5'}`}
                      >
                        <span className="mt-0.5 shrink-0">{statusIcon(conversation.latest_run_status || 'queued')}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px]">{conversation.title || conversation.last_message || '新的对话'}</span>
                          <span className="mt-1 flex items-center gap-1.5 text-[10px] text-text-dim"><span>{statusLabel(conversation.latest_run_status || 'queued')}</span><span>·</span><span>{new Date(conversation.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            <div className="border-t border-border-main px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 text-[11px] leading-5 text-text-dim">
              一个对话可以包含多次科研任务；每次任务的执行阶段、报告和结构产物都会保留在对话中。
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
