"use client";

import { useEffect, useRef, useState } from "react";

const endpoint = "/api/video/continuous";
const source = "REAL_E88_USB_MIRROR";
const button = "aurora-glass rounded border border-white/20 px-3 py-2 text-sm disabled:opacity-50";
type Snapshot = {
  source: string; source_id: string; session_id: string; status: string; active: boolean;
  fps: number; inference_fps: number; error: string | null; inference_error: string | null;
  frame: { sequence: number; age_ms: number } | null;
  prediction: { sequence: number } | null;
};
type Annotation = {
  source: string; source_id: string; session_id: string; origin: string;
  sequence: number; latency_ms: number; annotated_jpeg: string;
  result: { kind: string; model: string; inference_ms: number;
    detections: { label: string; confidence: number; track_id: number | null }[];
    tracks_started?: number; retained_tracks?: { track_id: number }[] };
};

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(endpoint + path, {
    ...init, headers: { "X-Guardian": "continuous-video" }, cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new RequestError(response.status, typeof body?.detail === "string" ? body.detail : `E88 request failed (HTTP ${response.status})`);
  }
  return response;
}

const stopSession = (id: string) => request("/" + encodeURIComponent(id), { method: "DELETE", keepalive: true });
const message = (error: unknown) => error instanceof Error ? error.message : "Backend connection unavailable";

