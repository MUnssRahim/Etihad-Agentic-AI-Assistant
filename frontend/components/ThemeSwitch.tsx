"use client";

import { useEffect, useState } from "react";

const THEMES = [["navy", "Royal"], ["coffee", "Coffee"]];

export default function ThemeSwitch() {
  const [theme, setTheme] = useState("navy");

  useEffect(() => {
    try {
      apply(localStorage.getItem("theme") === "coffee" ? "coffee" : "navy");
    } catch {
      apply("navy");
    }
  }, []);

  function apply(next: string) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Theme changes still apply for this page when storage is unavailable.
    }
  }

  return (
    <div className="flex gap-1 text-xs font-semibold" role="group" aria-label="Colour theme">
      {THEMES.map(([value, name]) => (
        <button key={value} onClick={() => apply(value)} aria-pressed={theme === value}
          className={`cursor-pointer rounded-full border px-3 py-1 ${theme === value ? "border-accent bg-accent text-ink" : "border-current"}`}>
          {name}
        </button>
      ))}
    </div>
  );
}
