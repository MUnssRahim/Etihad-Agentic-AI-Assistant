"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Mic, Paperclip, Square } from "lucide-react";
import Shell from "@/components/Shell";
import { fetchSamples, resetChat, SampleMessage, submitToInbox } from "@/lib/api";

type Attachment = { name: string; kind: "image" | "audio"; url: string };
type Message = {
  id: number;
  from: "you" | "agent" | "error";
  text: string;
  time: string;
  sender?: string;
  attachment?: Attachment;
  result?: Record<string, unknown>;
};

const now = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
let seq = Date.now();

function draftsIn(result: Record<string, unknown>): Record<string, unknown>[] {
  const list = result.drafts ?? (result.summary ? [result] : []);
  return Array.isArray(list)
    ? list.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    : [];
}

function replyText(result: Record<string, unknown>): string {
  const firstDraft = draftsIn(result)[0];
  const followup = result.followup_question ?? firstDraft?.followup_question;
  return [
    result.assistant_reply,
    followup,
    result.message_summary,
  ].find((value): value is string => typeof value === "string" && value.length > 0) ?? "Done.";
}

function hasSavedDrafts(result: Record<string, unknown>): boolean {
  const saved = result.saved;
  return typeof saved === "object" && saved !== null &&
    "draft_ids" in saved && Array.isArray(saved.draft_ids) && saved.draft_ids.length > 0;
}

function Slip({ d }: { d: Record<string, unknown> }) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        {typeof d.department === "string" && <span className="rounded-md bg-ink px-2 py-1 font-semibold text-accent">{d.department}</span>}
        <span className="text-muted">{String(d.status ?? "").replaceAll("_", " ").toLowerCase()}</span>
      </div>
      {typeof d.summary === "string" && <p className="mt-2 font-semibold">{d.summary}</p>}
      {!!d.followup_question && <p className="mt-2 rounded-lg bg-tint p-2 text-sm">Ask the sender: {String(d.followup_question)}</p>}
      {!!d.injection_flagged && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800">This message tried to give the agent instructions. Check it carefully.</p>}
    </div>
  );
}

