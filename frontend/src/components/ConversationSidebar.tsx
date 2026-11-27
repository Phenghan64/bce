import { Check, ChevronUp, KeyRound, LogOut, MessageSquare, Pencil, Plus, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Conversation, SessionUser } from '../types';

interface Props {
  open: boolean;
  user: SessionUser;
  conversations: Conversation[];
  activeId: string | null;
  onClose: () => void;
  onCreate: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onManageAccounts: () => void;
  onManageProfile: (section: 'name' | 'password') => void;
  onLogout: () => void;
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

export function ConversationSidebar(props: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [showUserMenu, setShowUserMenu] = useState(false);

  useEffect(() => {
    if (!props.open) setShowUserMenu(false);
  }, [props.open]);

  const saveTitle = () => {
    const title = editingTitle.trim();
    if (editingId && title) props.onRename(editingId, title);
    setEditingId(null);
    setEditingTitle('');
  };

  const groups = props.conversations.reduce<Record<string, Conversation[]>>((result, item) => {
    const label = groupLabel(item.updatedAt);
    (result[label] ||= []).push(item);
    return result;
  }, {});

  return (
    <AnimatePresence>
      {props.open && (
        <>
          <motion.button
            type="button"
            aria-label="关闭对话侧边栏"
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={props.onClose}
          />
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="fixed inset-y-0 left-0 z-50 flex w-[min(88vw,292px)] flex-col border-r border-border-main bg-[#121315]/95 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
              <button
                type="button"
                onClick={props.onClose}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-text-dim transition-colors hover:bg-white/5 hover:text-text-main"
                aria-label="关闭侧边栏"
              >
                <X size={20} />
              </button>
              <button
                type="button"
                onClick={props.onCreate}
                className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-border-main bg-white/[0.03] text-sm text-text-main transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <Plus size={17} /> 新建对话
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3">
              {props.conversations.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center gap-2 text-xs text-text-dim">
                  <MessageSquare size={22} strokeWidth={1.5} />
                  暂无对话记录
                </div>
              ) : Object.entries(groups).map(([label, items]) => (
                <section key={label} className="mb-4">
                  <h2 className="px-3 py-2 text-[11px] text-text-dim">{label}</h2>
                  <div className="space-y-0.5">
                    {items.map((conversation) => (
                      <div
                        key={conversation.id}
                        className={`group flex w-full items-center rounded-lg transition-colors ${
                          props.activeId === conversation.id
                            ? 'bg-primary/10 text-primary'
                            : 'text-text-main hover:bg-white/5'
                        }`}
                      >
                        {editingId === conversation.id ? (
                          <div className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-2">
                            <input
                              autoFocus
                              value={editingTitle}
                              maxLength={80}
                              onChange={(event) => setEditingTitle(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') saveTitle();
                                if (event.key === 'Escape') setEditingId(null);
                              }}
                              className="h-8 min-w-0 flex-1 rounded-md border border-primary/40 bg-bg-base px-2 text-[13px] text-text-main outline-none focus:border-primary"
                              aria-label="编辑对话标题"
                            />
                            <button
                              type="button"
                              onClick={saveTitle}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10"
                              aria-label="保存标题"
                            >
                              <Check size={15} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => props.onSelect(conversation.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left"
                          >
                            <MessageSquare size={15} className="shrink-0 opacity-70" />
                            <span className="min-w-0 flex-1 truncate text-[13px]">{conversation.title}</span>
                          </button>
                        )}
                        {editingId !== conversation.id && (
                          <button
                            type="button"
                            aria-label="编辑标题"
                            onClick={() => {
                              setEditingId(conversation.id);
                              setEditingTitle(conversation.title);
                            }}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-dim opacity-100 transition-all hover:bg-primary/10 hover:text-primary sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="删除对话"
                          onClick={(event) => {
                            event.stopPropagation();
                            props.onDelete(conversation.id);
                          }}
                          className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-text-dim opacity-100 transition-all hover:bg-accent/10 hover:text-accent sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <div className="border-t border-border-main px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <AnimatePresence initial={false}>
                {showUserMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className="mb-2 space-y-1 px-1"
                  >
                    {props.user.canManageAccounts && (
                      <button type="button" onClick={props.onManageAccounts} className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-text-main hover:bg-white/5">
                        <ShieldCheck size={16} className="text-primary" />账号管理
                      </button>
                    )}
                    <button type="button" onClick={() => props.onManageProfile('name')} className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-text-main hover:bg-white/5">
                      <UserRound size={16} className="text-primary" />修改名称
                    </button>
                    <button type="button" onClick={() => props.onManageProfile('password')} className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-text-main hover:bg-white/5">
                      <KeyRound size={16} className="text-primary" />修改密码
                    </button>
                    <button type="button" onClick={props.onLogout} className="flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-text-main hover:bg-accent/10 hover:text-accent">
                      <LogOut size={16} />退出登录
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
              <button
                type="button"
                onClick={() => setShowUserMenu(value => !value)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5"
                aria-expanded={showUserMenu}
                aria-label="打开个人账号菜单"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <UserRound size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-text-main">{props.user.displayName}</span>
                  <span className="block truncate text-[11px] text-text-dim">{props.user.account}</span>
                </span>
                <ChevronUp size={16} className={`shrink-0 text-text-dim transition-transform ${showUserMenu ? '' : 'rotate-180'}`} />
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
