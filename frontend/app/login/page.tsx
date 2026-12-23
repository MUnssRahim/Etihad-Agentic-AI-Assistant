"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { loginRequest, saveAuth } from "@/lib/api";

const ROLE_SHORTCUTS = [
  { label: "Admin (all departments)", email: "admin@etihad.demo" },
  { label: "Sales", email: "sales@etihad.demo" },
  { label: "Finance", email: "finance@etihad.demo" },
  { label: "Recovery", email: "recovery@etihad.demo" },
  { label: "Customer Service", email: "cs@etihad.demo" },
  { label: "Marketing & Leads", email: "marketing@etihad.demo" },
  { label: "File Transfer", email: "transfer@etihad.demo" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const message = new URLSearchParams(window.location.search).get("message");
    if (message) setError(message);
  }, []);

  async function doLogin(targetEmail: string, targetPassword: string) {
    setError("");
    setLoading(true);
    try {
      const data = await loginRequest(targetEmail, targetPassword);
      saveAuth(data.access_token, data.user);
      router.push(data.user.department === "ALL" ? "/dashboard" : "/queue");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="royal grid min-h-dvh place-items-center p-4 sm:p-8">
      <div className="page w-full max-w-md text-center">
        <span className="arrive mx-auto grid size-14 place-items-center rounded-2xl bg-accent font-display text-lg font-bold text-ink">ET</span>
        <h1 className="mt-5 text-4xl font-bold tracking-tight text-white sm:text-5xl">Etihad Town<br />One Inbox</h1>
        <p className="mx-auto mt-3 max-w-xs text-sm text-white/75">Every customer message in one place, checked by your team before it is saved.</p>

        <div className="arrive mt-7 rounded-[2rem] bg-pearl p-6 text-left shadow-2xl sm:p-8" style={{ animationDelay: "150ms" }}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); doLogin(email, password); }}>
            <input type="email" aria-label="Email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
            <input type="password" aria-label="Password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field" />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button disabled={loading} className="btn btn-main w-full">{loading ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="mt-5 mb-2 text-center text-xs text-muted">Role shortcuts (enter the account password above)</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {ROLE_SHORTCUTS.map((a) => (
              <button key={a.email} disabled={loading} onClick={() => doLogin(a.email, password)}
                className="lift cursor-pointer rounded-full bg-base px-3 py-1.5 text-xs font-semibold hover:bg-tint">{a.label}</button>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
