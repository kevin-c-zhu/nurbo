// The student's choice of light or dark colors, picked in Settings. System,
// the default, follows the device's setting through CSS alone (see
// app/globals.css). Light and Dark are saved in a cookie on this device and
// shown as data-theme on <html>.
//
// The inline script in app/layout.tsx reads the cookie before the page is
// painted. The root layout doesn't read it on the server, since that would
// stop every page from being prerendered. Only the Settings page does, to
// show the saved choice, and it renders per request anyway.

export type Theme = "system" | "light" | "dark";

export const THEME_COOKIE = "theme";
const COOKIE_PATTERN = /(?:^|;\s*)theme=(light|dark)(?:;|$)/;
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

// Runs in <head> while the page loads, so a saved theme shows from the first
// paint instead of flashing the other theme first.
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(${COOKIE_PATTERN});if(m)document.documentElement.setAttribute("data-theme",m[1])}catch(e){}})()`;

const listeners = new Set<() => void>();

// For the server, given the cookie's value.
export function parseTheme(value: string | undefined): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export function savedTheme(): Theme {
  return (document.cookie.match(COOKIE_PATTERN)?.[1] as Theme | undefined) ?? "system";
}

export function applyTheme(theme: Theme) {
  if (theme === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

export function saveTheme(theme: Theme) {
  document.cookie =
    theme === "system"
      ? `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${THEME_COOKIE}=${theme}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
  applyTheme(theme);
  for (const listener of listeners) listener();
}

// For useSyncExternalStore, so the Settings control shows a change right away.
export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
