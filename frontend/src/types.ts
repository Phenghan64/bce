export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isInitial?: boolean;
  isStreaming?: boolean;
  reasoningContent?: string;
  modelContent?: string;
  createdAt?: string;
}

export interface SessionUser {
  id: string;
  account: string;
  displayName: string;
  role: 'ADMIN' | 'TEST';
  canManageAccounts: boolean;
}

export interface ManagedAccount {
  id: string;
  account: string;
  displayName: string;
  status: 'ACTIVE' | 'DISABLED';
  canManageAccounts: boolean;
  createdAt: string;
}

export interface CreateAccountResult {
  mode: 'created';
  account: ManagedAccount;
}

export interface Conversation {
  id: string;
  title: string;
  currentTheme: string;
  progress: number;
  themeSummaries: Record<string, string>;
  finalReport: string;
  correlatedConcept: string;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: ChatMessage[];
}

export interface AssistantResponse {
  conversationTitle?: string;
  theme: string;
  isThemeCompleted: boolean;
  themeSummary: string;
  reply: string;
  isFinished: boolean;
  finalReport: string;
  progress: number;
  correlatedConcept: string;
}

export interface ThemeProgress {
  id: string;
  title: string;
  summary: string | null;
}
