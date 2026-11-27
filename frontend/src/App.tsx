import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Bot, User, CheckCircle2, Loader2, Sparkles, FileText, ChevronRight, SquarePen, Lock, Target, Activity, Menu } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion, AnimatePresence } from 'motion/react';
import { InputArea } from './components/InputArea';
import { ConversationSidebar } from './components/ConversationSidebar';
import { AccountManagementModal } from './components/AccountManagementModal';
import { ProfileSettingsModal } from './components/ProfileSettingsModal';
import { CanvasNebula } from './components/CanvasNebula';
import { ChatMessage, Conversation, SessionUser } from './types';
import { sendMessage, initChat, restoreChat } from './services/geminiService';
import { authApi, conversationApi } from './services/dohoApi';
import { DEMO_MODE } from './config/api.config';
import MarineApp from './MarineApp';
const StructureViewerPreview = lazy(() => import('./components/StructureViewerPreview'));

const MARINE_MODE = import.meta.env.VITE_MARINE_MODE === 'true';
const STRUCTURE_PREVIEW = new URLSearchParams(window.location.search).get('structure-preview') === '1';

const THEMES = [
  { id: 'industry_context', label: '终局定位' },
  { id: 'enterprise_profile', label: '现状画像' },
  { id: 'pain_point_scan', label: '价值扫描' },
  { id: 'bottleneck_deep_dive', label: '卡点深挖' },
  { id: 'strategy_validation', label: '战略验证' },
];

