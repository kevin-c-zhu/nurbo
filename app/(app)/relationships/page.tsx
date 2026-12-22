import { cookies } from "next/headers";
import { PAGE_SIZE_COOKIE, parsePageSize } from "./page-size";
import Relationships from "./relationships";

// Reads the page size cookie so the table shows the saved number of people from
// the first paint, instead of the default and then the saved number. Reading it
// doesn't cost prerendering here: the signed-in layout checks the session, so
// this page renders per request anyway.
export default async function RelationshipsPage() {
  const cookieStore = await cookies();
  return (
    <Relationships initialPageSize={parsePageSize(cookieStore.get(PAGE_SIZE_COOKIE)?.value)} />
  );
}
