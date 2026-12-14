"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { KeywordMatch, SemanticSignal } from "@/lib/types";
import { formatTime } from "@/lib/format";
import styles from "./AudioTimeline.module.css";

export interface AudioTimelineHandle {
  seek: (sec: number) => void;
}

interface Props {
  src: string;
  duration: number | null;
  matches: KeywordMatch[];
  signals: SemanticSignal[];
  onTime: (sec: number) => void;
}

/**
 * Player with a timeline where every keyword hit (champagne) and AI signal (violet)
 * is a clickable marker that jumps to the exact second.
 */
const AudioTimeline = forwardRef<AudioTimelineHandle, Props>(function AudioTimeline(
  { src, duration, matches, signals, onTime },
  ref
) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(duration || 0);

  useEffect(() => {
    setTime(0);
    setPlaying(false);
    setTotal(duration || 0);
  }, [src, duration]);

  const seek = (sec: number) => {
    const el = audio.current;
    if (!el) return;
    el.currentTime = Math.max(0, sec);
    el.play().catch(() => {});
  };

  useImperativeHandle(ref, () => ({ seek }));

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const pct = (sec: number) => (total > 0 ? Math.min(100, (sec / total) * 100) : 0);

  return (
    <div className={styles.wrap}>
      <audio
        id="forensic-audio-player"
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => isFinite(e.currentTarget.duration) && setTotal(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime);
          onTime(e.currentTarget.currentTime);
        }}
      />
      <button type="button" className={styles.play} onClick={toggle} aria-label={playing ? "Mettre en pause" : "Écouter"}>
        {playing ? (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <rect x="3.5" y="3" width="3" height="10" rx="1" fill="currentColor" />
            <rect x="9.5" y="3" width="3" height="10" rx="1" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4.5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.4 2.7a.6.6 0 0 0-.9.5z" fill="currentColor" />
          </svg>
        )}
      </button>

      <div className={styles.timeline}>
        <input
          type="range"
          className={styles.range}
          min={0}
          max={total || 0}
          step={0.1}
          value={time}
          aria-label="Position dans l'enregistrement"
          aria-valuetext={`${formatTime(time)} sur ${formatTime(total)}`}
          onChange={(e) => seek(Number(e.target.value))}
          style={{ ["--progress" as string]: `${pct(time)}%` }}
        />
        {matches.map((m, i) => (
          <button
            key={`m-${i}`}
            type="button"
            className={`${styles.marker} ${styles.kw}`}
            style={{ left: `${pct(m.timestamp_sec)}%` }}
            onClick={() => seek(m.timestamp_sec)}
            aria-label={`Écouter « ${m.keyword} » à ${formatTime(m.timestamp_sec)}`}
            title={`${formatTime(m.timestamp_sec)} · ${m.keyword}`}
          />
        ))}
        {signals.map((s, i) => (
          <button
            key={`s-${i}`}
            type="button"
            className={`${styles.marker} ${styles.signal}`}
            style={{ left: `${pct(s.timestamp_sec)}%` }}
            onClick={() => seek(s.timestamp_sec)}
            aria-label={`Écouter le signal « ${s.label} » à ${formatTime(s.timestamp_sec)}`}
            title={`${formatTime(s.timestamp_sec)} · ${s.label}`}
          />
        ))}
      </div>

      <span className={`${styles.clock} mono`}>
        {formatTime(time)} <span>/ {formatTime(total)}</span>
      </span>
    </div>
  );
});

export default AudioTimeline;
