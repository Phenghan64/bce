import { ArrowUp, AudioLines, Keyboard, Loader2, Send, Square } from 'lucide-react';
import React, { PointerEvent, useEffect, useRef, useState } from 'react';
import { useStreamingVoiceInput } from '../hooks/useStreamingVoiceInput';
import { VoiceInputOverlay } from './VoiceInputOverlay';

interface InputAreaProps {
  onSend: (text: string) => void | Promise<void>;
  disabled?: boolean;
  onStop?: () => void | Promise<void>;
  taskState?: 'idle' | 'submitting' | 'running' | 'cancelling';
}

const CANCEL_DISTANCE_PX = 80;
const MAX_RECORDING_MS = 60_000;

export const InputArea: React.FC<InputAreaProps> = ({ onSend, disabled, onStop, taskState = 'idle' }) => {
  const [input, setInput] = useState('');
  const [isVoiceMode, setIsVoiceMode] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const {
    isRecording,
    transcription,
    volume,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useStreamingVoiceInput();
  const pointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const maxTimerRef = useRef<number | undefined>(undefined);
  const elapsedTimerRef = useRef<number | undefined>(undefined);
  const recordingStartedAtRef = useRef(0);
  const recordingStartedRef = useRef(false);
  const startPromiseRef = useRef<Promise<void> | null>(null);
  const cancelingRef = useRef(false);
  const finishingRef = useRef(false);

  const clearVoiceTimers = () => {
    window.clearTimeout(maxTimerRef.current);
    window.clearInterval(elapsedTimerRef.current);
  };

  const handleSend = () => {
    if (!input.trim() || disabled) return;
    void onSend(input.trim());
    setInput('');
  };

  const finishVoice = async (cancel: boolean) => {
    if (finishingRef.current) return;
    clearVoiceTimers();
    if (!recordingStartedRef.current) return;
    finishingRef.current = true;
    setIsPressing(false);
    let textToSend = '';
    let nextError = '';
    try {
      await startPromiseRef.current;
      if (cancel) {
        await cancelRecording();
      } else {
        setIsFinalizing(true);
        const finalText = await stopRecording();
        textToSend = [input.trim(), finalText.trim()].filter(Boolean).join(' ');
        if (!textToSend) nextError = '没有识别到语音，请重试';
      }
    } catch (reason) {
      nextError = reason instanceof Error ? reason.message : '语音识别失败，请重试';
      await cancelRecording();
    } finally {
      recordingStartedRef.current = false;
      pointerIdRef.current = null;
      startPromiseRef.current = null;
      cancelingRef.current = false;
      finishingRef.current = false;
      setIsPressing(false);
      setIsCanceling(false);
      setIsFinalizing(false);
      setElapsedMs(0);
    }
    if (nextError) setVoiceError(nextError);
    if (textToSend) {
      setInput('');
      setIsVoiceMode(false);
      await onSend(textToSend);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0 || finishingRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerIdRef.current = event.pointerId;
    startYRef.current = event.clientY;
    cancelingRef.current = false;
    setIsCanceling(false);
    setVoiceError('');
    setIsPressing(true);
    recordingStartedRef.current = true;
    recordingStartedAtRef.current = Date.now();
    startPromiseRef.current = startRecording();
    elapsedTimerRef.current = window.setInterval(() => {
      setElapsedMs(Math.min(MAX_RECORDING_MS, Date.now() - recordingStartedAtRef.current));
    }, 100);
    maxTimerRef.current = window.setTimeout(() => void finishVoice(false), MAX_RECORDING_MS);
    navigator.vibrate?.(35);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== event.pointerId || !recordingStartedRef.current) return;
    event.preventDefault();
    const shouldCancel = event.clientY - startYRef.current < -CANCEL_DISTANCE_PX;
    if (shouldCancel !== cancelingRef.current) {
      cancelingRef.current = shouldCancel;
      setIsCanceling(shouldCancel);
    }
  };

  const handlePointerEnd = (event: PointerEvent<HTMLButtonElement>, canceled = false) => {
    if (pointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* capture already released */ }
    pointerIdRef.current = null;
    setIsPressing(false);
    void finishVoice(canceled || cancelingRef.current);
  };

  useEffect(() => () => clearVoiceTimers(), []);

  return (
    <>
      <VoiceInputOverlay
        active={isPressing || isRecording}
        canceling={isCanceling}
        finalizing={isFinalizing}
        elapsedMs={elapsedMs}
        volume={volume}
        transcription={transcription}
      />
      <div className="relative z-10 w-full shrink-0 border-t border-white/[.04] bg-bg-base/70 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:px-4 sm:pt-4">
        <div className={`input-cosmic-wrapper w-full ${isVoiceMode ? 'is-voice-mode' : ''}`}>
          <div className="cosmic-stardust" />
          <div className="cosmic-ring" />
          <div className="cosmic-starfield" />
          <div className="cosmic-nebula" />

          {isVoiceMode ? (
            <button
              type="button"
              disabled={disabled || isFinalizing}
              className={`doho-voice-hold-button ${isPressing || isRecording ? 'is-recording' : ''} ${isCanceling ? 'is-canceling' : ''}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={(event) => handlePointerEnd(event)}
              onPointerCancel={(event) => handlePointerEnd(event, true)}
              onContextMenu={(event) => event.preventDefault()}
              aria-label="按住说话，松开发送，上滑取消"
            >
              {isFinalizing ? '正在识别…' : isRecording ? (isCanceling ? '松开取消' : '松开发送') : '按住说话'}
            </button>
          ) : (
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  handleSend();
                }
              }}
              disabled={disabled}
              placeholder="描述你的蛋白、酶或科研目标……"
              className="cosmic-input"
              style={onStop ? { paddingRight: 96 } : undefined}
              rows={1}
            />
          )}

          <div className="absolute right-2 top-1/2 z-20 flex -translate-y-1/2 items-center gap-2">
            {onStop ? <>
              {taskState === 'idle' && <button type="button" onClick={() => setIsVoiceMode(value => !value)} disabled={disabled || isRecording || isFinalizing} className="doho-voice-toggle" aria-label={isVoiceMode ? '切换到键盘输入' : '切换到语音输入'} title={isVoiceMode ? '键盘输入' : '语音输入'}>{isVoiceMode ? <Keyboard size={18} /> : <AudioLines size={18} />}</button>}
              <button type="button" onClick={() => taskState === 'running' ? void onStop() : taskState === 'idle' ? handleSend() : undefined}
                disabled={taskState === 'submitting' || taskState === 'cancelling' || (taskState === 'idle' && (disabled || !input.trim() || isVoiceMode))}
                className="cosmic-send-btn" aria-label={taskState === 'running' ? '停止当前任务' : taskState === 'cancelling' ? '正在停止任务' : taskState === 'submitting' ? '正在提交任务' : '发送消息'}
                title={taskState === 'running' ? '停止当前任务' : taskState === 'cancelling' ? '正在停止任务' : taskState === 'submitting' ? '正在提交任务' : '发送'}>
                {taskState === 'submitting' || taskState === 'cancelling' ? <Loader2 size={18} className="animate-spin" /> : taskState === 'running' ? <Square size={15} fill="currentColor" /> : <ArrowUp size={19} />}
              </button>
            </> : !isVoiceMode && input.trim() ? (
              <button
                type="button"
                onClick={handleSend}
                disabled={disabled}
                className="cosmic-send-btn"
                aria-label="发送消息"
                title="发送"
              >
                <div className="wormhole-border" />
                <Send size={16} className="relative z-10 ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isRecording || isPressing || isFinalizing) return;
                  setIsVoiceMode(value => !value);
                  setVoiceError('');
                }}
                disabled={disabled}
                className="doho-voice-toggle"
                aria-label={isVoiceMode ? '切换到键盘输入' : '切换到语音输入'}
                title={isVoiceMode ? '键盘输入' : '语音输入'}
              >
                {isVoiceMode ? <Keyboard size={18} /> : <AudioLines size={18} />}
              </button>
            )}
          </div>
        </div>
        {voiceError && <p className="mx-auto mt-2 max-w-[800px] px-2 text-[11px] text-red-300">{voiceError}</p>}
      </div>
    </>
  );
};
