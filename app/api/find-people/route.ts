// This file is a Route Handler. The people finder chat sends the conversation to
// /api/find-people. Gemini turns it into web searches, Tavily runs them, and
// Gemini picks out the real people named in the results. Every person is then
// checked against the results before the student sees them.

import { randomUUID } from "node:crypto";
import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import {
  isBlockedSourceUrl,
  isEmailAddress,
  isRecord,
  type ChatTurn,
  type FindPeopleResult,
  type Person,
  type PersonSource,
} from "../../../lib/people";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";
import { TavilyError, readPages, searchWeb, type WebResult } from "../../../lib/tavily";

const MAX_TURNS = 12;
const MAX_TURN_LENGTH = 4000;
const MAX_QUERIES = 3;
const MAX_LINKS = 2;
const RESULTS_PER_QUERY = 10;
const MAX_RESULTS = 30;
const MAX_PEOPLE = 5;
const MAX_SOURCES_PER_PERSON = 3;

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    needsClarification: { type: "boolean" },
    question: { type: "string" },
    queries: { type: "array", items: { type: "string" }, maxItems: MAX_QUERIES },
  },
  required: ["needsClarification", "question", "queries"],
};

const PEOPLE_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    people: {
      type: "array",
      maxItems: MAX_PEOPLE,
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          title: { type: "string" },
          organization: { type: "string" },
          kind: { type: "string", enum: ["professional", "professor"] },
          location: { type: "string" },
          education: { type: "string" },
          summary: { type: "string" },
          profileUrl: { type: ["string", "null"] },
          email: { type: ["string", "null"] },
          sourceIds: { type: "array", items: { type: "integer" } },
        },
        required: [
          "name",
          "title",
          "organization",
          "kind",
          "location",
          "education",
          "summary",
          "profileUrl",
          "email",
          "sourceIds",
        ],
      },
    },
  },
  required: ["reply", "people"],
};

function studentProfile(aboutYou: string): string {
  return `Student profile:\n${aboutYou || "(The student hasn't filled in their profile yet.)"}`;
}

function planInstructions(aboutYou: string, hasLinks: boolean): string {
  return `You plan web searches for Jetwork.ai, an app that helps a college student find real people to contact for networking conversations.

Read the conversation and write up to ${MAX_QUERIES} web search queries likely to surface pages that name specific people matching what the student wants: company team pages, bios, press releases, news articles, conference speaker pages, alumni spotlights, and university faculty pages.

Rules:
- Aim for pages that name individuals: "<company> <role> speaker", "<company> <role> podcast interview", "<company> team" pages, bios, and alumni spotlights. Avoid queries that mostly return job postings, career guides, or company overviews.
- Make each query different (vary the role, team name, or phrasing). Write plain-language queries without operators like site:.
- Use the student's profile to resolve phrases like "my school" or "alumni".
- Don't target LinkedIn.
- If the student asks for more people, write new queries that could surface different people than before.
${hasLinks ? "- The student shared a link, which will be read automatically, so you don't need to search for it.\n" : ""}- If the request is too vague to search (no company, industry, field, role, or school)${hasLinks ? " and the shared link isn't enough on its own" : ""}, set needsClarification to true and ask one short question in "question". Otherwise set needsClarification to false and leave "question" empty.

${studentProfile(aboutYou)}`;
}

