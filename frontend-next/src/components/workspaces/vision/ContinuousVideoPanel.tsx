"use client";

import { useEffect, useRef, useState } from "react";

type UrbanResult = {
  kind: "urban_detection";
  inference_ms: number;
  model: string;
  width: number;
  height: number;
  detections: { label: string; confidence: number; xyxy: [number, number, number, number]; track_id: number }[];
  visible_counts: Record<string, number>;
  tracks_started: number;
  retained_tracks?: { track_id: number; label: string; last_seen_age_seconds: number }[];
};

type WaterResult = {
  kind: "continuous_water_segmentation";
  validation: "experimental";
  inference_ms: number;
  model: { name: string };
  mask: { width: number; height: number; data: string };
  preview: { width: number; height: number; data: string };
  visible_water_percent: number;
};

type Snapshot = {
  source: string;
  status: string;
  fps: number;
  inference_fps?: number;
  active?: boolean;
  dropped: number;
  transport_drops: number;
  recording_sha256: string | null;
  error: string | null;
  inference_error: string | null;
  frame: { jpeg: string; sequence: number; media_seconds: number | null } | null;
  prediction: {
    origin: string;
    review_status: string;
    sequence: number;
    latency_ms: number;
    media_seconds?: number | null;
    received_utc?: string;
    jpeg?: string;
    result: UrbanResult | WaterResult | {
      kind: "image_classification";
      inference_ms: number;
      model: { name: string };
      predictions: { class_id: string; label: string; score: number }[];
    };
  } | null;
  models?: Record<"urban" | "water", {
    target_fps: number;
    inference_fps: number;
    completed: number;
    prediction: Snapshot["prediction"];
    error: string | null;
  }> | null;
};

const endpoint = "/api/video/continuous";
const headers = { "X-Guardian": "continuous-video" };
const terminal = new Set(["ended", "stopped", "unavailable", "failed"]);
const button = "aurora-glass rounded border border-white/20 px-3 py-2 disabled:opacity-50";

