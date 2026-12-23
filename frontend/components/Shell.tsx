"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Inbox, LayoutDashboard, LogOut, MessageCircle } from "lucide-react";
import ThemeSwitch from "@/components/ThemeSwitch";
import * as api from "@/lib/api";

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<api.User | null>(null);
  useEffect(() => setUser(api.getStoredUser()), [path]);
  const nav = [
    ...(user?.department === "ALL" ? [{ href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard }] : []),
    { href: "/inbox", label: "Chat", Icon: MessageCircle },
    { href: "/queue", label: "Review queue", Icon: Inbox },
  ];

  return (
    <div className="flex h-dvh flex-col">
      <header className="royal flex shrink-0 flex-wrap items-center gap-3 px-4 py-3 text-white md:px-6">
        <div className="mr-auto flex items-center gap-2.5 md:flex-1">
          <span className="grid size-9 place-items-center rounded-xl bg-accent font-display text-sm font-bold text-ink">ET</span>
          <p className="font-display font-bold leading-tight">One Inbox<span className="block text-xs font-medium text-white/70">Etihad Town</span></p>
        </div>

        <nav className={`order-last grid w-full rounded-full bg-white/10 p-1 md:order-none md:w-auto ${nav.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}
              className={`flex items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-semibold transition-colors duration-300 ${path === n.href ? "bg-accent text-ink" : "text-white hover:bg-white/10"}`}>
              <n.Icon size={16} aria-hidden />{n.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center justify-end gap-3 md:flex-1">
          <ThemeSwitch />
          {user ? (
            <button className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold" title={`${user.full_name}, ${user.department}`}
              onClick={() => { api.clearAuth(); router.push("/login"); }}>
              <LogOut size={16} aria-hidden />Sign out
            </button>
          ) : (
            <Link href="/login" className="text-sm font-semibold underline">Sign in</Link>
          )}
        </div>
      </header>
      <main key={path} className="page min-h-0 flex-1">{children}</main>
    </div>
  );
}