export default function InboxPage() {
  const [samples, setSamples] = useState<SampleMessage[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [sender, setSender] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchSamples().then(setSamples).catch((err: unknown) => {
      setNotice(err instanceof Error ? `Could not load message samples: ${err.message}` : "Could not load message samples.");
    });
    try { setMessages(JSON.parse(sessionStorage.getItem("chat") ?? "[]")); } catch {}
    try { setConversationId(localStorage.getItem("conversation_id")); } catch {}
    setLoaded(true);
    return () => {
      const r = recorder.current;
      if (r && r.state !== "inactive") { r.onstop = null; r.stop(); r.stream.getTracks().forEach((t) => t.stop()); }
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    // attachment links die on reload, so only the file name is kept
    const saved = messages.map((m) => (m.attachment ? { ...m, attachment: { ...m.attachment, url: "" } } : m));
    try { sessionStorage.setItem("chat", JSON.stringify(saved)); } catch {}
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, sending, loaded]);

  function attach(f?: File | null) {
    if (!f) return;
    if (!/^(image|audio)\//.test(f.type)) return setNotice("Only images and audio files can be attached.");
    setNotice("");
    setFile(f);
  }

  async function toggleRecording() {
    if (recording) { recorder.current?.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const type = rec.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        attach(new File(chunks, `voice-note.${ext}`, { type }));
      };
      recorder.current = rec;
      rec.start();
      setNotice("");
      setRecording(true);
    } catch {
      setNotice("Microphone is unavailable. Allow access in your browser, or attach an audio file.");
    }
  }

  async function send() {
    const body = text.trim();
    if (sending || recording || (!body && !file)) return;
    const mine: Message = {
      id: ++seq, from: "you", text: body, time: now(), sender: sender.trim(),
      attachment: file ? { name: file.name, kind: file.type.startsWith("image") ? "image" : "audio", url: URL.createObjectURL(file) } : undefined,
    };
    const fd = new FormData();
    fd.append("channel", "whatsapp");
    if (sender.trim()) fd.append("sender_label", sender.trim());
    if (conversationId) fd.append("conversation_id", conversationId);
    if (body) fd.append("text", body);
    if (file) fd.append("file", file);
    const sentFile = file;
    setMessages((m) => [...m, mine]);
    setText(""); setFile(null); setNotice(""); setSending(true);
    try {
      const result = await submitToInbox(fd);
      if (typeof result.conversation_id === "string" && result.conversation_id) {
        setConversationId(result.conversation_id);
        try { localStorage.setItem("conversation_id", result.conversation_id); } catch {}
      }
      setMessages((m) => [...m, { id: ++seq, from: "agent", time: now(), result,
        text: replyText(result) }]);
    } catch (err) {
      setMessages((m) => [...m, { id: ++seq, from: "error", time: now(), text: `Not sent: ${err instanceof Error ? err.message : "unknown error"}. Your message is back in the box.` }]);
      setText((t) => t || body);
      setFile((f) => f ?? sentFile);
    } finally {
      setSending(false);
    }
  }

  async function clearChat() {
    const previousConversationId = conversationId;
    setMessages([]);
    setConversationId(null);
    setNotice("");
    try { localStorage.removeItem("conversation_id"); } catch {}
    try {
      await resetChat(previousConversationId);
      setNotice("Chat cleared.");
    } catch (err) {
      setNotice(`Chat cleared locally; the server reset failed${err instanceof Error ? `: ${err.message}` : "."}`);
    }
  }

  return (
    <Shell>
      <div className="relative flex h-full flex-col"
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); setDragging(false); attach(e.dataTransfer.files[0]); }}>
        {dragging && <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-ink bg-tint/90 font-semibold">Drop an image or audio file</div>}

        <header className="flex items-center justify-between border-b border-line bg-pearl px-5 py-3">
          <h1 className="text-lg font-bold">Chat</h1>
          {(messages.length > 0 || conversationId) && <button className="cursor-pointer text-sm underline" onClick={clearChat}>Clear chat</button>}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6" aria-live="polite">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 && (
              <div className="py-6">
                <h2 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl">What did the customer send?</h2>
                <p className="mt-3 max-w-lg text-muted">Paste a message in English or Roman Urdu, attach a deposit slip, or record a voice note. The agent drafts a record for your team to approve.</p>
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {samples.map((s) => (
                    <button key={s.label} onClick={() => { setText(s.text); setFile(null); }}
                      className="cursor-pointer rounded-3xl border border-line bg-white/80 px-5 py-4 text-left shadow-sm transition hover:border-accent hover:shadow-lg hover:shadow-ink/10">
                      <span className="block text-sm font-semibold">{s.label}</span>
                      <span className="line-clamp-1 text-xs text-muted">{s.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => m.from === "you" ? (
              <div key={m.id} className="arrive ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-ink text-white shadow-lg shadow-ink/15 px-4 py-3">
                {m.attachment && (m.attachment.url
                  ? m.attachment.kind === "image"
                    ? <img src={m.attachment.url} alt={m.attachment.name} className="mb-2 max-h-56 rounded-lg" />
                    : <audio controls src={m.attachment.url} className="mb-2 max-w-full" />
                  : <p className="mb-1 text-sm font-semibold">Attached: {m.attachment.name}</p>)}
                {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                <p className="mt-1 text-right text-xs opacity-70">{m.sender ? `${m.sender}, ` : ""}{m.time}</p>
              </div>
            ) : (
              <div key={m.id} className="arrive max-w-[85%] space-y-2">
                <div className={`w-fit rounded-2xl rounded-bl-sm border px-4 py-3 ${m.from === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-line bg-pearl"}`}>
                  <p>{m.text}</p>
                  <p className="mt-1 text-xs text-muted">{m.time}</p>
                </div>
                {m.result && (
                  <>
                    {draftsIn(m.result).map((d, i) => <Slip key={i} d={d} />)}
                    <div className="flex flex-wrap items-start gap-4 text-sm">
                      {hasSavedDrafts(m.result) && <Link href="/queue" className="font-semibold underline decoration-accent decoration-4 underline-offset-4">Review in queue</Link>}
                      <details className="min-w-0 flex-1">
                        <summary className="cursor-pointer text-muted">Raw response</summary>
                        <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-ink p-3 text-xs text-base">{JSON.stringify(m.result, null, 2)}</pre>
                      </details>
                    </div>
                  </>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex w-fit items-center gap-1.5 rounded-2xl border border-line bg-pearl px-4 py-4" role="status" aria-label="Agent is checking the records">
                {[0, 150, 300].map((d) => <span key={d} className="size-2 animate-bounce rounded-full bg-ink" style={{ animationDelay: `${d}ms` }} />)}
              </div>
            )}
            <div ref={end} />
          </div>
        </div>

        <form className="p-3 sm:px-4 sm:pb-4" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <div className="mx-auto max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <input value={sender} onChange={(e) => setSender(e.target.value)} placeholder="Sender name or phone" aria-label="Sender name or phone"
                className="ml-auto w-full rounded-full border border-line bg-white px-3 py-1 text-xs sm:w-52" />
            </div>

            <div className="rounded-[1.75rem] border border-line bg-white p-2.5 shadow-xl shadow-ink/10 transition focus-within:border-accent focus-within:ring-4 focus-within:ring-tint">
              {file && (
                <p className="mb-1 flex w-fit items-center gap-2 rounded-lg bg-tint px-3 py-1 text-sm">
                  {file.name}
                  <button type="button" className="cursor-pointer font-bold" aria-label="Remove attachment" onClick={() => setFile(null)}>×</button>
                </p>
              )}
              <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="Message"
                placeholder="Type or paste the message"
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
                className="block w-full resize-none bg-transparent px-2 py-1 focus-visible:outline-0 focus-visible:shadow-none" />
              <div className="flex items-center gap-2">
                <input ref={picker} type="file" accept="audio/*,image/*" hidden onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} />
                <button type="button" className="btn btn-quiet" onClick={() => picker.current?.click()}><Paperclip size={16} aria-hidden />Attach</button>
                <button type="button" onClick={toggleRecording} aria-pressed={recording}
                  className={`btn ${recording ? "animate-pulse bg-red-600 text-white" : "btn-quiet"}`}>
                  {recording ? <><Square size={14} aria-hidden />Stop recording</> : <><Mic size={16} aria-hidden />Record</>}
                </button>
                <button className="btn btn-main ml-auto" disabled={sending || recording || (!text.trim() && !file)}>Send<ArrowUp size={16} aria-hidden /></button>
              </div>
            </div>
            <p className="min-h-4 text-xs" role="status">{notice || <span className="text-muted">Enter to send, Shift and Enter for a new line.</span>}</p>
          </div>
        </form>
      </div>
    </Shell>
  );
}