function SampleDetails({ sample }: { sample: NonNullable<Snapshot["prediction"]> }) {
  const { result } = sample;
  return <div>
    <p>{sample.origin} · {sample.review_status} · {result.kind === "urban_detection" ? result.model : result.model.name} · Frame {sample.sequence}
      {typeof sample.media_seconds === "number" && " · " + sample.media_seconds.toFixed(2) + " s"}
      {sample.received_utc && <> · <time dateTime={sample.received_utc}>{new Date(sample.received_utc).toLocaleTimeString()}</time></>}</p>
    <p>{result.inference_ms.toFixed(1)} ms model · {sample.latency_ms.toFixed(1)} ms capture to result</p>
  </div>;
}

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
  const [mode, setMode] = useState("classification");
  const [faults, setFaults] = useState({ delay_ms: 0, drop_every: 0, disconnect_after: 0 });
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
        if (snapshot.active || !terminal.has(snapshot.status)) timer = setTimeout(poll, 240);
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

  async function start(source: "recorded" | "webcam" | "emulated") {
    setBusy(true);
    setError("");
    setData(null);
    setId(null);
    try {
      const query = new URLSearchParams({ source, mode });
      if (mode !== "combined") query.set("sample_fps", String(fps));
      if (source === "emulated") {
        for (const [key, value] of Object.entries(faults)) query.set(key, String(value));
      }
      const response = await send(endpoint + "?" + query, {
        method: "POST", body: source !== "webcam" ? file : undefined,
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

  const active = !!id && (!data || data.active || !terminal.has(data.status));
  const result = data?.prediction;
  const urbanSample = data?.models?.urban.prediction ?? result;
  const waterSample = data?.models?.water.prediction ?? result;
  const urban = urbanSample?.result.kind === "urban_detection" ? urbanSample.result : null;
  const water = waterSample?.result.kind === "continuous_water_segmentation" ? waterSample.result : null;
  const validRate = mode === "combined" || (fps >= .2 && fps <= 5);
  return (
    <section className="aurora-glass space-y-3 rounded-lg border border-white/10 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label>Inference mode <select className="rounded bg-black/40 p-1" value={mode} disabled={busy || active}
          onChange={e => setMode(e.target.value)}>
          <option value="classification">Scene classification</option>
          <option value="urban">People and vehicles</option>
          <option value="water">Visible water (experimental)</option>
          <option value="combined">Combined intelligence</option>
        </select></label>
        {mode === "combined" ? <span>Targets · Urban 2 FPS · Water 0.5 FPS</span> :
          <label>Sample FPS <input aria-label="Inference sample FPS" className="w-16 rounded bg-black/40 p-1" type="number"
            min={0.2} max={5} step={0.1} value={fps} onChange={e => setFps(Number(e.target.value))} /></label>}
        <input aria-label="Recorded video" type="file" accept="video/mp4,video/webm" disabled={busy || active}
          onChange={e => setFile(e.target.files?.[0] ?? null)} />
        <button className={button} disabled={busy || active || !file || !validRate}
          onClick={() => start("recorded")}>Play recorded video</button>
        <button className={button} disabled={busy || active || !validRate}
          onClick={() => start("webcam")}>Start laptop webcam</button>
        <button className={button} disabled={!active} onClick={() => {
          setId(null);
          setData(null);
        }}>Stop</button>
      </div>
      <details>
        <summary className="cursor-pointer">Loopback emulator</summary>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {([
            ["delay_ms", "Delay per frame (ms)", 2000],
            ["drop_every", "Drop every Nth frame", 1000],
            ["disconnect_after", "Disconnect after N delivered frames", 10000],
          ] as const).map(([key, label, max]) => (
            <label key={key}>{label} <input className="w-20 rounded bg-black/40 p-1" type="number"
              min={0} max={max} step={1} value={faults[key]} disabled={busy || active}
              onChange={e => setFaults({ ...faults, [key]: Math.min(max, Math.max(0, Math.trunc(Number(e.target.value)))) })} /></label>
          ))}
          <button className={button} disabled={busy || active || !file || !validRate}
            onClick={() => start("emulated")}>Start emulator</button>
        </div>
        <p className="mt-2">Zero disables each fault. The emulator uses the selected recording.</p>
      </details>
      {busy && <p role="status">Starting source…</p>}
      {(error || data?.error || data?.inference_error) &&
        <p role="alert">{error || data?.error || data?.inference_error}</p>}
      {data && <p role="status">{data.source} · {data.status} · {data.fps.toFixed(1)} source FPS
        {!data.models && <> · {(data.inference_fps ?? 0).toFixed(1)} inference FPS</>} · {data.dropped} inference queue drops</p>}
      {data?.models && (["urban", "water"] as const).map(name => {
        const model = data.models![name];
        const label = name === "urban" ? "Urban" : "Water";
        return model.error ? <p key={name} role="alert">{label} · {model.error}</p> :
          <p key={name}>{label} · {model.inference_fps.toFixed(1)} achieved FPS · {model.prediction ? "Latest sample below" : "Awaiting sample"}</p>;
      })}
      {data?.recording_sha256 && <p className="break-all">Recording SHA-256 {data.recording_sha256} · {data.transport_drops} emulated drops</p>}
      {data?.frame && !urban && !water && <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={data.source + " preview"} className="max-h-96 w-full object-contain" src={"data:image/jpeg;base64," + data.frame.jpeg} />
        <p>Frame {data.frame.sequence}{data.frame.media_seconds !== null && " · " + data.frame.media_seconds.toFixed(2) + " s"}</p>
      </div>}
      {water && waterSample && <div className="space-y-2">
        <p>EXPERIMENTAL · Visible water {water.visible_water_percent.toFixed(1)}% of the sampled frame</p>
        <SampleDetails sample={waterSample} />
        <div className="grid grid-cols-2 gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="Sampled water source frame" className="w-full object-contain"
            src={"data:image/jpeg;base64," + water.preview.data} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt="Experimental visible water mask" className="w-full object-contain"
            src={"data:image/png;base64," + water.mask.data} />
        </div>
        <p>White indicates predicted visible water. Coverage is an image-pixel percentage.</p>
      </div>}
      {urban && urbanSample?.jpeg && <div>
        <SampleDetails sample={urbanSample} />
        <svg className="h-auto max-h-96 w-full" viewBox={`0 0 ${urban.width} ${urban.height}`} role="img" aria-label="Sampled frame with detection boxes">
          <image href={"data:image/jpeg;base64," + urbanSample.jpeg} width={urban.width} height={urban.height} />
          {urban.detections.map(({ track_id, xyxy: [x, y, right, bottom], label }) => (
            <g key={track_id}>
              <rect x={x} y={y} width={right - x} height={bottom - y} fill="none" stroke="#38bdf8" strokeWidth={2} />
              <text x={x} y={Math.max(y + 13, 13)} fill="white" stroke="#111" strokeWidth={.6}>{label} #{track_id}</text>
            </g>
          ))}
        </svg>
        <p>Visible in sampled frame · {Object.entries(urban.visible_counts).map(([label, count]) => `${label} ${count}`).join(" · ")}</p>
        <p>Session tracks started · {urban.tracks_started} · An object may receive another ID after a gap.</p>
        {!!urban.retained_tracks?.length && <p>Retained from earlier samples · {urban.retained_tracks.length} tracks</p>}
        <ul>{urban.detections.map(item => <li key={item.track_id}>{item.label} #{item.track_id} · {(100 * item.confidence).toFixed(1)}%</li>)}</ul>
      </div>}
      {result?.result.kind === "image_classification" && <div>
        <SampleDetails sample={result} />
        <ul>{result.result.predictions.map(item => <li key={item.class_id}>{item.label} · {(100 * item.score).toFixed(1)}%</li>)}</ul>
      </div>}
    </section>
  );
}
