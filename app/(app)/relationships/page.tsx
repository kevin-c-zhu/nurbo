import { cookies, headers } from "next/headers";
import { todayStamp } from "../../../lib/relationships";
import { PAGE_SIZE_COOKIE, parsePageSize } from "./page-size";
import Relationships from "./relationships";

// Today as YYYY-MM-DD where the student is. On Vercel, the request says their
// time zone, worked out from their IP address. Without one, as when running
// locally, it's today where the server is.
function todayIn(timeZone: string | null): string {
  if (!timeZone) return todayStamp();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((item) => item.type === type)?.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    // A time zone this server doesn't know.
    return todayStamp();
  }
}

// Reads what the table needs to look right from the first paint: the page size
// cookie, so it shows the saved number of people instead of the default and
// then the saved number, and the student's date, so the follow-up flags are
// the ones their browser will show. The server's own date is in UTC, which is
// already tomorrow during an American evening. Reading these doesn't cost
// prerendering here: the signed-in layout checks the session, so this page
// renders per request anyway.
export default async function RelationshipsPage() {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  return (
    <Relationships
      initialPageSize={parsePageSize(cookieStore.get(PAGE_SIZE_COOKIE)?.value)}
      serverToday={todayIn(headerList.get("x-vercel-ip-timezone"))}
    />
  );
}
