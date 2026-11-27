import { ChatMessage, Conversation, ConversationDetail, CreateAccountResult, ManagedAccount, SessionUser } from '../types';
import { API_BASE_URL } from '../config/api.config';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.code !== 0) {
    const error = new Error(payload?.message || `请求失败（${response.status}）`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return payload.data as T;
}

export const authApi = {
  me: () => request<SessionUser>('/auth/me'),
  login: (account: string, password: string) => request<SessionUser>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ account, password }),
  }),
  logout: () => request<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' }),
  updateProfile: (displayName: string) => request<SessionUser>('/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify({ displayName }),
  }),
  updatePassword: (currentPassword: string, newPassword: string) => request<{ passwordChanged: boolean }>('/auth/password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
  }),
};

export const conversationApi = {
  list: () => request<{ items: Conversation[] }>('/conversations'),
  create: (title = '新的对话') => request<Conversation>('/conversations', {
    method: 'POST',
    body: JSON.stringify({ title }),
  }),
  get: (id: string) => request<ConversationDetail>(`/conversations/${id}`),
  rename: (id: string, title: string) => request<Conversation>(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  }),
  remove: (id: string) => request<{ deleted: boolean }>(`/conversations/${id}`, { method: 'DELETE' }),
};

export const adminApi = {
  listAccounts: () => request<{ items: ManagedAccount[] }>('/admin/accounts'),
  createAccount: (account: string, displayName: string, canManageAccounts = false) => request<CreateAccountResult>('/admin/accounts', {
    method: 'POST',
    body: JSON.stringify({ account, displayName, canManageAccounts }),
  }),
  setAccountPermission: (id: string, canManageAccounts: boolean) => request<ManagedAccount>(`/admin/accounts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ canManageAccounts }),
  }),
  deleteAccount: (id: string) => request<{ deleted: boolean; id: string; account: string }>(`/admin/accounts/${id}`, {
    method: 'DELETE',
  }),
};

export function modelHistory(messages: ChatMessage[]) {
  return messages.map((message) => ({
    role: message.role,
    content: message.modelContent || message.content,
  }));
}
