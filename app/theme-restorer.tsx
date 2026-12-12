"use client";

import { useLayoutEffect } from "react";
import { applyTheme, savedTheme } from "../lib/theme";

// In development, React's Strict Mode remounts the page once and clears the
// data-theme attribute that the inline script in app/layout.tsx put on
// <html>. This puts it back before the page is painted. In production the
// attribute is never cleared, so this changes nothing.
export default function ThemeRestorer() {
  useLayoutEffect(() => applyTheme(savedTheme()), []);
  return null;
}
