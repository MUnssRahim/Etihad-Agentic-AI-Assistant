import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Etihad Town One Inbox",
  description: "Send messages, review AI drafts and approve records.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="antialiased" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
