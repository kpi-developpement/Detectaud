"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { formatTime } from "@/lib/format";
import Help from "../help/Help";
import styles from "./AudioTimeline.module.css";

export interface AudioTimelineHandle {
  seek: (sec: number) => void;
}

export interface TimelineMarker {
  t: number;
  label: string;
  /** kw = retained keyword, ai = semantic signal, weak = uncertain detection */
  kind: "kw" | "ai" | "weak";
}

interface Props {
  src: string;
  duration: number | null;
  markers: TimelineMarker[];
  onTime: (sec: number) => void;
  onPlayingChange?: (playing: boolean) => void;
}

interface Cluster {
  t: number;
  kind: TimelineMarker["kind"];
  labels: string[];
}

/** Markers closer than `minPct` of the track are merged so they never overlap. */
function clusterMarkers(markers: TimelineMarker[], total: number, minPct = 3): Cluster[] {
  if (total <= 0) return [];
  const rank = { kw: 0, ai: 1, weak: 2 } as const;
  const sorted = [...markers].filter((m) => isFinite(m.t)).sort((a, b) => a.t - b.t);
  const out: Cluster[] = [];
  for (const m of sorted) {
    const last = out[out.length - 1];
    if (last && ((m.t - last.t) / total) * 100 < minPct) {
      if (!last.labels.includes(m.label)) last.labels.push(m.label);
      if (rank[m.kind] < rank[last.kind]) last.kind = m.kind;
    } else {
      out.push({ t: m.t, kind: m.kind, labels: [m.label] });
    }
  }
  return out;
}

/**
 * Player whose timeline shows detections as markers (keyword: champagne, AI: violet,
 * uncertain: hollow). Nearby detections are grouped into one marker with a count.
 */
const AudioTimeline = forwardRef<AudioTimelineHandle, Props>(function AudioTimeline(
  { src, duration, markers, onTime, onPlayingChange },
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
  const clusters = useMemo(() => clusterMarkers(markers, total), [markers, total]);

  return (
    <div className={styles.wrap}>
      <audio
        id="forensic-audio-player"
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          onPlayingChange?.(true);
        }}
        onPause={() => {
          setPlaying(false);
          onPlayingChange?.(false);
        }}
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
        {clusters.map((c, i) => {
          const text = `${formatTime(c.t)} · ${c.labels.join(", ")}`;
          return (
            <button
              key={`${c.t}-${i}`}
              type="button"
              className={`${styles.marker} ${styles[c.kind]}`}
              style={{ left: `${pct(c.t)}%` }}
              onClick={() => seek(Math.max(0, c.t - 1))}
              aria-label={`Écouter ${c.labels.map((l) => `« ${l} »`).join(", ")} à ${formatTime(c.t)}`}
              title={text}
            >
              {c.labels.length > 1 && <span className={styles.count}>{c.labels.length}</span>}
            </button>
          );
        })}
      </div>

      <span className={`${styles.clock} mono`}>
        {formatTime(time)} <span>/ {formatTime(total)}</span>
      </span>
      {markers.length > 0 && <Help k="timeline" />}
    </div>
  );
});

export default AudioTimeline;
