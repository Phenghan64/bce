import { Loader2, Plus, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { adminApi } from '../services/dohoApi';
import { ManagedAccount, SessionUser } from '../types';

interface Props {
  open: boolean;
  user: SessionUser;
  onClose: () => void;
}

export function AccountManagementModal({ open, user, onClose }: Props) {
  const isAdmin = user.role === 'ADMIN';
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [account, setAccount] = useState('');
  const [canManageAccounts, setCanManageAccounts] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const page = await adminApi.listAccounts();
      setAccounts(page.items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '账号信息加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setNotice('');
    void loadData();
  }, [loadData, open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!account.trim()) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const result = await adminApi.createAccount(account.trim(), '', isAdmin && canManageAccounts);
      setAccounts(prev => [result.account, ...prev]);
      setNotice('账号已添加，可直接登录');
      setAccount('');
      setCanManageAccounts(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '账号添加失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePermission = async (item: ManagedAccount) => {
    setBusyId(item.id);
    setError('');
    try {
      const updated = await adminApi.setAccountPermission(item.id, !item.canManageAccounts);
      setAccounts(prev => prev.map(accountItem => accountItem.id === updated.id ? updated : accountItem));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '权限设置失败');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (item: ManagedAccount) => {
    setBusyId(item.id);
    setError('');
    try {
      await adminApi.deleteAccount(item.id);
      setAccounts(prev => prev.filter(accountItem => accountItem.id !== item.id));
      setConfirmDeleteId('');
      setNotice(`账号 ${item.account} 已删除`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '账号删除失败');
    } finally {
      setBusyId('');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4" onClick={onClose}>
      <section
        className="flex max-h-[min(760px,92dvh)] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-border-main bg-surface shadow-2xl"
        onClick={event => event.stopPropagation()}
        aria-label="账号管理"
      >
        <header className="flex items-center gap-3 border-b border-border-main px-4 py-4 sm:px-5">
          <ShieldCheck className="text-primary" size={20} />
          <h2 className="flex-1 text-base font-semibold text-text-main">账号管理</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-text-dim hover:bg-white/5 hover:text-text-main"
            aria-label="关闭账号管理"
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="border-b border-border-main px-4 py-4 sm:px-5">
          <div>
            <input
              value={account}
              onChange={event => setAccount(event.target.value)}
              placeholder="添加账号"
              maxLength={32}
              className="h-10 w-full rounded-md border border-border-main bg-bg-base px-3 text-sm text-text-main outline-none focus:border-primary"
              required
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {isAdmin && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-text-dim">账号角色</span>
                <div className="flex h-8 overflow-hidden rounded-md border border-border-main" role="group" aria-label="账号角色">
                  <button
                    type="button"
                    onClick={() => setCanManageAccounts(false)}
                    className={`px-3 text-xs transition-colors ${!canManageAccounts ? 'bg-primary text-bg-base' : 'text-text-dim hover:text-text-main'}`}
                  >
                    普通账号
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanManageAccounts(true)}
                    className={`border-l border-border-main px-3 text-xs transition-colors ${canManageAccounts ? 'bg-primary text-bg-base' : 'text-text-dim hover:text-text-main'}`}
                  >
                    子管理
                  </button>
                </div>
              </div>
            )}
            <span className="mr-auto text-[11px] text-text-dim">初始密码：123456</span>
            <button
              type="submit"
              disabled={submitting || !account.trim()}
              className="flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-bg-base transition-opacity disabled:opacity-40"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              添加
            </button>
          </div>
          {notice && <p className="mt-3 text-xs text-emerald-400">{notice}</p>}
          {error && <p className="mt-3 text-xs text-accent">{error}</p>}
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {loading ? (
            <div className="flex h-28 items-center justify-center"><Loader2 className="animate-spin text-primary" size={20} /></div>
          ) : (
            <div className="space-y-6">
              <section>
                  <h3 className="mb-2 text-sm font-medium text-text-main">测试账号</h3>
                  {accounts.length === 0 ? (
                    <div className="flex h-24 items-center justify-center text-sm text-text-dim">暂无测试账号</div>
                  ) : (
                    <div className="divide-y divide-border-main">
                      {accounts.map(item => (
                        <div key={item.id} className="flex items-center gap-3 py-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <UserRound size={17} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm text-text-main">{item.displayName}</div>
                            <div className="truncate text-xs text-text-dim">{item.account}</div>
                          </div>
                          {isAdmin ? <select
                            value={item.canManageAccounts ? 'manager' : 'standard'}
                            disabled={busyId === item.id}
                            onChange={() => void handlePermission(item)}
                            className="h-8 shrink-0 rounded-md border border-border-main bg-bg-base px-2 text-xs text-text-main outline-none focus:border-primary disabled:opacity-40"
                            aria-label={`设置 ${item.account} 的账号角色`}
                          >
                            <option value="standard">普通账号</option>
                            <option value="manager">子管理</option>
                          </select> : <span className="text-[11px] text-emerald-400">已启用</span>}
                          {isAdmin && (confirmDeleteId === item.id ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => void handleDelete(item)}
                                className="h-8 rounded-md bg-red-500/15 px-2.5 text-xs text-red-400 hover:bg-red-500/25 disabled:opacity-40"
                              >
                                {busyId === item.id ? '删除中' : '确认删除'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId('')}
                                className="flex h-8 w-8 items-center justify-center rounded-md text-text-dim hover:bg-white/5 hover:text-text-main"
                                aria-label={`取消删除 ${item.account}`}
                              >
                                <X size={15} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-dim hover:bg-red-500/10 hover:text-red-400"
                              aria-label={`删除账号 ${item.account}`}
                              title="删除账号"
                            >
                              <Trash2 size={15} />
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
              </section>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