function peopleInstructions(aboutYou: string, excludeNames: string[]): string {
  return `You find people for Jetwork.ai, an app that helps a college student find real people to contact for networking conversations. The student's latest message ends with numbered web results. Pick out the specific people in those results who best match what the student asked for.

Rules:
- Only include people whose full first and last name appear in the results. Never add anyone from memory.
- Take every detail (title, organization, education, location, email, profileUrl) from the results, and leave details empty or null when the results don't state them.
- sourceIds lists the numbers of the results that mention the person.
- profileUrl is the URL of a result, or of a link inside a result, that is that person's own page (such as a faculty profile or team bio). Otherwise null.
- Only describe a connection, such as an alma mater, if a result states it. If someone matches only part of the request, say which part in their summary.
- kind is "professor" for university faculty and "professional" for everyone else.
- Return ${MAX_PEOPLE} people, best matches first. If fewer people match every part of the request, fill the remaining spots with the closest partial matches and say in each one's summary which parts of the request they match. Only return fewer when the results name fewer relevant people.
${excludeNames.length > 0 ? `- Don't include people already suggested: ${excludeNames.join("; ")}.\n` : ""}- In "reply", write one or two sentences for the student summarizing what you found, including whether some matches are only partial. If nobody fits, say so and suggest a different search.

${studentProfile(aboutYou)}`;
}

function readTurns(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const turns: ChatTurn[] = [];
  for (const item of value.slice(-MAX_TURNS)) {
    if (
      !isRecord(item) ||
      (item.role !== "user" && item.role !== "assistant") ||
      typeof item.text !== "string"
    ) {
      return null;
    }

    const text = item.text.trim().slice(0, MAX_TURN_LENGTH);
    if (!text) continue;

    // Gemini expects the conversation to start with the user and alternate
    // roles, so merge back-to-back turns from the same side.
    const previous = turns.at(-1);
    if (previous?.role === item.role) {
      previous.text += `\n\n${text}`;
    } else if (turns.length > 0 || item.role === "user") {
      turns.push({ role: item.role, text });
    }
  }

  return turns.at(-1)?.role === "user" ? turns : null;
}

function toContents(turns: ChatTurn[]) {
  return turns.map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.text }],
  }));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : "";
}

function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function sameUrl(a: string, b: string): boolean {
  const key = (url: string) => {
    const { host, pathname } = new URL(url);
    return `${host.replace(/^www\./, "")}${pathname.replace(/\/$/, "")}`;
  };
  return key(a) === key(b);
}

function hostname(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

function normalizeName(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const NAME_TITLES = new Set(["dr", "prof", "professor", "mr", "mrs", "ms", "phd", "jr", "sr", "ii", "iii"]);

function nameParts(name: string): string[] {
  return normalizeName(name)
    .split(/[^a-z0-9'-]+/)
    .filter((part) => part.length >= 2 && !NAME_TITLES.has(part));
}

// A result mentions someone if it contains both their first and last name.
function mentionsPerson(result: WebResult, name: string): boolean {
  const parts = nameParts(name);
  if (parts.length === 0) return false;

  const text = normalizeName(`${result.title}\n${result.content}`);
  return text.includes(parts[0]) && text.includes(parts[parts.length - 1]);
}

function toSource(result: WebResult): PersonSource {
  return { title: hostname(result.url), url: result.url };
}

// Combines search batches, dropping repeats and anything from blocked domains.
function mergeResults(batches: WebResult[][]): WebResult[] {
  const seen = new Set<string>();
  const results: WebResult[] = [];

  for (const result of batches.flat()) {
    const url = cleanUrl(result.url);
    if (!url || seen.has(url) || isBlockedSourceUrl(url)) continue;

    seen.add(url);
    results.push({ ...result, url });
  }

  return results.slice(0, MAX_RESULTS);
}

// Keeps only people who actually appear in the web results, and only the links
// and emails that appear there too, so nothing the model invents reaches the UI.
function verifyPeople(value: unknown, results: WebResult[], excludeNames: string[]): Person[] {
  if (!Array.isArray(value)) return [];

  const resultUrls = new Set(results.map((result) => result.url));
  const linkedUrls = new Set(
    results.flatMap((result) =>
      [...result.content.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((match) => cleanUrl(match[1])),
    ),
  );
  const allText = results.map((result) => result.content.toLowerCase()).join("\n");
  const skipped = new Set(excludeNames.map((name) => nameParts(name).join(" ")));

  const people: Person[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;

    // Skip anyone without a full first and last name (like "Patrick" or
    // "Michael W."), since they can't be looked up or emailed by name.
    const name = cleanText(item.name, 120);
    const parts = nameParts(name);
    const key = parts.join(" ");
    if (parts.length < 2 || skipped.has(key)) continue;

    // Use the cited results that really mention this person. If the model cited
    // the wrong ones, fall back to any result that does. If none do, drop them.
    const cited = (Array.isArray(item.sourceIds) ? item.sourceIds : [])
      .map((id) => (typeof id === "number" && Number.isInteger(id) ? results[id - 1] : undefined))
      .filter((result): result is WebResult => Boolean(result) && mentionsPerson(result!, name));
    const sources = cited.length > 0 ? cited : results.filter((result) => mentionsPerson(result, name));
    if (sources.length === 0) continue;

    // Accept the model's profile link only if it really appears in the results.
    // Otherwise, use a result titled with the person's name (their own page).
    const suggestedUrl = cleanUrl(item.profileUrl);
    const profileUrl =
      suggestedUrl &&
      !isBlockedSourceUrl(suggestedUrl) &&
      (resultUrls.has(suggestedUrl) || linkedUrls.has(suggestedUrl))
        ? suggestedUrl
        : (sources.find((result) => mentionsPerson({ ...result, content: "" }, name))?.url ?? null);
    const email = cleanText(item.email, 320);

    // Show one source link per website.
    const sourceHosts = new Set<string>();
    const uniqueSources = sources.filter((result) => {
      const host = hostname(result.url);
      if (sourceHosts.has(host)) return false;
      sourceHosts.add(host);
      return true;
    });

    skipped.add(key);
    people.push({
      id: randomUUID(),
      name,
      title: cleanText(item.title, 200),
      organization: cleanText(item.organization, 200),
      kind: item.kind === "professor" ? "professor" : "professional",
      location: cleanText(item.location, 120),
      education: cleanText(item.education, 300),
      summary: cleanText(item.summary, 400),
      profileUrl,
      email: isEmailAddress(email) && allText.includes(email.toLowerCase()) ? email : null,
      sources: uniqueSources.slice(0, MAX_SOURCES_PER_PERSON).map(toSource),
    });

    if (people.length === MAX_PEOPLE) break;
  }

  return people;
}

function findLinks(text: string): { links: string[]; skippedLinkedIn: boolean } {
  const found = (text.match(/https?:\/\/[^\s<>()"']+/g) ?? [])
    .map((link) => cleanUrl(link.replace(/[.,;:!?]+$/, "")))
    .filter((link): link is string => Boolean(link));

  return {
    links: [...new Set(found.filter((link) => !isBlockedSourceUrl(link)))].slice(0, MAX_LINKS),
    skippedLinkedIn: found.some(isBlockedSourceUrl),
  };
}

function readExcludeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((name): name is string => typeof name === "string")
    .map((name) => cleanText(name, 120))
    .filter(Boolean)
    .slice(-100);
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user) return signInRequired();
  return withUsageLimit(user.id, "people-search", () => findPeople(request));
}

async function findPeople(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const turns = isRecord(body) ? readTurns(body.messages) : null;
  if (!isRecord(body) || !turns) {
    return Response.json({ error: "Describe who you'd like to find." }, { status: 400 });
  }

  const aboutYou = typeof body.aboutYou === "string" ? body.aboutYou.trim().slice(0, 4000) : "";
  const excludeNames = readExcludeNames(body.excludeNames);
  const { links, skippedLinkedIn } = findLinks(turns[turns.length - 1].text);
  const notes = skippedLinkedIn ? ["I skipped the LinkedIn link, since Jetwork doesn't read LinkedIn."] : [];

  try {
    // 1. Turn the conversation into web searches, or ask a clarifying question.
    const plan = parseJson(
      getCandidateText(
        await generateContent({
          systemInstruction: { parts: [{ text: planInstructions(aboutYou, links.length > 0) }] },
          contents: toContents(turns),
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: PLAN_SCHEMA },
        }),
      ),
    );
    const queries = (isRecord(plan) && Array.isArray(plan.queries) ? plan.queries : [])
      .map((query) => cleanText(query, 200))
      .filter(Boolean)
      .slice(0, MAX_QUERIES);
    const question =
      isRecord(plan) && plan.needsClarification === true ? cleanText(plan.question, 300) : "";

    if (links.length === 0 && (question || queries.length === 0)) {
      const result: FindPeopleResult = {
        reply: [...notes, question || "Who would you like to find? Mention a company, field, role, or school."].join(" "),
        people: [],
        sources: [],
        queries: [],
      };
      return Response.json(result);
    }

    // 2. Run the searches (and read any shared links) in parallel. One failed
    // search shouldn't sink the others, but if they all fail, report why.
    const settled = await Promise.allSettled([
      ...(links.length > 0 ? [readPages(links)] : []),
      ...queries.map((query) => searchWeb(query, RESULTS_PER_QUERY)),
    ]);
    const fulfilled = settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
    if (fulfilled.length === 0) {
      throw (settled[0] as PromiseRejectedResult).reason;
    }

    const results = mergeResults(fulfilled);
    if (links.length > 0 && !links.some((link) => results.some((result) => sameUrl(result.url, link)))) {
      notes.push("I couldn't read the link you shared.");
    }

    if (results.length === 0) {
      const result: FindPeopleResult = {
        reply: [...notes, "I couldn't find any pages about that. Try different wording or a broader search."].join(" "),
        people: [],
        sources: [],
        queries,
      };
      return Response.json(result);
    }

    // 3. Ask Gemini to pick out the people named in the results.
    const numberedResults = results
      .map((result, index) => `[${index + 1}] ${result.title || "(untitled)"}\nURL: ${result.url}\n${result.content}`)
      .join("\n\n");
    const contents = toContents(turns);
    contents[contents.length - 1].parts[0].text += `\n\nWeb results:\n\n${numberedResults}`;

    const found = parseJson(
      getCandidateText(
        await generateContent({
          systemInstruction: { parts: [{ text: peopleInstructions(aboutYou, excludeNames) }] },
          contents,
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: PEOPLE_SCHEMA },
        }),
      ),
    );

    // 4. Check every person against the results before showing them.
    const people = verifyPeople(isRecord(found) ? found.people : null, results, excludeNames);
    const reply =
      (isRecord(found) && cleanText(found.reply, 600)) ||
      (people.length > 0
        ? `Here are ${people.length} people who match.`
        : "I couldn't find anyone who matches. Try a broader search.");

    const result: FindPeopleResult = {
      reply: [...notes, reply].join(" "),
      people,
      sources: results.slice(0, 10).map(toSource),
      queries,
    };
    return Response.json(result);
  } catch (error: unknown) {
    if (error instanceof GeminiError || error instanceof TavilyError) {
      return Response.json(
        { error: error.message },
        { status: error.status === 429 ? 429 : 502 },
      );
    }
    return Response.json({ error: "Could not search for people. Please try again." }, { status: 500 });
  }
}
