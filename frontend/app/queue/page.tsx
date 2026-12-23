"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "@/components/Shell";
import {
  ApiError,
  approveDraft,
  clearAuth,
  DraftRecord,
  fetchDrafts,
  getStoredUser,
  getToken,
  mediaUrl,
  rejectDraft,
  updateDraft,
} from "@/lib/api";

const FILTERS = [["", "All"], ["PENDING_REVIEW", "Pending"], ["NEEDS_CLARIFICATION", "Needs info"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"]];
const label = (s: string) => FILTERS.find((f) => f[0] === s)?.[1] ?? s;

function pretty(d?: DraftRecord | null): string {
  if (!d || d.payload_json == null) return "{}";
  if (typeof d.payload_json === "string") {
    try {
      return JSON.stringify(JSON.parse(d.payload_json), null, 2);
    } catch {
      return d.payload_json;
    }
  }
  return JSON.stringify(d.payload_json, null, 2);
}

function parsePayload(value: string): Record<string, unknown> {
  let payload: unknown;
  try {
    payload = JSON.parse(value);
  } catch {
    throw new Error("The record must contain valid JSON.");
  }
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new Error("The record payload must be a JSON object.");
  }
  return payload as Record<string, unknown>;
}

function isJsonObject(value: string): boolean {
  try {
    parsePayload(value);
    return true;
  } catch {
    return false;
  }
}

export default function QueuePage() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [selected, setSelected] = useState<DraftRecord | null>(null);
  const [json, setJson] = useState("");
  const [filter, setFilter] = useState("");
  const [department, setDepartment] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<"save" | "approve" | "reject" | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  const initialized = useRef(false);
  const requestedDraft = useRef<DraftRecord["id"] | undefined>(undefined);

  function choose(d: DraftRecord | null) {
    setSelected(d);
    setJson(pretty(d));
  }

  async function load(status: string, dept: string, keep?: DraftRecord["id"]) {
    const ticket = ++latest.current;
    try {
      const data = await fetchDrafts(dept || undefined, status || undefined);
      if (ticket !== latest.current) return; // a newer filter was picked
      setDrafts(data);
      choose(data.find((d) => String(d.id) === String(keep)) ?? data[0] ?? null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuth();
        router.replace("/login?message=Your%20session%20expired.%20Please%20sign%20in%20again.");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to fetch queue");
    } finally {
      if (ticket === latest.current) setLoading(false);
    }
  }

  useEffect(() => {
    const user = getStoredUser();
    if (!getToken() || !user) {
      clearAuth();
      router.replace("/login?message=Please%20sign%20in%20to%20view%20the%20review%20queue.");
      return;
    }
    const admin = user.department === "ALL";
    setIsAdmin(admin);
    if (!initialized.current) {
      initialized.current = true;
      const params = new URLSearchParams(window.location.search);
      const initialStatus = params.get("status") ?? "";
      const initialDepartment = admin ? params.get("department") ?? "" : "";
      requestedDraft.current = params.get("draft") ?? undefined;
      if (initialStatus !== filter || initialDepartment !== department) {
        setFilter(initialStatus);
        setDepartment(initialDepartment);
        return;
      }
    }
    setMessage(""); setError("");
    setLoading(true);
    load(filter, department, selected?.id ?? requestedDraft.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, department]);

  async function act(run: () => Promise<unknown>, done: string, action: "save" | "approve" | "reject") {
    setError(""); setMessage(""); setBusy(true);
    setBusyAction(action);
    try {
      await run();
      setMessage(done);
      await load(filter, department, selected?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
      setBusyAction(null);
    }
  }

  const closed = selected?.status === "APPROVED" || selected?.status === "REJECTED";
  const valid = isJsonObject(json);

  return (
    <Shell>
      <div className="flex h-full flex-col">
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-pearl px-5 py-3">
          <h1 className="mr-auto text-lg font-bold">Review queue</h1>
          {isAdmin && (
            <label className="flex items-center gap-2 text-xs font-semibold">
              Department
              <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-full border border-line bg-white px-3 py-1.5">
                <option value="">All departments</option>
                <option value="SALES">Sales</option>
                <option value="FINANCE">Finance</option>
                <option value="RECOVERY">Recovery</option>
                <option value="CUSTOMER_SERVICE">Customer service</option>
                <option value="MARKETING_LEADS">Marketing &amp; leads</option>
                <option value="FILE_TRANSFER_POSSESSION">File transfer</option>
              </select>
            </label>
          )}
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map(([value, name]) => (
              <button key={name} onClick={() => setFilter(value)} aria-pressed={filter === value}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold ${filter === value ? "bg-ink text-white shadow-md shadow-ink/20" : "bg-base hover:bg-line"}`}>{name}</button>
            ))}
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-rows-[35%_1fr] lg:grid-cols-[20rem_1fr] lg:grid-rows-1">
          <ul className="overflow-y-auto border-b border-line bg-pearl lg:border-r lg:border-b-0">
            {loading && <li className="p-5 text-sm text-muted">Loading review queue…</li>}
            {!loading && drafts.length === 0 && !error && <li className="p-5 text-sm text-muted">Nothing here. Send a message from Chat, or pick another filter.</li>}
            {drafts.map((d) => (
              <li key={d.id}>
                <button onClick={() => { choose(d); setMessage(""); setError(""); }} aria-current={selected?.id === d.id}
                  className={`w-full cursor-pointer border-b border-l-4 border-b-base p-4 text-left ${selected?.id === d.id ? "border-l-accent bg-white" : "border-l-transparent hover:bg-white"}`}>
                  <span className="flex justify-between gap-2 text-xs"><b>{d.department}</b><span className="text-muted">{label(d.status)}</span></span>
                  <span className="mt-1 line-clamp-2 text-sm">{d.summary}</span>
                  {d.injection_flagged && <span className="mt-1 block text-xs font-semibold text-red-700">Suspicious instructions</span>}
                </button>
              </li>
            ))}
          </ul>

          <section className="overflow-y-auto p-4 sm:p-6">
            {!selected && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {!selected ? <p className="text-sm text-muted">Select a draft to check and approve.</p> : (
              <div className="mx-auto max-w-4xl space-y-5">
                <h2 className="text-3xl font-bold tracking-tight">{selected.summary}</h2>
                {selected.injection_flagged && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><b>Prompt injection detected:</b> {selected.injection_reason}. The instructions in the message were ignored.</p>}
                {selected.followup_question && <p className="rounded-xl bg-tint p-3 text-sm"><b>Follow up needed:</b> {selected.followup_question}</p>}

                {!!selected.missing_fields?.length && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <b>Missing information:</b> {selected.missing_fields.join(", ")}
                  </div>
                )}

                <div className="grid gap-4 xl:grid-cols-2">
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">Original message</h3>
                    <p className="w-fit whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-ink text-white shadow-lg shadow-ink/15 px-4 py-3">{selected.extracted_text}</p>
                    {selected.media_path && selected.input_type === "image" && <img src={mediaUrl(selected.media_path)} alt="Uploaded receipt" className="max-h-64 rounded-lg border border-line" />}
                    {selected.media_path && selected.input_type === "audio" && <audio controls src={mediaUrl(selected.media_path)} className="w-full" />}
                  </div>
                  <label className="block text-sm font-semibold">Record (editable JSON)
                    <textarea rows={11} spellCheck={false} readOnly={closed} value={json} onChange={(e) => setJson(e.target.value)} className="field mt-2 font-mono text-xs font-normal" />
                    {!valid && <span role="alert" className="text-xs text-red-700">This is not valid JSON yet. Fix it to approve.</span>}
                  </label>
                </div>

                <details className="rounded-xl border border-line bg-pearl p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">What the agent looked up</summary>
                  <ul className="mt-2 space-y-1">
                    {(selected.tool_trace_json ?? []).length === 0 && <li className="text-muted">No database lookups.</li>}
                    {(selected.tool_trace_json ?? []).map((t, i) => <li key={i} className="break-words"><code className="text-xs">{t.tool}({JSON.stringify(t.args)})</code>: {t.result?.summary}</li>)}
                  </ul>
                </details>

                <div role="status">
                  {message && <p className="text-sm font-semibold text-emerald-700">{message}</p>}
                  {error && <p className="text-sm text-red-700">{error}</p>}
                </div>
                <div className="flex gap-3">
                  <button className="btn btn-quiet" disabled={busy || closed || !valid} onClick={() => act(() => updateDraft(selected.id, parsePayload(json)), "Changes saved.", "save")}>
                    {busyAction === "save" ? "Saving…" : "Save"}
                  </button>
                  <button className="btn btn-main" disabled={busy || closed || !valid} onClick={() => act(() => approveDraft(selected.id, parsePayload(json)), "Approved and saved.", "approve")}>
                    {busyAction === "approve" ? "Approving…" : "Approve"}
                  </button>
                  <button className="btn btn-quiet text-red-700" disabled={busy || closed} onClick={() => act(() => rejectDraft(selected.id, "Rejected by staff reviewer"), "Draft rejected.", "reject")}>
                    {busyAction === "reject" ? "Rejecting…" : "Reject"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </Shell>
  );
}
