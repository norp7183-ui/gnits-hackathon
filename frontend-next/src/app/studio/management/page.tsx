"use client";

import { useEffect, useState } from "react";

type Health = {
  database: string;
  version: number;
  size: number;
  integrity: boolean;
  free: number;
  cache: number;
  cacheLimit: number;
  quota: { used: number; reserved: number; cap: number; warning: number };
  connected: boolean;
  scheduled: boolean;
  synced: number | null;
  transfers: { name: string; state: string; size: number }[];
  errors: { subject: string; created: number }[];
  backups: { key: string; created: number; size: number; uploaded: boolean }[];
};

const panel = "aurora-glass space-y-3 rounded-2xl border border-white/10 p-5";
const button = "cursor-pointer rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm hover:border-blue-400 disabled:opacity-50";
const bytes = (value: number) => value.toLocaleString() + " B";
const date = (value?: number | null) => value ? new Date(value * 1000).toLocaleString() : "No record";

export default function Management() {
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  async function refresh(action?: string) {
    setBusy(true);
    setError("");
    try {
      if (action) {
        const response = await fetch("/api/studio/" + action, {
          method: "POST", headers: { "X-Guardian": "studio" },
        });
        if (!response.ok) setError((await response.json()).detail || "Operation failed");
      }
      const response = await fetch("/api/studio/management", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403
        ? "Administrator sign-in required" : "Database status unavailable");
      setData(await response.json());
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Status unavailable");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void refresh(); }, []);
  return (
    <main className="h-dvh overflow-y-auto bg-[radial-gradient(ellipse_at_top_left,#112442,transparent_55%)]">
      <div className="mx-auto max-w-5xl space-y-6 px-5 py-10">
        <a className="text-xs tracking-widest text-blue-300" href="/studio">← AI DEVELOPMENT STUDIO</a>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold">Database & storage</h1>
          <button className={button} disabled={busy} onClick={() => refresh()}>Refresh status</button>
        </header>
        {busy && <p role="status">Checking services…</p>}
        {error && <p role="alert" className="text-rose-300">{error}</p>}
        {data && <fieldset disabled={busy} className="grid min-w-0 gap-4 md:grid-cols-2">
          <section className={panel}>
            <h2 className="text-xl">SQLite · Connected</h2>
            <p>{data.database} · Schema v{data.version} · {bytes(data.size)}</p>
            <p className={data.integrity ? "text-blue-300" : "text-rose-300"}>
              {data.integrity ? "Integrity checks passed" : "Integrity check failed"}
            </p>
            <p>Disk free · {bytes(data.free)}</p>
            <p>Backup cache · {bytes(data.cache)} / {bytes(data.cacheLimit)}</p>
            <p>20 GB disk reserve · Five verified snapshots retained</p>
          </section>
          <section className={panel}>
            <h2 className="text-xl">Google Drive · {data.connected ? "Connected" : "Unavailable"}</h2>
            <p>{bytes(data.quota.used)} stored of {bytes(data.quota.cap)}</p>
            <p>{bytes(data.quota.reserved)} reserved · Warning at {bytes(data.quota.warning)}</p>
            {data.quota.used + data.quota.reserved >= data.quota.warning && <p className="text-amber-300">Storage warning threshold reached</p>}
            <details>
              <summary className="cursor-pointer text-blue-300">Reconnect securely</summary>
              <p className="my-2">On the owner computer, run from the repository root</p>
              <code className="break-all text-sm">.\.venv\Scripts\python.exe -m src.studio_google</code>
              <p>Use the same test account and approve only drive.file. Refresh status here. Testing grants may expire after seven days.</p>
            </details>
          </section>
          <section className={panel + " md:col-span-2"}>
            <h2 className="text-xl">Backup history</h2>
            <p>Last verified snapshot · {date(data.backups[0]?.created)}</p>
            <p>Daily local backup · {data.scheduled ? "Enabled while server runs" : "Off"}</p>
            <button className={button} disabled={!data.integrity} onClick={() => refresh("management/backups")}>Create local backup</button>
            {data.backups.map(item => <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
              <span>{date(item.created)} · {bytes(item.size)} · {item.key.slice(0, 8)}</span>
              {item.uploaded ? <span>Uploaded</span> :
                <button disabled={!data.connected} className={button} onClick={() => {
                  if (confirm("Upload this private database snapshot, including account hashes and project data, to the owner's Drive?"))
                    void refresh("management/backups/" + item.key);
                }}>Upload to Drive</button>}
            </div>)}
          </section>
          <section className={panel + " md:col-span-2"}>
            <h2 className="text-xl">Synchronisation</h2>
            <p>Last completed reconciliation · {date(data.synced)}</p>
            <p>{data.transfers.length} pending or missing</p>
            {data.transfers.map((item, i) => <p className="break-all" key={i}>{item.name} · {item.state} · {bytes(item.size)}</p>)}
            <button className={button} disabled={!data.connected} onClick={() => refresh("reconcile")}>Reconcile managed files</button>
            <h3>Recent maintenance errors</h3>
            {!data.errors.length && <p>None recorded</p>}
            {data.errors.map((item, i) => <p key={i}>{date(item.created)} · {item.subject}</p>)}
          </section>
        </fieldset>}
      </div>
    </main>
  );
}
