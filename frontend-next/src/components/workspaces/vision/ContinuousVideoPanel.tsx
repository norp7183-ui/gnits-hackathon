"use client";

import { useEffect, useRef, useState } from "react";

type Snapshot = {
  source: string;
  status: string;
  fps: number;
  dropped: number;
  error: string | null;
  inference_error: string | null;
  frame: { jpeg: string; sequence: number; media_seconds: number | null } | null;
  prediction: {
    origin: string;
    review_status: string;
    sequence: number;
    latency_ms: number;
    result: {
      inference_ms: number;
      model: { name: string };
      predictions: { class_id: string; label: string; score: number }[];
    };
  } | null;
};

const endpoint = "/api/video/continuous";
const headers = { "X-Guardian": "continuous-video" };
const terminal = new Set(["ended", "stopped", "unavailable", "failed"]);
const button = "aurora-glass rounded border border-white/20 px-3 py-2 disabled:opacity-50";

async function send(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail?.message || (typeof body?.detail === "string" && body.detail) || "Continuous video unavailable");
  }
  return response;
}

export function ContinuousVideoPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [fps, setFps] = useState(1);
  const [id, setId] = useState<string | null>(null);
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const url = endpoint + "/" + id;
    async function poll() {
      try {
        const response = await send(url, { signal: controller.signal });
        const snapshot: Snapshot = await response.json();
        if (controller.signal.aborted) return;
        setData(snapshot);
        if (!terminal.has(snapshot.status)) timer = setTimeout(poll, 240);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Video status unavailable");
        timer = setTimeout(poll, 1000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      void send(url, { method: "DELETE", keepalive: true }).catch(() => {});
    };
  }, [id]);

  async function start(source: "recorded" | "webcam") {
    setBusy(true);
    setError("");
    setData(null);
    setId(null);
    try {
      const response = await send(endpoint + "?source=" + source + "&sample_fps=" + fps, {
        method: "POST", body: source === "recorded" ? file : undefined,
      });
      const session = (await response.json()).id;
      if (mounted.current) setId(session);
      else await send(endpoint + "/" + session, { method: "DELETE", keepalive: true });
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : "Source unavailable");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const active = !!id && (!data || !terminal.has(data.status));
  const result = data?.prediction;
  return (
    <section className="aurora-glass space-y-3 rounded-lg border border-white/10 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label>Sample FPS <input aria-label="Inference sample FPS" className="w-16 rounded bg-black/40 p-1" type="number"
          min={0.2} max={5} step={0.1} value={fps} onChange={e => setFps(Number(e.target.value))} /></label>
        <input aria-label="Recorded video" type="file" accept="video/mp4,video/webm" disabled={busy || active}
          onChange={e => setFile(e.target.files?.[0] ?? null)} />
        <button className={button} disabled={busy || active || !file || fps < .2 || fps > 5}
          onClick={() => start("recorded")}>Play recorded video</button>
        <button className={button} disabled={busy || active || fps < .2 || fps > 5}
          onClick={() => start("webcam")}>Start laptop webcam</button>
        <button className={button} disabled={!active} onClick={() => {
          setId(null);
          setData(null);
        }}>Stop</button>
      </div>
      {busy && <p role="status">Starting source…</p>}
      {(error || data?.error || data?.inference_error) &&
        <p role="alert">{error || data?.error || data?.inference_error}</p>}
      {data && <p role="status">{data.source} · {data.status} · {data.fps.toFixed(1)} source FPS · {data.dropped} inference queue drops</p>}
      {data?.frame && <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={data.source + " preview"} className="max-h-96 w-full object-contain" src={"data:image/jpeg;base64," + data.frame.jpeg} />
        <p>Frame {data.frame.sequence}{data.frame.media_seconds !== null && " · " + data.frame.media_seconds.toFixed(2) + " s"}</p>
      </div>}
      {result && <div>
        <p>{result.origin} · {result.review_status} · {result.result.model.name} · Frame {result.sequence}</p>
        <p>{result.result.inference_ms.toFixed(1)} ms model · {result.latency_ms.toFixed(1)} ms capture to result</p>
        <ul>{result.result.predictions.map(item => <li key={item.class_id}>{item.label} · {(100 * item.score).toFixed(1)}%</li>)}</ul>
      </div>}
    </section>
  );
}