function LegacyApp() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentThemeId, setCurrentThemeId] = useState<string>('industry_context');
  const [themeSummaries, setThemeSummaries] = useState<Record<string, string>>({});
  const [finalReport, setFinalReport] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [correlatedConcept, setCorrelatedConcept] = useState<string | null>(null);
  const [reasoningText, setReasoningText] = useState<string>('');
  const [streamingReply, setStreamingReply] = useState<string>('');
  const [showMobilePanel, setShowMobilePanel] = useState(false);
  const [showDesktopPanel, setShowDesktopPanel] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(DEMO_MODE ? {
    id: 'doho-demo',
    account: 'demo',
    displayName: 'DOHO 演示用户',
    role: 'TEST',
    canManageAccounts: false,
  } : null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [showConversationSidebar, setShowConversationSidebar] = useState(false);
  const [showAccountManagement, setShowAccountManagement] = useState(false);
  const [showProfileSettings, setShowProfileSettings] = useState(false);
  const [profileSettingsSection, setProfileSettingsSection] = useState<'name' | 'password'>('name');
  const [booting, setBooting] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(!DEMO_MODE);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [animationKey, setAnimationKey] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isLoggedIn = !!currentUser;

  function resetConversationState() {
    setMessages([]);
    setProgress(0);
    setCurrentThemeId('industry_context');
    setThemeSummaries({});
    setFinalReport(null);
    setShowReport(false);
    setCorrelatedConcept(null);
    initChat();
    setAnimationKey(prev => prev + 1);
  }

  function applyConversation(conversation: Conversation, history: ChatMessage[]) {
    setCurrentConversationId(conversation.id);
    setMessages(history);
    setProgress(conversation.progress || 0);
    setCurrentThemeId(conversation.currentTheme || 'industry_context');
    setThemeSummaries(conversation.themeSummaries || {});
    setFinalReport(conversation.finalReport || null);
    setShowReport(false);
    setCorrelatedConcept(conversation.correlatedConcept || null);
    restoreChat(history.map(message => ({
      role: message.role,
      content: message.modelContent || message.content,
    })));
  }

  useEffect(() => {
    let cancelled = false;
    if (DEMO_MODE) {
      initChat();
      setBooting(false);
      return () => { cancelled = true; };
    }
    const restoreSession = async () => {
      try {
        const user = await authApi.me();
        if (cancelled) return;
        setCurrentUser(user);
        setShowLoginModal(false);
        const page = await conversationApi.list();
        if (cancelled) return;
        setConversations(page.items);
        if (page.items[0]) {
          const detail = await conversationApi.get(page.items[0].id);
          if (!cancelled) applyConversation(detail.conversation, detail.messages);
        } else {
          initChat();
        }
      } catch {
        if (!cancelled) {
          setCurrentUser(null);
          setShowLoginModal(true);
          initChat();
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    };
    restoreSession();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const refreshConversations = async () => {
    const page = await conversationApi.list();
    setConversations(page.items);
  };

  const handleNewConversation = async () => {
    if (!isLoggedIn) return setShowLoginModal(true);
    if (DEMO_MODE) {
      setCurrentConversationId(`demo-${Date.now()}`);
      resetConversationState();
      setShowClearConfirm(false);
      setShowConversationSidebar(false);
      return;
    }
    const conversation = await conversationApi.create();
    setConversations(prev => [conversation, ...prev]);
    setCurrentConversationId(conversation.id);
    resetConversationState();
    setShowClearConfirm(false);
    setShowConversationSidebar(false);
  };

  const handleClear = () => {
    if (messages.length === 0) {
      handleNewConversation().catch(console.error);
      return;
    }
    setShowClearConfirm(true);
  };

  const handleClearConfirm = () => {
    handleNewConversation().catch(console.error);
  };

  const handleSelectConversation = async (id: string) => {
    if (loading || id === currentConversationId) {
      setShowConversationSidebar(false);
      return;
    }
    const detail = await conversationApi.get(id);
    applyConversation(detail.conversation, detail.messages);
    setShowConversationSidebar(false);
  };

  const handleDeleteConversation = async (id: string) => {
    if (!window.confirm('确定删除这条对话记录吗？删除后无法恢复。')) return;
    await conversationApi.remove(id);
    const remaining = conversations.filter(item => item.id !== id);
    setConversations(remaining);
    if (id === currentConversationId) {
      if (remaining[0]) {
        const detail = await conversationApi.get(remaining[0].id);
        applyConversation(detail.conversation, detail.messages);
      } else {
        setCurrentConversationId(null);
        resetConversationState();
      }
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const updated = await conversationApi.rename(id, title);
    setConversations(prev => prev.map(item => item.id === id ? { ...item, ...updated } : item));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const user = await authApi.login(loginUsername, loginPassword);
      setCurrentUser(user);
      setShowLoginModal(false);
      setAnimationKey(prev => prev + 1);
      const page = await conversationApi.list();
      setConversations(page.items);
      if (page.items[0]) {
        const detail = await conversationApi.get(page.items[0].id);
        applyConversation(detail.conversation, detail.messages);
      } else {
        setCurrentConversationId(null);
        resetConversationState();
      }
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : '登录失败，请重试');
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // The local session is cleared even if the server session already expired.
    }
    setCurrentUser(null);
    setConversations([]);
    setCurrentConversationId(null);
    setShowConversationSidebar(false);
    setShowAccountManagement(false);
    setShowProfileSettings(false);
    setShowLoginModal(true);
    setLoginUsername('');
    setLoginPassword('');
    resetConversationState();
  };

  const handleSend = async (text: string) => {
    if (!isLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    if (DEMO_MODE) {
      const userMsgId = Date.now().toString();
      const aiMsgId = (Date.now() + 1).toString();
      setMessages(prev => [...prev, { id: userMsgId, role: 'user', content: text }]);
      setLoading(true);
      window.setTimeout(() => {
        setMessages(prev => [...prev, {
          id: aiMsgId,
          role: 'assistant',
          content: '这是 DOHO 前端演示模式。当前页面展示界面、动效和交互结构，后端战略诊断服务暂未接入。',
        }]);
        setProgress(prev => Math.min(prev + 20, 100));
        setLoading(false);
      }, 650);
      return;
    }
    let conversationId = currentConversationId;
    if (!conversationId) {
      const conversation = await conversationApi.create();
      conversationId = conversation.id;
      setCurrentConversationId(conversation.id);
      setConversations(prev => [conversation, ...prev]);
      initChat();
    }
    const userMsgId = Date.now().toString();
    const aiMsgId = (Date.now() + 1).toString();
    
    const userMsg: ChatMessage = { id: userMsgId, role: 'user', content: text };
    const initialAiMsg: ChatMessage = { id: aiMsgId, role: 'assistant', content: '', isStreaming: true };
    
    setMessages(prev => [...prev, userMsg, initialAiMsg]);
    
    setLoading(true);
    setCorrelatedConcept(null);
    try {
      const response = await sendMessage(text, conversationId, {
        onReasoning: (chunk) => {
          setMessages(prev => prev.map(msg =>
            msg.id === aiMsgId ? { ...msg, reasoningContent: chunk } : msg
          ));
        },
        onContentChunk: (chunk) => {
          setMessages(prev => prev.map(msg =>
            msg.id === aiMsgId ? { ...msg, content: chunk } : msg
          ));
        }
      });
      
      if (response.reply) {
         setMessages(prev => prev.map(msg =>
            msg.id === aiMsgId ? { ...msg, content: response.reply, isStreaming: false } : msg
         ));
      }
      
      setProgress(response.progress || 0);
      setCurrentThemeId(response.theme || 'industry_context');
      
      if (response.correlatedConcept) {
        setCorrelatedConcept(response.correlatedConcept);
      }

      if (response.isThemeCompleted && response.themeSummary) {
        setThemeSummaries(prev => ({
          ...prev,
          [response.theme]: response.themeSummary
        }));
      }

      if (response.isFinished && response.finalReport) {
        setFinalReport(response.finalReport);
        setTimeout(() => setShowReport(true), 1500); // Small delay to read last message
      }

      window.setTimeout(() => refreshConversations().catch(console.error), 250);

    } catch (err) {
      console.error(err);
      setMessages(prev => prev.map(msg =>
        msg.id === aiMsgId ? { ...msg, content: "非常抱歉，推演过程遇到了网络或解析错误，请您重试。", isStreaming: false } : msg
      ));
    } finally {
      setLoading(false);
    }
  };

  const ProgressPanel = ({ onClose }: { onClose?: () => void }) => (
    <div className={`p-6 ${onClose ? 'pt-[max(1.5rem,env(safe-area-inset-top))]' : ''}`}>
      <div className={`flex items-center ${onClose ? 'justify-between mb-8' : 'mb-6'}`}>
        <h2 className="text-[10px] text-text-dim uppercase tracking-[2px]">
          诊断状态流转
        </h2>
        {onClose && (
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-bg-base border border-border-main text-text-main hover:text-primary hover:border-primary/50 transition-colors text-lg leading-none">✕</button>
        )}
      </div>

      <div className="mb-8">
        <div className="flex justify-between text-xs mb-2 text-text-dim">
          <span>总进度</span>
          <span className="font-medium text-text-main">{progress}%</span>
        </div>
        <div className="h-1 w-full bg-bg-base rounded-full overflow-hidden">
          <div 
            className="h-full bg-primary transition-all duration-1000 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="space-y-6 relative before:absolute before:inset-0 before:ml-2.5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-px before:bg-gradient-to-b before:from-border-main before:via-border-main before:to-transparent">
        {THEMES.map((theme) => {
          const summarizedText = themeSummaries[theme.id];
          const isActive = currentThemeId === theme.id;
          const isCompleted = !!summarizedText;

          return (
            <div key={theme.id} className="relative flex items-start gap-4">
              <div className="relative z-10 shrink-0 mt-1 bg-surface py-1">
                {isCompleted ? (
                  <div className="w-5 h-5 rounded-full flex items-center justify-center">
                    <CheckCircle2 className="text-primary" size={16} />
                  </div>
                ) : isActive ? (
                  <div className="w-5 h-5 rounded-full flex items-center justify-center">
                    <div className="w-2 h-2 bg-primary rounded-full shadow-[0_0_10px_#D4AF37] animate-pulse" />
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-full flex items-center justify-center">
                    <div className="w-1.5 h-1.5 bg-border-main rounded-full" />
                  </div>
                )}
              </div>
              <div className="pt-0.5 flex-1 pb-2">
                <h3 className={`text-sm tracking-wide ${isActive ? 'text-primary font-semibold' : isCompleted ? 'text-text-main' : 'text-text-dim'}`}>
                  {theme.label}
                </h3>
                {isActive && (
                  <p className="text-[10px] text-text-dim mt-1.5 animate-pulse">深度思考与引导中...</p>
                )}
                {isCompleted && summarizedText && (
                  <div className="mt-3 text-xs bg-bg-base p-3 rounded-lg border border-border-main shadow-[0_5px_15px_rgba(0,0,0,0.3)] text-text-dim leading-relaxed">
                    {summarizedText}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <AnimatePresence>
        {correlatedConcept && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="mt-10 bg-[rgba(255,78,0,0.05)] border-l-[3px] border-accent p-4 relative overflow-hidden"
          >
            <div className="text-accent tracking-widest text-[10px] font-bold uppercase flex items-center mb-1 gap-1">
              <ChevronRight size={14} /> 核心战略法则
            </div>
            <p className="text-text-main text-[13px] leading-relaxed">
              {correlatedConcept}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return (
    <div className="relative flex w-full h-dvh h-screen bg-bg-base overflow-hidden font-sans text-text-main">
      {/* Ambient Canvas Nebula Background */}
      <CanvasNebula />

      {currentUser && (
        <ConversationSidebar
          open={showConversationSidebar}
          user={currentUser}
          conversations={conversations}
          activeId={currentConversationId}
          onClose={() => setShowConversationSidebar(false)}
          onCreate={() => handleNewConversation().catch(console.error)}
          onSelect={(id) => handleSelectConversation(id).catch(console.error)}
          onRename={(id, title) => handleRenameConversation(id, title).catch(console.error)}
          onDelete={(id) => handleDeleteConversation(id).catch(console.error)}
          onManageAccounts={() => {
            setShowConversationSidebar(false);
            setShowAccountManagement(true);
          }}
          onManageProfile={(section) => {
            setShowConversationSidebar(false);
            setProfileSettingsSection(section);
            setShowProfileSettings(true);
          }}
          onLogout={() => handleLogout().catch(console.error)}
        />
      )}

      {currentUser?.canManageAccounts && (
        <AccountManagementModal user={currentUser} open={showAccountManagement} onClose={() => setShowAccountManagement(false)} />
      )}

      {currentUser && (
        <ProfileSettingsModal
          open={showProfileSettings}
          section={profileSettingsSection}
          user={currentUser}
          onClose={() => setShowProfileSettings(false)}
          onUserUpdated={setCurrentUser}
        />
      )}

      {/* Left Chat Pane */}
      <div className="relative z-10 flex-1 flex flex-col h-full bg-surface/10 backdrop-blur-[4px] border-r border-border-main shadow-2xl">
        <header className="px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] bg-transparent z-10 flex items-center">
           <div className="min-w-0 flex-1 flex items-center gap-3">
             <button
               type="button"
               onClick={() => isLoggedIn ? setShowConversationSidebar(true) : setShowLoginModal(true)}
               className="flex h-9 w-9 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary transition-colors hover:bg-primary/20"
               title="对话记录"
               aria-label="打开对话记录"
             >
               <Menu size={22} />
             </button>
             <span className="truncate text-sm font-medium text-text-main/90">
               {conversations.find(item => item.id === currentConversationId)?.title || 'DOHO'}
             </span>
           </div>
           <button 
             onClick={handleClear}
             className="ml-auto p-2 rounded-full bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors shrink-0"
             title="新建对话"
           >
             <SquarePen size={18} />
           </button>
           <button 
             onClick={() => setShowMobilePanel(true)}
             className="lg:hidden ml-3 p-2 rounded-full bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors shrink-0"
           >
             <Sparkles size={18} />
           </button>
           <button 
             onClick={() => setShowDesktopPanel(true)}
             className="hidden lg:flex ml-3 p-2 rounded-full bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors shrink-0"
           >
             <Sparkles size={18} />
           </button>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 relative">
          {messages.length === 0 && !loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
              <div className="doho-loader-wrapper">
                <div className="doho-loader"></div>
                <span className="doho-letter">D</span>
                <span className="doho-letter">o</span>
                <span className="doho-letter">h</span>
                <span className="doho-letter">o</span>
                <span className="doho-letter">&nbsp;</span>
                <span className="doho-letter">A</span>
                <span className="doho-letter">g</span>
                <span className="doho-letter">e</span>
                <span className="doho-letter">n</span>
                <span className="doho-letter">t</span>
              </div>
              <div key={animationKey} className="mt-8 flex flex-col space-y-3 max-w-[300px] sm:max-w-sm mx-auto w-full px-4">
                <motion.div 
                  initial={{ opacity: 0, x: -15 }} 
                  animate={{ opacity: 1, x: 0 }} 
                  transition={{ delay: 0.1, duration: 0.4, ease: "easeOut" }}
                  className="flex items-center gap-2.5 bg-surface/80 backdrop-blur-md border border-white/5 py-2.5 px-3.5 rounded-2xl rounded-tl-sm shadow-sm self-start"
                >
                  <Bot className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-[14px] text-text-main">我是你的企业专属AI教练</span>
                </motion.div>

                <motion.div 
                  initial={{ opacity: 0, x: -15 }} 
                  animate={{ opacity: 1, x: 0 }} 
                  transition={{ delay: 0.3, duration: 0.4, ease: "easeOut" }}
                  className="flex items-center gap-2.5 bg-surface/80 backdrop-blur-md border border-white/5 py-2.5 px-3.5 rounded-2xl rounded-tl-sm shadow-sm self-start"
                >
                  <Target className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-[14px] text-text-main">擅长企业战略与产品</span>
                </motion.div>

                <motion.div 
                  initial={{ opacity: 0, x: -15 }} 
                  animate={{ opacity: 1, x: 0 }} 
                  transition={{ delay: 0.5, duration: 0.4, ease: "easeOut" }}
                  className="flex items-center gap-2.5 bg-surface/80 backdrop-blur-md border border-white/5 py-2.5 px-3.5 rounded-2xl rounded-tl-sm shadow-sm self-start"
                >
                  <Activity className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-[14px] text-text-main">帮你诊断经营卡点</span>
                </motion.div>
              </div>
            </div>
          ) : (
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={msg.role === 'assistant' ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex w-full max-w-3xl mx-auto ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`rounded-2xl ${msg.role === 'user' ? 'p-4 sm:p-5 bg-surface border border-border-main text-text-main rounded-tr-sm shadow-md max-w-[85%] sm:max-w-[80%]' : `border border-border-main rounded-tl-sm ${msg.reasoningContent || msg.content ? 'bg-surface p-4 sm:p-5 text-text-main shadow-[0_10px_30px_rgba(0,0,0,0.3)] max-w-[85%] sm:max-w-[80%]' : 'bg-surface p-4 text-text-dim shadow-md flex items-center gap-2'}`}`}>
                  {msg.role === 'assistant' ? (
                     <div className="flex flex-col w-full">
                       {msg.reasoningContent && !msg.content ? (
                         <div className="max-h-48 overflow-y-auto w-full">
                           <div className="text-[10px] text-primary uppercase tracking-widest font-bold mb-2 flex items-center gap-2">
                             {msg.isStreaming && <Loader2 className="animate-spin w-3 h-3" />} 模型思考中
                           </div>
                           <div className="text-xs whitespace-pre-wrap opacity-70 leading-relaxed">{msg.reasoningContent}</div>
                         </div>
                       ) : msg.content ? (
                         <div className="prose-sm custom-prose max-w-none text-text-main w-full">
                           <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                           {msg.isStreaming && <span className="inline-block w-1.5 h-4 ml-1 align-middle bg-primary animate-pulse" />}
                         </div>
                       ) : msg.isStreaming ? (
                         <div className="flex items-center gap-2 text-sm">
                           <Loader2 className="animate-spin w-4 h-4 text-primary" />
                           深度思考中...
                         </div>
                       ) : (
                         <div className="prose-sm custom-prose max-w-none text-text-main w-full">
                           <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                         </div>
                       )}
                     </div>
                  ) : (
                     <div className="prose-sm custom-prose whitespace-pre-wrap">{msg.content}</div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          )}
          <div ref={messagesEndRef} />
        </main>

        <InputArea onSend={handleSend} disabled={loading || showReport} />
      </div>

      {/* Desktop Right Panel */}
      {showDesktopPanel && (
        <div className="hidden lg:flex w-80 flex-col bg-surface h-full overflow-y-auto border-l border-border-main">
          <ProgressPanel onClose={() => setShowDesktopPanel(false)} />
        </div>
      )}

      {/* Mobile Progress Panel */}
      <AnimatePresence>
        {showMobilePanel && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={() => setShowMobilePanel(false)}
          >
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute right-0 top-0 h-full w-[280px] sm:w-80 bg-surface border-l border-border-main overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <ProgressPanel onClose={() => setShowMobilePanel(false)} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Final Report Modal */}
      <AnimatePresence>
        {showReport && finalReport && (
          <motion.div 
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 md:p-8"
          >
             <motion.div
               initial={{ opacity: 0, y: 50, scale: 0.95 }}
               animate={{ opacity: 1, y: 0, scale: 1 }}
               className="bg-surface border border-border-main rounded-xl shadow-2xl w-full max-w-4xl h-[85vh] sm:h-[90vh] flex flex-col overflow-hidden"
             >
               <div className="p-4 sm:p-6 border-b border-border-main flex items-center justify-between bg-bg-base">
                 <div className="flex items-center gap-3">
                   <div className="bg-primary/20 text-primary p-2 rounded-lg">
                      <FileText size={20} />
                   </div>
                   <h2 className="text-xl sm:text-2xl font-bold font-serif text-text-main">战略体检报告</h2>
                 </div>
                 <button 
                   onClick={() => setShowReport(false)}
                   className="text-text-dim hover:text-primary px-4 py-2 transition-colors uppercase tracking-widest text-[11px] font-bold"
                 >
                   关闭
                 </button>
               </div>
               <div className="flex-1 overflow-y-auto p-6 sm:p-8 prose custom-prose max-w-none text-text-main">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{finalReport}</ReactMarkdown>
               </div>
             </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clear Confirm Modal */}
      <AnimatePresence>
        {showClearConfirm && (
          <motion.div 
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             exit={{ opacity: 0 }}
             className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
             <motion.div
               initial={{ opacity: 0, scale: 0.95, y: 10 }}
               animate={{ opacity: 1, scale: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.95, y: 10 }}
               className="bg-surface border border-border-main rounded-xl shadow-2xl p-6 w-full max-w-sm"
             >
               <div className="flex items-center gap-3 mb-4">
                 <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center text-accent">
                   <SquarePen size={20} />
                 </div>
                 <h3 className="text-lg font-bold text-text-main font-serif">新建诊断</h3>
               </div>
               <p className="text-sm text-text-dim mb-8 leading-relaxed">
                 将创建一条新的战略诊断，当前对话会保留在侧边栏中。
               </p>
               <div className="flex gap-3 justify-end">
                 <button 
                   onClick={() => setShowClearConfirm(false)}
                   className="px-5 py-2.5 rounded-lg text-sm text-text-dim hover:text-text-main hover:bg-bg-base transition-colors"
                 >
                   取消
                 </button>
                 <button 
                   onClick={handleClearConfirm}
                   className="px-5 py-2.5 rounded-lg text-sm font-medium bg-accent/10 text-accent hover:bg-accent/20 border border-accent/20 hover:border-accent/40 transition-colors shadow-[0_0_15px_rgba(255,78,0,0.1)]"
                 >
                   新建对话
                 </button>
               </div>
             </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Login Modal */}
      <AnimatePresence>
        {showLoginModal && !isLoggedIn && !booting && (
          <motion.div 
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             exit={{ opacity: 0 }}
             className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
             <motion.div
               initial={{ opacity: 0, scale: 0.9, y: 20 }}
               animate={{ opacity: 1, scale: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.9, y: 20 }}
               className="w-full max-w-md"
             >
               <form onSubmit={handleLogin} className="login-form-container mx-auto">
                 <div className="login-content-z">
                   <div className="flex flex-col items-center mb-4">
                     <div className="w-20 h-20 rounded-full bg-gradient-to-br from-primary/20 to-transparent flex items-center justify-center border border-primary/30 shadow-[0_0_30px_rgba(212,175,55,0.15)] mb-5 relative overflow-hidden group">
                       <div className="absolute inset-0 bg-primary/10 group-hover:bg-primary/20 transition-colors duration-500 rounded-full"></div>
                       <Lock size={32} className="text-primary relative z-10 transition-transform duration-500 group-hover:scale-110" />
                     </div>
                     <p className="login-heading">DOHO</p>
                     <p className="login-subheading">企业战略教练平台</p>
                   </div>
                   
                   <div className="space-y-5">
                     <div className="login-field group">
                       <User className="login-input-icon" />
                       <input 
                         type="text" 
                         placeholder="登录账号" 
                         className="login-input-field" 
                         value={loginUsername}
                         onChange={(e) => setLoginUsername(e.target.value)}
                         autoComplete="username"
                         required
                       />
                     </div>
                     
                     <div className="login-field group">
                       <Lock className="login-input-icon" />
                       <input 
                         type="password" 
                         placeholder="安全口令" 
                         className="login-input-field" 
                         value={loginPassword}
                         onChange={(e) => setLoginPassword(e.target.value)}
                         autoComplete="current-password"
                         required
                       />
                     </div>
                   </div>

                   {loginError && (
                     <p className="text-accent text-[12px] font-medium text-center mt-5 tracking-widest animate-pulse bg-accent/10 py-2.5 rounded-xl border border-accent/20 shadow-[0_0_15px_rgba(255,78,0,0.15)]">{loginError}</p>
                   )}
                   
                   <div className="login-btn-row">
                     <button type="submit" className="premium-login-btn group/btn">
                       <div className="premium-login-btn-inner">
                         进入 EYOSON
                         <ChevronRight size={20} className="text-primary" />
                       </div>
                     </button>
                   </div>
                 </div>
               </form>
             </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {booting && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-bg-base">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      )}

    </div>
  );
}

export default function App() {
  if (STRUCTURE_PREVIEW) return <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#090b0f] text-sm text-slate-400">正在加载结构查看器…</div>}><StructureViewerPreview /></Suspense>;
  return MARINE_MODE ? <MarineApp /> : <LegacyApp />;
}