export function LiveDroneMonitor() {
  const [id, setId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [annotation, setAnnotation] = useState<Annotation | null>(null);
  const [error, setError] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const mounted = useRef(false);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (countdownTimer.current) clearInterval(countdownTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const url = "/" + encodeURIComponent(id);
    let timer: ReturnType<typeof setTimeout>;
    let sequence: number | null = null;
    async function poll() {
      let again = true;
      try {
        const data: Snapshot = await (await request(url, { signal: controller.signal })).json();
        if (controller.signal.aborted) return;
        if (data.source !== source || data.source_id !== id) {
          setSnapshot(null); setAnnotation(null); setDisconnected(true);
          setError("Unexpected source or session. Real E88 feed unavailable."); again = false; return;
        }
        setSnapshot(data); setDisconnected(false); setError("");
        if (!data.active) { setAnnotation(null); again = false; return; }
        if (data.status !== "running" || !data.frame || data.frame.age_ms > 10_000 || data.error || data.inference_error || !data.prediction) {
          setAnnotation(null); sequence = null; return;
        }
        if (data.prediction.sequence !== sequence) {
          try {
            const sample: Annotation = await (await request(url + "/annotated", { signal: controller.signal })).json();
            if (controller.signal.aborted) return;
            if (sample.source !== source || sample.source_id !== id || sample.session_id !== data.session_id ||
                sample.origin !== "REAL MODEL" || sample.result.kind !== "urban_detection" || !sample.annotated_jpeg) {
              throw new Error("Annotated response provenance could not be verified");
            }
            sequence = sample.sequence;
            setAnnotation(sample);
          } catch (err) {
            if (controller.signal.aborted) return;
            setAnnotation(null); sequence = null; setError(message(err));
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSnapshot(null); setAnnotation(null); sequence = null; setError(message(err)); setDisconnected(true);
        if (err instanceof RequestError && err.status === 404) { setId(null); again = false; }
      } finally {
        if (again && !controller.signal.aborted) timer = setTimeout(poll, 500);
      }
    }
    void poll();
    return () => {
      controller.abort(); clearTimeout(timer);
      void stopSession(id).catch(() => {});
    };
  }, [id]);

  async function start() {
    setBusy(true); setError(""); setSnapshot(null); setAnnotation(null); setDisconnected(false);
    try {
      const receipt = await (await request("/e88", { method: "POST" })).json();
      if (mounted.current) setId(receipt.id);
      else await stopSession(receipt.id);
    } catch (err) {
      if (mounted.current) { setError(message(err)); setDisconnected(true); }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function scheduleStart() {
    setId(null); setSnapshot(null); setAnnotation(null); setError(""); setDisconnected(false);
    let remaining = 10;
    setCountdown(remaining);
    countdownTimer.current = setInterval(() => {
      remaining -= 1; setCountdown(remaining);
      if (remaining === 0) {
        clearInterval(countdownTimer.current!); countdownTimer.current = null;
        void start();
      }
    }, 1000);
  }

  async function stop() {
    if (countdownTimer.current) { clearInterval(countdownTimer.current); countdownTimer.current = null; setCountdown(0); }
    if (!id) return;
    setBusy(true); setAnnotation(null);
    try { await stopSession(id); setId(null); setSnapshot(null); setError(""); setDisconnected(false); }
    catch (err) { setError(message(err)); setDisconnected(true); }
    finally { setBusy(false); }
  }

  const active = !!id && (!snapshot || snapshot.active);
  const live = snapshot?.status === "running" && snapshot.active && !!snapshot.frame && snapshot.frame.age_ms <= 10_000 && !disconnected;
  const interrupted = snapshot?.status === "failed" || snapshot?.status === "unavailable";
  const status = countdown ? `Starting in ${countdown} s` : busy ? "Request in progress" : disconnected ? "Disconnected" :
    interrupted ? "Capture interrupted" : live ? "REAL · Live capture" : snapshot?.status === "starting" ? "Connecting" :
    snapshot?.status === "running" ? "Awaiting camera frames" : snapshot?.status === "stopping" ? "Stopping" : "Disconnected";
  const metric = (value: number | undefined, unit: string) => value === undefined ? "—" : `${value.toFixed(1)} ${unit}`;
  const displayed = live && !busy ? annotation : null;
  const visibleTrackIds = new Set(displayed?.result.detections.flatMap(item => item.track_id === null ? [] : [item.track_id]));
  const activeTrackCount = displayed?.result.retained_tracks === undefined ? undefined :
    new Set([...visibleTrackIds, ...displayed.result.retained_tracks.map(item => item.track_id)]).size;
  return (
    <section aria-label="Live Drone Monitor" className="aurora-glass space-y-4 rounded-lg border border-white/10 p-4 text-sm">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Live Drone Monitor</h2>
          <p className="aurora-mono text-xs text-[var(--aurora-text-muted)]">{source} · Session only</p></div>
        <span role="status" className={`rounded border px-3 py-1 ${live ? "border-emerald-400/50 text-emerald-300" : "border-amber-400/40 text-amber-200"}`}>{status}</span>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={scheduleStart} disabled={busy || active || countdown > 0}>Start Live E88</button>
        <button type="button" className={button} onClick={() => void stop()} disabled={busy || (!id && !countdown)}>Stop Live E88</button>
        <span className="text-xs text-[var(--aurora-text-muted)]">REAL source only · SIM playback is separate</span>
      </div>
      <p className="text-xs text-[var(--aurora-text-secondary)]">Start gives you 10 seconds to restore GUARDIAN-USB-Mirror and check RC UFO. Keep the mirror window open and unminimized. You can leave the dashboard in the foreground.</p>
      {(error || snapshot?.error || snapshot?.inference_error) && <p role="alert" className="border border-amber-400/30 bg-amber-400/10 p-3 text-amber-200">{[error, snapshot?.error, snapshot?.inference_error].filter(Boolean).join(" · ")}</p>}
      {interrupted && <p>Restore the mirror and select Start Live E88 to reconnect. Capture interruptions clear the displayed frame.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Capture FPS", metric(live ? snapshot?.fps : undefined, "FPS")], ["Inference FPS", metric(live ? snapshot?.inference_fps : undefined, "FPS")], ["Capture-to-result latency", metric(displayed?.latency_ms, "ms")]].map(([label, value]) =>
          <div key={label} className="border border-white/10 bg-black/20 p-3"><p className="text-xs text-[var(--aurora-text-muted)]">{label}</p><p className="mt-1 text-xl font-medium tabular-nums">{value}</p></div>)}
      </div>
      <div className="flex min-h-64 items-center justify-center overflow-hidden rounded border border-white/10 bg-black/40">
        {displayed ? /* eslint-disable-next-line @next/next/no-img-element */
          <img className="max-h-[65vh] w-full object-contain" alt="Real E88 annotated camera frame" src={`data:image/jpeg;base64,${displayed.annotated_jpeg}`} /> :
          <p className="p-5 text-center text-[var(--aurora-text-muted)]">{live ? "Awaiting an annotated YOLOX sample" : "No live camera frame available"}</p>}
      </div>
      {displayed && <div className="space-y-2">
        <p className="aurora-mono text-xs">{displayed.result.model} · {displayed.origin} · Frame {displayed.sequence} · {metric(displayed.result.inference_ms, "ms")} model</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="border border-white/10 p-3"><p className="text-xs">Detections in sample</p><p className="text-xl tabular-nums">{displayed.result.detections.length}</p></div>
          <div className="border border-white/10 p-3"><p className="text-xs">Active tracks (visible + retained)</p><p className="text-xl tabular-nums">{activeTrackCount ?? "—"}</p></div>
          <div className="border border-white/10 p-3"><p className="text-xs">Estimated unique session tracks</p><p className="text-xl tabular-nums">{displayed.result.tracks_started ?? "—"}</p></div>
        </div>
        <p className="text-xs text-[var(--aurora-text-muted)]">Anonymous track IDs are scoped to this session. Occlusion or camera movement may split or incorrectly associate tracks, so these estimates can differ from the number of distinct people.</p>
        <h3 className="font-medium">Detections in annotated frame</h3>
        {displayed.result.detections.length ? <ul className="divide-y divide-white/10">{displayed.result.detections.map((item, index) =>
          <li key={`${item.track_id}-${index}`} className="flex justify-between py-2"><span>{item.label} · {item.track_id === null ? "Unassigned" : `Anonymous session track #${item.track_id}`}</span><span>{(item.confidence * 100).toFixed(1)}%</span></li>)}</ul> : <p>No detections in this sample.</p>}
      </div>}
    </section>
  );
}
