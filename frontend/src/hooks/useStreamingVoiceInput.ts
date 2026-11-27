import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAsrPacket, gzipAsrPayload, parseAsrPacket } from '../utils/asrProtocol';

const AUDIO_SEND_INTERVAL_MS = 200;
const ASR_CONNECT_TIMEOUT_MS = 10_000;
const FINAL_RESULT_TIMEOUT_MS = 2_600;

type AudioContextConstructor = new(options?: AudioContextOptions) => AudioContext;

interface VoiceSession {
  stream: MediaStream;
  audioContext: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  muteGain: GainNode;
  socket: WebSocket | null;
  pcmChunks: Int16Array[];
  transcript: string;
  socketReady: boolean;
  stopRequested: boolean;
  stopping: boolean;
  finalPacketQueued: boolean;
  finalResolved: boolean;
  sendChain: Promise<void>;
  receiveChain: Promise<void>;
  flushTimer?: number;
  connectTimer?: number;
  finalTimer?: number;
  resolveFinal?: (value: string) => void;
  error?: Error;
}

function concatenateInt16(chunks: Int16Array[]) {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const result = new Int16Array(length);
  let offset = 0;
  chunks.forEach((chunk) => {
    result.set(chunk, offset);
    offset += chunk.length;
  });
  return result;
}

