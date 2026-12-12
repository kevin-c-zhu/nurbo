import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "../../../lib/theme";
import Settings from "./settings";

// Reads the theme cookie so the Appearance control shows the saved choice
// from the first paint. Reading it doesn't cost prerendering here: the
// signed-in layout checks the session, so this page renders per request
// anyway.
export default async function SettingsPage() {
  const cookieStore = await cookies();
  return <Settings initialTheme={parseTheme(cookieStore.get(THEME_COOKIE)?.value)} />;
}
