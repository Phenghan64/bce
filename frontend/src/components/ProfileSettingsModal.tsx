import { Check, KeyRound, Loader2, UserRound, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { authApi } from '../services/dohoApi';
import { SessionUser } from '../types';

interface Props {
  open: boolean;
  section: 'name' | 'password';
  user: SessionUser;
  onClose: () => void;
  onUserUpdated: (user: SessionUser) => void;
}

export function ProfileSettingsModal({ open, section, user, onClose, onUserUpdated }: Props) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [nameMessage, setNameMessage] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [nameError, setNameError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (!open) return;
    setDisplayName(user.displayName);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setNameMessage('');
    setPasswordMessage('');
    setNameError('');
    setPasswordError('');
  }, [open, section, user.displayName]);

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (!displayName.trim() || displayName.trim() === user.displayName) return;
    setSavingName(true);
    setNameError('');
    setNameMessage('');
    try {
      const updated = await authApi.updateProfile(displayName.trim());
      onUserUpdated(updated);
      setNameMessage('名称已更新');
    } catch (reason) {
      setNameError(reason instanceof Error ? reason.message : '名称修改失败');
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');
    if (newPassword !== confirmPassword) {
      setPasswordError('两次输入的新密码不一致');
      return;
    }
    setSavingPassword(true);
    try {
      await authApi.updatePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('密码已更新，其他设备已退出登录');
    } catch (reason) {
      setPasswordError(reason instanceof Error ? reason.message : '密码修改失败');
    } finally {
      setSavingPassword(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4" onClick={onClose}>
      <section
        className="w-full max-w-md overflow-hidden rounded-lg border border-border-main bg-surface shadow-2xl"
        onClick={event => event.stopPropagation()}
        aria-label="账号设置"
      >
        <header className="flex items-center gap-3 border-b border-border-main px-4 py-4 sm:px-5">
          <UserRound className="text-primary" size={20} />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-text-main">{section === 'name' ? '修改名称' : '修改密码'}</h2>
            <p className="truncate text-[11px] text-text-dim">登录账号：{user.account}</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-text-dim hover:bg-white/5 hover:text-text-main" aria-label="关闭账号设置">
            <X size={18} />
          </button>
        </header>

        {section === 'name' && <form onSubmit={saveName} className="px-4 py-4 sm:px-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-text-main"><UserRound size={16} className="text-primary" />修改名称</div>
          <div className="flex gap-2">
            <input
              value={displayName}
              onChange={event => setDisplayName(event.target.value)}
              maxLength={40}
              placeholder="显示名称"
              className="h-10 min-w-0 flex-1 rounded-md border border-border-main bg-bg-base px-3 text-sm text-text-main outline-none focus:border-primary"
              required
            />
            <button type="submit" disabled={savingName || !displayName.trim() || displayName.trim() === user.displayName} className="flex h-10 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-bg-base disabled:opacity-40">
              {savingName ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}保存
            </button>
          </div>
          {nameMessage && <p className="mt-2 text-xs text-emerald-400">{nameMessage}</p>}
          {nameError && <p className="mt-2 text-xs text-accent">{nameError}</p>}
        </form>}

        {section === 'password' && <form onSubmit={savePassword} className="px-4 py-4 sm:px-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium text-text-main"><KeyRound size={16} className="text-primary" />修改密码</div>
          <div className="space-y-3">
            <input type="password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} autoComplete="current-password" placeholder="当前密码" className="h-10 w-full rounded-md border border-border-main bg-bg-base px-3 text-sm text-text-main outline-none focus:border-primary" required />
            <input type="password" value={newPassword} onChange={event => setNewPassword(event.target.value)} autoComplete="new-password" minLength={6} maxLength={64} placeholder="新密码（至少6位）" className="h-10 w-full rounded-md border border-border-main bg-bg-base px-3 text-sm text-text-main outline-none focus:border-primary" required />
            <input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={6} maxLength={64} placeholder="再次输入新密码" className="h-10 w-full rounded-md border border-border-main bg-bg-base px-3 text-sm text-text-main outline-none focus:border-primary" required />
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[11px] text-text-dim">修改后其他设备将退出登录</p>
            <button type="submit" disabled={savingPassword || !currentPassword || newPassword.length < 6 || !confirmPassword} className="flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-bg-base disabled:opacity-40">
              {savingPassword ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}修改密码
            </button>
          </div>
          {passwordMessage && <p className="mt-2 text-xs text-emerald-400">{passwordMessage}</p>}
          {passwordError && <p className="mt-2 text-xs text-accent">{passwordError}</p>}
        </form>}
      </section>
    </div>
  );
}
