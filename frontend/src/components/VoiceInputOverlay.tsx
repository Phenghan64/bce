import type { CSSProperties } from 'react';

interface Props {
  active: boolean;
  canceling: boolean;
  finalizing: boolean;
  elapsedMs: number;
  volume: number;
  transcription: string;
}

const bars = Array.from({ length: 32 }, (_, index) => index);
const particles = Array.from({ length: 18 }, (_, index) => index);

export function VoiceInputOverlay({ active, canceling, finalizing, elapsedMs, volume, transcription }: Props) {
  if (!active) return null;
  const seconds = Math.min(60, Math.ceil(elapsedMs / 1000));
  return (
    <div className={`doho-voice-overlay ${canceling ? 'is-canceling' : ''} ${finalizing ? 'is-finalizing' : ''}`} aria-live="polite">
      <div className="doho-voice-glow" style={{
        '--voice-opacity': 0.66 + Math.max(0.1, volume) * 0.28,
        '--voice-scale': 1 + Math.max(0.1, volume) * 0.28,
      } as CSSProperties} />
      <div className="doho-voice-particles" aria-hidden="true">
        {particles.map(index => <i key={index} style={{
          left: `${(index * 37) % 100}%`,
          animationDelay: `${-(index % 7) * 0.42}s`,
          animationDuration: `${2.6 + (index % 5) * 0.32}s`,
          width: `${3 + (index % 3)}px`,
          height: `${3 + (index % 3)}px`,
        }} />)}
      </div>
      <div className="doho-voice-content">
        <div className="doho-voice-transcript">{transcription || (finalizing ? '正在完成识别…' : '正在聆听…')}</div>
        <div className="doho-voice-time">{seconds}″ / 60″</div>
        <div className="doho-voice-hint">{finalizing ? '正在发送' : canceling ? '松开取消' : '松开发送，上滑取消'}</div>
        <div className="doho-voice-wave" aria-hidden="true">
          {bars.map(index => {
            const shape = 0.35 + Math.abs(Math.sin((index + 1) * 1.65)) * 0.65;
            return <i key={index} style={{ transform: `scaleY(${Math.max(0.12, volume * shape)})` }} />;
          })}
        </div>
      </div>
    </div>
  );
}
