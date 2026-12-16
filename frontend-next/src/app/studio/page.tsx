"use client";

import { useEffect, useState } from "react";

type Studio = {
  name: string;
  role: string;
  connected: boolean;
  users: { name: string; role: string; enabled: number }[];
  quota: { used: number; reserved: number; cap: number; warning: number };
  files: {
    id: string;
    name: string;
    category: string;
    owner: string;
    size: number;
    state: string;
    sha256: string;
  }[];
};
const api = "/api/studio";
const sections = [
  "Dataset Manager",
  "Annotation Studio",
  "Training Centre",
  "Evaluation Centre",
  "Model Registry",
];
const button =
  "cursor-pointer rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm hover:border-blue-400 disabled:opacity-50";
const field =
  "min-w-0 rounded-lg border border-white/20 bg-[#121419] px-3 py-2 text-sm";
const panel = "aurora-glass space-y-4 rounded-2xl border border-white/10 p-5";
const bytes = (n: number) => n.toLocaleString() + " B";

export default function StudioPage() {
  const [data, setData] = useState<Studio | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [section, setSection] = useState(0);
  async function run(path = "", method = "GET", body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(api + path, {
        method,
        cache: "no-store",
        headers: {
          "X-Guardian": "studio",
          "Content-Type":
            body instanceof File
              ? "application/octet-stream"
              : "application/json",
        },
        body: body instanceof File ? body : JSON.stringify(body),
      });
      if (res.status === 401) {
        setData(null);
        if (!path) return;
      }
      if (!res.ok) {
        const message = (await res.json()).detail;
        throw new Error(
          typeof message === "string" ? message : "Check the submitted values.",
        );
      }
      if (path === "/logout") setData(null);
      else if (path) await run();
      else setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  const admin = data?.role === "administrator";
  const q = data?.quota;
  const total = q ? q.used + q.reserved : 0;
  return (
    <main className="h-dvh overflow-y-auto bg-[radial-gradient(ellipse_at_top_left,#112442,transparent_55%)]">
      <div className="mx-auto max-w-6xl space-y-6 px-5 py-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <a href="/" className="text-xs tracking-widest text-blue-300">
              ← GUARDIAN GIS
            </a>
            <h1 className="mt-3 text-3xl font-semibold">
              AI Development Studio
            </h1>
          </div>
          {data && (
            <div>
              {data.name} · {data.role}{" "}
              <button className={button} onClick={() => run("/logout", "POST")}>
                Sign out
              </button>
            </div>
          )}
        </header>
        {error && (
          <p role="alert" className="text-rose-300">
            {error}
          </p>
        )}
        {busy && <p role="status">Connecting…</p>}
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          {!data || !q ? (
            <form
              className={panel + " mx-auto mt-16 grid max-w-sm"}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                void run(
                  "/login",
                  "POST",
                  Object.fromEntries(new FormData(form)),
                );
                form.reset();
              }}
            >
              <h2 className="text-xl">Team sign in</h2>
              <input
                className={field}
                name="name"
                autoComplete="username"
                placeholder="Account name"
                aria-label="Account name"
                required
              />
              <input
                className={field}
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="Password"
                aria-label="Password"
                required
              />
              <button className={button}>Sign in</button>
            </form>
          ) : (
            <>
              <section className={panel}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl">
                    Google Drive ·{" "}
                    {data.connected ? "Connected" : "Unavailable"}
                  </h2>
                  <button className={button} onClick={() => run()}>
                    Refresh
                  </button>
                </div>
                {!data.connected && (
                  <p>
                    Ask the owner to check connectivity and renew local Google
                    consent.
                  </p>
                )}
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={
                      total >= q.warning
                        ? "h-full bg-amber-400"
                        : "h-full bg-blue-400"
                    }
                    style={{ width: (100 * total) / q.cap + "%" }}
                  />
                </div>
                <p className="font-mono text-xs">
                  {bytes(q.used)} stored · {bytes(q.reserved)} reserved ·{" "}
                  {bytes(q.cap)} limit
                </p>
                {total >= q.warning && (
                  <p className="text-amber-300">
                    Storage warning threshold reached
                  </p>
                )}
                {admin && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={button}
                      onClick={() => run("/reconcile", "POST")}
                    >
                      Prepare folders & reconcile
                    </button>
                    <button
                      className={button}
                      onClick={() => run("/backup", "POST")}
                    >
                      Back up SQLite
                    </button>
                  </div>
                )}
              </section>
              <nav className="flex flex-wrap gap-2">
                {sections.map((title, i) => (
                  <button
                    key={title}
                    aria-pressed={section === i}
                    className={
                      button +
                      " aria-pressed:border-blue-400 aria-pressed:text-blue-200"
                    }
                    onClick={() => setSection(i)}
                  >
                    {title}
                  </button>
                ))}
              </nav>
              <section className={panel}>
                <h2 className="text-xl">{sections[section]}</h2>
                <p className="text-sm text-slate-400">
                  {
                    [
                      "Environmental classification and segmentation files only. Dataset versioning is pending.",
                      "Upload annotation files below. Interactive editing is pending.",
                      "Pending · One training job at a time.",
                      "Pending · Evaluation reports and comparisons.",
                      "Pending · Model review interface.",
                    ][section]
                  }
                </p>
                {section < 2 && (
                  <form
                    key={section}
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      const file = form.get("file") as File;
                      void run(
                        "/files/" +
                          form.get("category") +
                          "?name=" +
                          encodeURIComponent(file.name),
                        "POST",
                        file,
                      );
                    }}
                  >
                    <select
                      className={field}
                      name="category"
                      aria-label="Destination"
                    >
                      {section === 1 ? (
                        <option value="annotations">Annotations</option>
                      ) : (
                        <>
                          <option value="raw_datasets">Raw datasets</option>
                          <option value="processed_datasets">
                            Processed datasets
                          </option>
                        </>
                      )}
                    </select>
                    <input
                      required
                      className={field}
                      name="file"
                      type="file"
                      aria-label="Environmental file"
                      accept=".png,.jpg,.jpeg,.webp,.tif,.tiff,.json,.csv"
                    />
                    <button disabled={!data.connected} className={button}>
                      Upload · 16 MB max
                    </button>
                  </form>
                )}
              </section>
              <section className={panel}>
                <h2 className="text-xl">Managed files</h2>
                {!data.files.length && (
                  <p className="text-slate-400">No files yet.</p>
                )}
                {data.files.map((f) => (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"
                  >
                    <div className="min-w-0 break-all">
                      <strong>{f.name}</strong>
                      <p className="text-sm text-slate-400">
                        {f.category} · {bytes(f.size)} · {f.owner} · {f.state}
                      </p>
                      <code className="text-xs">{f.sha256}</code>
                    </div>
                    {f.state === "ready" && (
                      <div className="flex gap-2">
                        <a className={button} href={api + "/files/" + f.id}>
                          Download
                        </a>
                        {admin && (
                          <button
                            className={button}
                            onClick={() => {
                              if (
                                confirm(
                                  "Permanently delete " +
                                    f.name +
                                    " from Drive?",
                                )
                              )
                                void run("/files/" + f.id, "DELETE");
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </section>
              {admin && (
                <section className={panel}>
                  <h2 className="text-xl">Administration</h2>
                  <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      void run("/limits", "PUT", {
                        cap: Number(form.get("cap")),
                        warning: Number(form.get("warning")),
                      });
                    }}
                  >
                    {(["cap", "warning"] as const).map((key) => (
                      <label key={key} className="grid text-sm">
                        {key} in bytes
                        <input
                          className={field}
                          name={key}
                          type="number"
                          defaultValue={q[key]}
                          min={1}
                          max={10000000000}
                          required
                        />
                      </label>
                    ))}
                    <button className={button}>Save limits</button>
                  </form>
                  {data.users
                    .filter((u) => u.role === "collaborator")
                    .map((u) => (
                      <form
                        className="flex flex-wrap items-center gap-3"
                        key={u.name}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = e.currentTarget;
                          void run("/users/" + u.name, "PUT", {
                            enabled: true,
                            password: new FormData(form).get("password"),
                          });
                          form.reset();
                        }}
                      >
                        <span>
                          {u.name} · {u.enabled ? "Active" : "Disabled"}
                        </span>
                        <input
                          className={field}
                          name="password"
                          type="password"
                          required
                          minLength={14}
                          maxLength={128}
                          autoComplete="new-password"
                          placeholder="New password · 14+ characters"
                          aria-label={"New password for " + u.name}
                        />
                        <button className={button}>
                          Set password & enable
                        </button>
                        {!!u.enabled && (
                          <button
                            type="button"
                            className={button}
                            onClick={() =>
                              run("/users/" + u.name, "PUT", { enabled: false })
                            }
                          >
                            Disable & revoke
                          </button>
                        )}
                      </form>
                    ))}
                </section>
              )}
            </>
          )}
        </fieldset>
      </div>
    </main>
  );
}