function resampleTo16k(input: Float32Array, sourceRate: number) {
  const ratio = sourceRate / 16_000;
  if (ratio <= 1) {
    const output = new Int16Array(input.length);
    input.forEach((sample, index) => {
      const clamped = Math.max(-1, Math.min(1, sample));
      output[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    });
    return output;
  }
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Int16Array(outputLength);
  for (let index = 0; index < outputLength; index += 1) {
    const sourcePosition = index * ratio;
    const left = Math.floor(sourcePosition);
    const right = Math.min(input.length - 1, left + 1);
    const weight = sourcePosition - left;
    const sample = (input[left] || 0) * (1 - weight) + (input[right] || 0) * weight;
    const clamped = Math.max(-1, Math.min(1, sample));
    output[index] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return output;
}

function asrUrl() {
    const url = new URL('/doho/ws/asr', window.location.href);
  url.protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

export function useStreamingVoiceInput() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcription, setTranscription] = useState('');
  const [volume, setVolume] = useState(0);
  const sessionRef = useRef<VoiceSession | null>(null);

  const resolveFinal = useCallback((session: VoiceSession) => {
    if (session.finalResolved) return;
    session.finalResolved = true;
    window.clearTimeout(session.finalTimer);
    window.clearTimeout(session.connectTimer);
    session.resolveFinal?.(session.transcript.trim());
  }, []);

  const sendPacketInOrder = useCallback((session: VoiceSession, packet: Uint8Array) => {
    session.sendChain = session.sendChain.then(() => {
      if (session.socket?.readyState === WebSocket.OPEN) session.socket.send(packet);
    }).catch((reason) => {
      session.error ||= reason instanceof Error ? reason : new Error('语音数据发送失败');
    });
  }, []);

  const flushAudio = useCallback((session: VoiceSession, isLast = false) => {
    if (!session.socketReady || session.finalPacketQueued) return;
    const chunks = session.pcmChunks.splice(0);
    if (!chunks.length && !isLast) return;
    const pcm = concatenateInt16(chunks);
    if (isLast) session.finalPacketQueued = true;
    sendPacketInOrder(session, buildAsrPacket(
      gzipAsrPayload(new Uint8Array(pcm.buffer)),
      0x02,
      isLast ? 0x02 : 0,
      false,
      true,
    ));
  }, [sendPacketInOrder]);

  const connectAsr = useCallback((session: VoiceSession) => {
    const socket = new WebSocket(asrUrl());
    socket.binaryType = 'arraybuffer';
    session.socket = socket;
    session.connectTimer = window.setTimeout(() => {
      session.error ||= new Error('连接豆包语音识别超时');
      socket.close();
      if (session.stopRequested) resolveFinal(session);
    }, ASR_CONNECT_TIMEOUT_MS);

    socket.addEventListener('open', () => {
      window.clearTimeout(session.connectTimer);
      session.socketReady = true;
      const request = {
        user: { uid: `doho_${Date.now()}`, did: 'doho_web', platform: 'web' },
        audio: { format: 'pcm', rate: 16_000, bits: 16, channel: 1, codec: 'raw' },
        request: {
          model_name: 'bigmodel',
          enable_nonstream: false,
          enable_punc: true,
          enable_ddc: true,
          result_type: 'incremental',
        },
      };
      sendPacketInOrder(session, buildAsrPacket(
        gzipAsrPayload(new TextEncoder().encode(JSON.stringify(request))),
        0x01,
      ));
      flushAudio(session, session.stopRequested);
    });

    socket.addEventListener('message', (event) => {
      session.receiveChain = session.receiveChain.then(async () => {
        const response = parseAsrPacket(event.data as ArrayBuffer);
        if (response.messageType === 0x0f) {
          throw new Error(String(response.payload.message || '豆包语音识别失败'));
        }
        const rawResult = response.payload.result;
        const result = Array.isArray(rawResult) ? rawResult[0] : rawResult;
        if (result && typeof result === 'object' && 'text' in result && typeof result.text === 'string') {
          session.transcript = result.text;
          setTranscription(result.text);
        }
        if (response.isLast) resolveFinal(session);
      }).catch((reason) => {
        session.error ||= reason instanceof Error ? reason : new Error('语音识别响应错误');
        if (session.stopRequested) resolveFinal(session);
      });
    });
    socket.addEventListener('error', () => {
      session.error ||= new Error('豆包语音识别连接失败');
      if (session.stopRequested) resolveFinal(session);
    });
    socket.addEventListener('close', () => {
      if (session.stopRequested) resolveFinal(session);
    });
  }, [flushAudio, resolveFinal, sendPacketInOrder]);

  const stopCapture = useCallback((session: VoiceSession) => {
    window.clearInterval(session.flushTimer);
    try { session.processor.disconnect(); } catch { /* already disconnected */ }
    try { session.source.disconnect(); } catch { /* already disconnected */ }
    try { session.muteGain.disconnect(); } catch { /* already disconnected */ }
    session.stream.getTracks().forEach((track) => track.stop());
    void session.audioContext.close().catch(() => {});
    setIsRecording(false);
    setVolume(0);
  }, []);

  const startRecording = useCallback(async () => {
    if (sessionRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前设备不支持麦克风录音');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    try {
      const AudioContextClass = window.AudioContext
        || (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
      if (!AudioContextClass) throw new Error('当前设备不支持实时音频处理');
      const audioContext = new AudioContextClass();
      await audioContext.resume();
      const source = audioContext.createMediaStreamSource(stream);
      const processor = audioContext.createScriptProcessor(4096, 1, 1);
      const muteGain = audioContext.createGain();
      muteGain.gain.value = 0;
      source.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioContext.destination);
      const session: VoiceSession = {
        stream,
        audioContext,
        source,
        processor,
        muteGain,
        socket: null,
        pcmChunks: [],
        transcript: '',
        socketReady: false,
        stopRequested: false,
        stopping: false,
        finalPacketQueued: false,
        finalResolved: false,
        sendChain: Promise.resolve(),
        receiveChain: Promise.resolve(),
      };
      sessionRef.current = session;
      setTranscription('');
      setIsRecording(true);
      processor.onaudioprocess = (event) => {
        if (session.stopping) return;
        const input = event.inputBuffer.getChannelData(0);
        let energy = 0;
        for (let index = 0; index < input.length; index += 1) energy += input[index] * input[index];
        setVolume(Math.min(1, Math.sqrt(energy / input.length) * 5));
        session.pcmChunks.push(resampleTo16k(input, audioContext.sampleRate));
      };
      connectAsr(session);
      session.flushTimer = window.setInterval(() => flushAudio(session, false), AUDIO_SEND_INTERVAL_MS);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }, [connectAsr, flushAudio]);

  const stopRecording = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || session.stopping) return '';
    session.stopping = true;
    session.stopRequested = true;
    stopCapture(session);
    const finalPromise = new Promise<string>((resolve) => {
      session.resolveFinal = resolve;
      session.finalTimer = window.setTimeout(() => resolveFinal(session), FINAL_RESULT_TIMEOUT_MS);
    });
    if (session.socketReady) flushAudio(session, true);
    const finalText = await finalPromise;
    try { session.socket?.close(); } catch { /* already closed */ }
    sessionRef.current = null;
    if (!finalText && session.error) throw session.error;
    return finalText;
  }, [flushAudio, resolveFinal, stopCapture]);

  const cancelRecording = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    session.stopping = true;
    session.stopRequested = true;
    stopCapture(session);
    try { session.socket?.close(); } catch { /* already closed */ }
    window.clearTimeout(session.connectTimer);
    window.clearTimeout(session.finalTimer);
    sessionRef.current = null;
    setTranscription('');
  }, [stopCapture]);

  useEffect(() => () => {
    const session = sessionRef.current;
    if (!session) return;
    stopCapture(session);
    try { session.socket?.close(); } catch { /* already closed */ }
    sessionRef.current = null;
  }, [stopCapture]);

  return { isRecording, transcription, volume, startRecording, stopRecording, cancelRecording };
}
