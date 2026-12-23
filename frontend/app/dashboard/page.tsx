"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Inbox, MessagesSquare } from "lucide-react";
import Shell from "@/components/Shell";
import {
  ApiError,
  clearAuth,
  DashboardStats,
  DraftRecord,
  fetchDrafts,
  fetchStats,
  getStoredUser,
  getToken,
} from "@/lib/api";

const DEPARTMENTS = [
  ["SALES", "Sales"],
  ["FINANCE", "Finance"],
  ["RECOVERY", "Recovery"],
  ["CUSTOMER_SERVICE", "Customer service"],
  ["MARKETING_LEADS", "Marketing & leads"],
  ["FILE_TRANSFER_POSSESSION", "File transfer"],
];

const queueHref = (status?: string, department?: string, draft?: DraftRecord["id"]) => {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (department) params.set("department", department);
  if (draft !== undefined) params.set("draft", String(draft));
  const query = params.toString();
  return `/queue${query ? `?${query}` : ""}`;
};

export default function DashboardPage() {
  const router = useRouter();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recent, setRecent] = useState<DraftRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const user = getStoredUser();
    if (!getToken() || !user) {
      clearAuth();
      router.replace("/login?message=Please%20sign%20in%20to%20view%20the%20dashboard.");
      return;
    }
    if (user.department !== "ALL") {
      router.replace("/queue");
      return;
    }

    Promise.all([fetchStats(), fetchDrafts()])
      .then(([dashboardStats, drafts]) => {
        setStats(dashboardStats);
        setRecent(drafts.slice(0, 8));
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) {
          clearAuth();
          router.replace("/login?message=Your%20session%20expired.%20Please%20sign%20in%20again.");
          return;
        }
        setError(err instanceof Error ? err.message : "Could not load dashboard data.");
      })
      .finally(() => setLoading(false));
  }, [router]);

  const cards = [
    { title: "Messages received", value: stats?.messages_total ?? 0, Icon: MessagesSquare, href: queueHref() },
    { title: "Awaiting review", value: stats?.by_status.PENDING_REVIEW ?? 0, Icon: Clock3, href: queueHref("PENDING_REVIEW") },
    { title: "Need clarification", value: stats?.by_status.NEEDS_CLARIFICATION ?? 0, Icon: Inbox, href: queueHref("NEEDS_CLARIFICATION") },
    { title: "Approved records", value: stats?.approved_records_total ?? 0, Icon: CheckCircle2, href: queueHref("APPROVED") },
  ];

  return (
    <Shell>
      <div className="h-full overflow-y-auto">
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-pearl px-5 py-4">
          <div className="mr-auto">
            <h1 className="text-xl font-bold">Admin dashboard</h1>
            <p className="text-sm text-muted">Track incoming messages and review drafts before they become records.</p>
          </div>
          <Link href="/inbox" className="btn btn-main">Open inbox <ArrowRight size={16} aria-hidden /></Link>
        </header>

        <div className="mx-auto max-w-7xl space-y-7 p-5 sm:p-8">
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {loading && <p role="status" className="text-sm text-muted">Loading dashboard…</p>}

          <section aria-label="Inbox overview" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map(({ title, value, Icon, href }) => (
              <Link key={title} href={href} className="lift rounded-2xl border border-line bg-pearl p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-muted">{title}</span>
                  <Icon size={19} className="text-royal" aria-hidden />
                </div>
                <span className="mt-4 block text-3xl font-bold">{loading ? "—" : value}</span>
                <span className="mt-2 block text-xs font-semibold text-royal">Open matching records <ArrowRight size={13} className="inline" aria-hidden /></span>
              </Link>
            ))}
          </section>

          <section className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
            <div className="rounded-2xl border border-line bg-pearl p-5">
              <h2 className="text-lg font-bold">Department workload</h2>
              <p className="mb-4 mt-1 text-sm text-muted">Select a team to open its editable review queue.</p>
              <div className="divide-y divide-line">
                {DEPARTMENTS.map(([department, name]) => (
                  <Link key={department} href={queueHref(undefined, department)} className="flex items-center gap-3 py-3 hover:text-royal">
                    <span className="min-w-0 flex-1 text-sm font-semibold">{name}</span>
                    <span className="text-sm text-muted">{loading ? "—" : stats?.by_department[department] ?? 0} drafts</span>
                    <ArrowRight size={16} aria-hidden />
                  </Link>
                ))}
              </div>
              {!!stats?.injection_flagged_total && (
                <Link href={queueHref()} className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">
                  <AlertTriangle size={17} aria-hidden />
                  {stats.injection_flagged_total} message(s) flagged for suspicious instructions — inspect the queue
                </Link>
              )}
            </div>

            <div className="rounded-2xl border border-line bg-pearl p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">Recent drafts</h2>
                  <p className="mt-1 text-sm text-muted">Open a draft to review, correct, approve or reject it.</p>
                </div>
                <Link href="/queue" className="text-sm font-semibold underline decoration-accent decoration-2 underline-offset-4">Full queue</Link>
              </div>
              {!loading && recent.length === 0 && <p className="py-6 text-sm text-muted">No drafts yet. Send a sample or message from the inbox to get started.</p>}
              <ul className="divide-y divide-line">
                {recent.map((draft) => (
                  <li key={draft.id}>
                    <Link href={queueHref(draft.status, draft.department, draft.id)} className="block py-3 hover:text-royal">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold">{draft.department.replaceAll("_", " ")}</span>
                        <span className="rounded-full bg-base px-2.5 py-1 text-[11px] font-semibold">{draft.status.replaceAll("_", " ")}</span>
                      </span>
                      <span className="mt-1 block line-clamp-2 text-sm">{draft.summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>
    </Shell>
  );
}
