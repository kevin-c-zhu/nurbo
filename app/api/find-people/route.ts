// This file is a Route Handler. The people finder chat sends the conversation to
// /api/find-people. Gemini turns it into web searches, Tavily runs them, and
// Gemini picks out the real people named in the results. The first two searches
// run together, and the last runs only if they find too few people, which saves
// a search credit on easy requests. Every person is then checked against the
// results before the student sees them. Each requirement Gemini says a result
// confirms must be backed by a quote from that result, and a separate Gemini
// call checks that the quote really says so. Gender and heritage are rarely
// stated, so that call also judges whether a person's name makes them very
// likely. Only people who meet every requirement count as matches; the rest are
// sent as partial matches, which the student can choose to see.

import { randomUUID } from "node:crypto";
import { GeminiError, generateContent, getCandidateText } from "../../../lib/gemini";
import {
  isBlockedSourceUrl,
  isEmailAddress,
  isRecord,
  type ChatTurn,
  type Evidence,
  type FindPeopleResult,
  type Person,
  type PersonSource,
} from "../../../lib/people";
import { SearchLog } from "../../../lib/search-log";
import { getSignedInUser, signInRequired } from "../../../lib/session";
import { withUsageLimit } from "../../../lib/usage-limits";
import { TavilyError, readPages, searchWeb, type WebResult } from "../../../lib/tavily";

const MAX_TURNS = 12;
const MAX_TURN_LENGTH = 4000;
const MAX_QUERIES = 3;
// Queries run in the first round. The rest run only if those find fewer than
// MAX_PEOPLE people.
const FIRST_QUERIES = 2;
const MAX_LINKS = 2;
const RESULTS_PER_QUERY = 10;
const MAX_RESULTS = 30;
const MAX_PEOPLE = 5;
const MAX_PARTIAL_MATCHES = 5;
// How many people Gemini may return, full and partial matches together.
const MAX_CANDIDATES = 8;
const MAX_REQUIREMENTS = 5;
const MAX_SOURCES_PER_PERSON = 3;
// How much text on each side of a quote the fact-check step reads.
const CONTEXT_CHARS = 400;

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    needsClarification: { type: "boolean" },
    question: { type: "string" },
    // Before queries, so Gemini writes the queries from the requirements.
    requirements: {
      type: "array",
      maxItems: MAX_REQUIREMENTS,
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          kind: { type: "string", enum: ["gender", "heritage", "other"] },
        },
        required: ["label", "kind"],
      },
    },
    queries: { type: "array", items: { type: "string" }, maxItems: MAX_QUERIES },
  },
  required: ["needsClarification", "question", "requirements", "queries"],
};

const PEOPLE_SCHEMA = {
  type: "object",
  properties: {
    suggestion: { type: "string" },
    people: {
      type: "array",
      maxItems: MAX_CANDIDATES,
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
          matches: {
            type: "array",
            maxItems: MAX_REQUIREMENTS,
            items: {
              type: "object",
              properties: {
                requirement: { type: "integer" },
                sourceId: { type: "integer" },
                quote: { type: "string" },
              },
              required: ["requirement", "sourceId", "quote"],
            },
          },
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
          "matches",
        ],
      },
    },
  },
  required: ["suggestion", "people"],
};

const CHECK_SCHEMA = {
  type: "object",
  properties: {
    verdicts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          claim: { type: "integer" },
          // Before confirmed, so Gemini reasons before it decides.
          reason: { type: "string" },
          confirmed: { type: "boolean" },
        },
        required: ["claim", "reason", "confirmed"],
      },
    },
    guesses: {
      type: "array",
      items: {
        type: "object",
        properties: {
          guess: { type: "integer" },
          likely: { type: "boolean" },
        },
        required: ["guess", "likely"],
      },
    },
  },
  required: ["verdicts", "guesses"],
};

// What counts as confirming a requirement. Shared by the step that picks people
// and the step that fact-checks them, so both judge evidence the same way.
const EVIDENCE_RULES = `- A requirement about identity or background, such as ethnicity, nationality, religion, or gender, is confirmed only when the text describes the person that way, such as "Indian-American founder" or "born in Shanghai". For gender, a phrase where the text uses a pronoun for the person counts, such as "He joined Google in 2019". Taking part in a cultural group or event doesn't confirm it. A name is never evidence of identity or background.
- A past role, school, or place counts unless the requirement says it must be current. For a school requirement such as "studied at Vanderbilt" or "Vanderbilt alum", having studied there counts, as a current or former student.`;

function studentProfile(aboutYou: string): string {
  return `Student profile:\n${aboutYou || "(The student hasn't filled in their profile yet.)"}`;
}

function planInstructions(aboutYou: string, hasLinks: boolean): string {
  return `You plan web searches for Nurbo, an app that helps a college student find real people to contact for networking conversations.

Read the conversation. First list the requirements of the student's request, then write up to ${MAX_QUERIES} web search queries likely to surface pages that name specific people who meet them: company team pages, bios, press releases, news articles, conference speaker pages, alumni spotlights, and university faculty pages.

Requirements:
- List each separate thing the people must be as a short label of two to five words, such as "Indian heritage", "founder or entrepreneur", or "studied at Vanderbilt". Keep each label to one thing: "Asian heritage" and "software engineer", not "Asian software engineer".
- Take the requirements from the student's latest message. Carry over requirements from earlier messages only when the latest message continues that request, as in "find more", "what about in New York?", or "only ones at Google". A latest message that is a complete request on its own starts a new search.
- The student's profile is only for filling in words that refer to the student, such as "my school", "my major", or "alumni". Never add a company, industry, role, or interest from the profile that the student didn't ask for.
- Include only facts a web page could state about a person (who they are, their role, employer, field, schools, location), not wishes like "friendly" or "likely to reply".
- Set each requirement's kind to "gender" for a gender, "heritage" for an ethnicity, race, or nationality, and "other" for anything else, including religion.

Queries:
- Build every query from the requirements alone. Don't add a company, school, field, or role that isn't one of them.
- Leave gender and heritage requirements out of the queries, unless every requirement is one. They're checked afterward from each person's sources and name, so spend every query finding people who meet the other requirements.
- When another requirement is rarely stated in a bio, such as religion or being first-generation, write one query for places where it is stated, such as affinity groups and alumni associations.
- Aim for pages that name individuals and state their role and background together: personal websites, résumés and portfolios, alumni spotlights, and team bios, such as "<school> alumni <role> personal website", "<school> alumni spotlight <role>", "<company> <role> speaker", or "<company> <role> podcast interview". Avoid queries that mostly return job postings, career guides, rankings, department or program pages, company overviews, or group home pages that don't name members.
- Make each query different (vary the role, team name, or phrasing). Write plain-language queries without operators like site:.
- Don't target LinkedIn.
- Put the queries most likely to find people first: the first ${FIRST_QUERIES} always run, and the rest run only if those find too few people.
- Earlier replies list the queries already searched, after "Searched for:". When the student asks for more people, don't repeat or lightly reword those. Try a different angle, such as other companies, graduation years, or kinds of pages.
${hasLinks ? "- The student shared a link, which will be read automatically, so you don't need to search for it.\n" : ""}
If the request is too vague to search (no company, industry, field, role, or school)${hasLinks ? " and the shared link isn't enough on its own" : ""}, set needsClarification to true and ask one short question in "question". Otherwise set needsClarification to false and leave "question" empty.

${studentProfile(aboutYou)}`;
}

function peopleInstructions(aboutYou: string, excludeNames: string[], requirements: Requirement[]): string {
  // Gender and heritage are rarely stated, and the app judges them from names
  // afterward, so Gemini is told not to choose people by them.
  const numbered = requirements
    .map(({ label, guessable }, index) =>
      guessable
        ? `${index + 1}. ${label} (judged later from each person's name, so don't use it to decide whom to include)`
        : `${index + 1}. ${label}`,
    )
    .join("\n");

  return `You find people for Nurbo, an app that helps a college student find real people to contact for networking conversations. The student's latest message ends with numbered web results. Pick out the specific people in those results who best match what the student asked for.

${requirements.length > 0 ? `The student's request has these requirements:\n${numbered}` : "The student's request has no separate requirements to check."}

The student's profile at the end is background for reading the request. Its interests and experience are not requirements.

Rules:
- Only include people whose full first and last name appear in the results. Never add anyone from memory.
- Take every detail (title, organization, education, location, email, profileUrl) from the results, and leave details empty or null when the results don't state them.
- sourceIds lists the numbers of the results that mention the person.
- profileUrl is the URL of a result, or of a link inside a result, that is that person's own page (such as a faculty profile or team bio). Otherwise null.
${
    requirements.length > 0
      ? `- In "matches", list each requirement a result confirms for this person: the requirement's number, the number of that result, and a phrase from it that shows this person meets the requirement. Copy the phrase character for character from one place in the result: two to eight words, with no ellipses or words of your own. The phrase must be about this person, not their family, company, or someone else on the page. Leave out requirements the results don't confirm.\n`
      : `- Leave "matches" empty.\n`
  }${EVIDENCE_RULES}
- Never describe someone's identity or background from their name anywhere else either, such as in their summary.
- Only describe a connection, such as an alma mater, if a result states it.
- summary is one or two sentences on who the person is, saying only what the results state about them. Don't say they meet a requirement the results don't state, such as calling someone a software engineer when the results only say where they work.
- kind is "professor" for university faculty and "professional" for everyone else.
- Return up to ${MAX_CANDIDATES} people, those who meet the most requirements first. Include everyone the results name who meets at least one requirement; the app decides whom to show. Never leave someone out because the results don't state their gender or heritage; the rule against judging those from a name is only about what counts as a quote.
${excludeNames.length > 0 ? `- Don't include people already suggested: ${excludeNames.join("; ")}.\n` : ""}- In "suggestion", if few people meet every requirement, write one short sentence suggesting how the student could change the search. Otherwise leave it empty.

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

// Lowercase words only, so a quote still matches its result when case, accents,
// curly quotes, dashes or spacing differ.
function comparable(text: string): string {
  return normalizeName(text).replace(/[^a-z0-9]+/g, " ").trim();
}

// A requirement Gemini says a result confirms for a person, with the quote it
// gave as proof.
type Claim = { requirement: number; result: WebResult; quote: string };

type Candidate = {
  person: Omit<Person, "evidence" | "missing">;
  claims: Claim[];
};

// A requirement from the request. Only gender and heritage can be guessed from
// a person's name, since bios rarely state them.
type Requirement = { label: string; guessable: boolean };

// Identifies a person (by index in the candidates) and a requirement (by index)
// that their name makes very likely.
function guessKey(candidate: number, requirement: number): string {
  return `${candidate}:${requirement}`;
}

// Keeps the claims whose cited result names the person and contains the quoted
// words. Whether the quote really shows the requirement is for checkEvidence.
function quotedClaims(
  value: unknown,
  results: WebResult[],
  name: string,
  requirements: string[],
  log: SearchLog,
): Claim[] {
  if (!Array.isArray(value)) return [];

  const claims: Claim[] = [];
  for (const match of value) {
    if (!isRecord(match)) continue;

    const { requirement, sourceId, quote } = match;
    const label = typeof requirement === "number" ? requirements[requirement - 1] : undefined;
    const described = `${label ?? `requirement ${String(requirement)}`} from [${String(sourceId)}] "${String(quote)}"`;
    if (typeof requirement !== "number" || !Number.isInteger(requirement) || !label) {
      log.line(`    ✗ ${described}: no such requirement`);
      continue;
    }

    const result = typeof sourceId === "number" && Number.isInteger(sourceId) ? results[sourceId - 1] : undefined;
    const words = typeof quote === "string" ? comparable(quote) : "";
    if (!result) {
      log.line(`    ✗ ${described}: no such result`);
      continue;
    }
    // Three letters at least, so an empty quote can't match everything.
    if (words.length < 3) {
      log.line(`    ✗ ${described}: quote too short`);
      continue;
    }
    if (!mentionsPerson(result, name)) {
      log.line(`    ✗ ${described}: that result doesn't name them`);
      continue;
    }
    // Whole words only, so "Indian" doesn't match "Indiana".
    if (!` ${comparable(`${result.title}\n${result.content}`)} `.includes(` ${words} `)) {
      log.line(`    ✗ ${described}: phrase isn't in that result`);
      continue;
    }

    log.line(`    ✓ ${described}: phrase found`);
    claims.push({ requirement: requirement - 1, result, quote: cleanText(quote, 200) });
  }

  return claims;
}

// The text around a quote in its result, for the fact-check step. The quote's
// words are found with any punctuation or spacing between them, in the original
// text if possible and otherwise without accents, as quotedClaims compares them.
function quoteContext(claim: Claim): string {
  const original = `${claim.result.title}\n${claim.result.content}`.replace(/\s+/g, " ");
  const pattern = new RegExp(
    `(?<![a-z0-9])${comparable(claim.quote).split(" ").join("[^a-z0-9]+")}(?![a-z0-9])`,
    "i",
  );

  for (const text of [original, normalizeName(original)]) {
    const match = pattern.exec(text);
    if (!match) continue;

    const start = Math.max(0, match.index - CONTEXT_CHARS);
    const end = Math.min(text.length, match.index + match[0].length + CONTEXT_CHARS);
    return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
  }

  return original.slice(0, CONTEXT_CHARS * 2);
}

function checkInstructions(): string {
  return `You check people for Nurbo, an app that helps a college student find real people to contact for networking conversations. The message has two numbered lists.

Claims: each claim names a person, a requirement, a quoted phrase, and the web page text around that phrase. Decide whether the text states that this person meets the requirement.
- Confirm a claim only when the text says it about this person. Text that only suggests it doesn't count: working at a tech startup doesn't state "software engineer".
${EVIDENCE_RULES}
- Use only the text given, not anything you know about the person.
- Give a verdict for every claim. In "reason", say in one short sentence what the text does or doesn't state, then set "confirmed".

Name guesses: each guess names a person and a gender or heritage requirement. Decide from the name alone whether the person very likely meets it.
- Set "likely" to true only when most people with that name do, such as "male" for Joshua, or "Chinese heritage" or "Asian heritage" for the surname Zhu.
- Set it to false when the name is common across genders or across several heritages, such as Jordan, Taylor, or Alex for gender, Lee for Asian heritage, or Khan for Indian heritage (also common in Pakistan and Bangladesh), and whenever you're unsure.
- Give an answer for every guess.`;
}

// Asks Gemini whether each quote really shows its requirement, and whether each
// person's name makes a gender or heritage requirement very likely. This is a
// separate call from the one that picked the people, so the model judging the
// evidence isn't also trying to fill the list.
async function checkEvidence(
  candidates: Candidate[],
  requirements: Requirement[],
  log: SearchLog,
): Promise<{ confirmed: Set<Claim>; guessed: Set<string> }> {
  const confirmed = new Set<Claim>();
  const guessed = new Set<string>();

  const claims = candidates.flatMap(({ person, claims }) => claims.map((claim) => ({ name: person.name, claim })));
  const guesses = candidates.flatMap(({ person }, candidate) =>
    requirements.flatMap((requirement, index) =>
      requirement.guessable ? [{ candidate, requirement: index, name: person.name }] : [],
    ),
  );
  if (claims.length + guesses.length === 0) {
    log.line("Nothing to check.");
    return { confirmed, guessed };
  }

  const claimText = claims.map(({ name, claim }, index) =>
    [
      `Claim ${index + 1}`,
      `Person: ${name}`,
      `Requirement: ${requirements[claim.requirement].label}`,
      `Quoted phrase: "${claim.quote}"`,
      `Text: ${quoteContext(claim)}`,
    ].join("\n"),
  );
  const guessText = guesses.map(({ name, requirement }, index) =>
    [`Guess ${index + 1}`, `Person: ${name}`, `Requirement: ${requirements[requirement].label}`].join("\n"),
  );
  const text = [
    `Claims:\n\n${claimText.join("\n\n") || "(none)"}`,
    `Name guesses:\n\n${guessText.join("\n\n") || "(none)"}`,
  ].join("\n\n");

  const answer = parseJson(
    getCandidateText(
      await generateContent({
        systemInstruction: { parts: [{ text: checkInstructions() }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: CHECK_SCHEMA },
      }),
    ),
  );

  // A claim or guess without an answer stays unconfirmed.
  const answeredClaims = new Set<number>();
  const verdicts = isRecord(answer) && Array.isArray(answer.verdicts) ? answer.verdicts : [];
  for (const verdict of verdicts) {
    if (!isRecord(verdict) || typeof verdict.claim !== "number") continue;
    const item = claims[verdict.claim - 1];
    if (!item) continue;

    answeredClaims.add(verdict.claim - 1);
    if (verdict.confirmed === true) confirmed.add(item.claim);
    log.line(
      `  ${verdict.confirmed === true ? "✓" : "✗"} ${item.name} · ${requirements[item.claim.requirement].label}: "${item.claim.quote}" (${cleanText(verdict.reason, 300)})`,
    );
  }
  claims.forEach((item, index) => {
    if (!answeredClaims.has(index)) {
      log.line(`  ? ${item.name} · ${requirements[item.claim.requirement].label}: no verdict, so not confirmed`);
    }
  });

  const answeredGuesses = new Set<number>();
  const answers = isRecord(answer) && Array.isArray(answer.guesses) ? answer.guesses : [];
  for (const item of answers) {
    if (!isRecord(item) || typeof item.guess !== "number") continue;
    const guess = guesses[item.guess - 1];
    if (!guess) continue;

    answeredGuesses.add(item.guess - 1);
    if (item.likely === true) guessed.add(guessKey(guess.candidate, guess.requirement));
    log.line(`  ${item.likely === true ? "✓" : "✗"} ${guess.name} · ${requirements[guess.requirement].label}: name guess`);
  }
  guesses.forEach((guess, index) => {
    if (!answeredGuesses.has(index)) {
      log.line(`  ? ${guess.name} · ${requirements[guess.requirement].label}: no name guess answer, so not met`);
    }
  });

  return { confirmed, guessed };
}

function toSource(result: WebResult): PersonSource {
  return { title: hostname(result.url), url: result.url };
}

// Keeps a detail, such as a job title, only if a result that names the person
// contains it word for word, so a card can't show a title the model made up.
function statedDetail(value: unknown, results: WebResult[], maxLength: number): string {
  const text = cleanText(value, maxLength);
  const words = comparable(text);
  if (!words) return "";

  const stated = results.some((result) =>
    ` ${comparable(`${result.title}\n${result.content}`)} `.includes(` ${words} `),
  );
  return stated ? text : "";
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
// Each person keeps the claims whose quotes are really in the results.
function readCandidates(
  value: unknown,
  results: WebResult[],
  excludeNames: string[],
  requirements: string[],
  log: SearchLog,
): Candidate[] {
  const candidates: Candidate[] = [];
  if (!Array.isArray(value)) return candidates;

  const resultUrls = new Set(results.map((result) => result.url));
  const linkedUrls = new Set(
    results.flatMap((result) =>
      [...result.content.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((match) => cleanUrl(match[1])),
    ),
  );
  const allText = results.map((result) => result.content.toLowerCase()).join("\n");
  const skipped = new Set(excludeNames.map((name) => nameParts(name).join(" ")));

  for (const item of value.slice(0, MAX_CANDIDATES)) {
    if (!isRecord(item)) continue;

    // Skip anyone without a full first and last name (like "Patrick" or
    // "Michael W."), since they can't be looked up or emailed by name.
    const name = cleanText(item.name, 120);
    const parts = nameParts(name);
    const key = parts.join(" ");
    if (parts.length < 2) {
      log.line(`• ${name || "(no name)"}: dropped, no full first and last name`);
      continue;
    }
    if (skipped.has(key)) {
      log.line(`• ${name}: dropped, already suggested or listed twice`);
      continue;
    }

    // Use the cited results that really mention this person. If the model cited
    // the wrong ones, fall back to any result that does. If none do, drop them.
    const matches = Array.isArray(item.matches) ? item.matches : [];
    const citedIds = [
      ...(Array.isArray(item.sourceIds) ? item.sourceIds : []),
      ...matches.map((match) => (isRecord(match) ? match.sourceId : undefined)),
    ];
    const cited = [...new Set(citedIds)]
      .map((id) => (typeof id === "number" && Number.isInteger(id) ? results[id - 1] : undefined))
      .filter((result): result is WebResult => Boolean(result) && mentionsPerson(result!, name));
    const mentioning = results.filter((result) => mentionsPerson(result, name));
    const sources = cited.length > 0 ? cited : mentioning;
    if (sources.length === 0) {
      log.line(`• ${name}: dropped, no result names them`);
      continue;
    }

    const title = statedDetail(item.title, mentioning, 200);
    log.line(`• ${name}: ${[cleanText(item.title, 200), cleanText(item.organization, 200)].filter(Boolean).join(" @ ")}`);
    if (cleanText(item.title, 200) && !title) {
      log.line("    title dropped: no result naming them states it");
    }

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
    candidates.push({
      claims: quotedClaims(matches, results, name, requirements, log),
      person: {
        id: randomUUID(),
        name,
        title,
        organization: cleanText(item.organization, 200),
        kind: item.kind === "professor" ? "professor" : "professional",
        location: cleanText(item.location, 120),
        education: cleanText(item.education, 300),
        summary: cleanText(item.summary, 400),
        profileUrl,
        email: isEmailAddress(email) && allText.includes(email.toLowerCase()) ? email : null,
        sources: uniqueSources.slice(0, MAX_SOURCES_PER_PERSON).map(toSource),
      },
    });
  }

  return candidates;
}

// Splits people into full matches, who meet every requirement, and partial
// matches. A requirement is met by a fact-checked quote or, for gender and
// heritage, by a name guess. Guesses aren't shown on the card or passed on to
// the email draft. A partial match must meet at least half the requirements, so
// someone who shares only a job title with the request isn't offered.
function splitMatches(
  candidates: Candidate[],
  confirmed: Set<Claim>,
  guessed: Set<string>,
  requirements: Requirement[],
  log: SearchLog,
): { people: Person[]; partialMatches: Person[] } {
  const full: { person: Person; guesses: number }[] = [];
  const partialMatches: Person[] = [];
  const minimum = Math.ceil(requirements.length / 2);

  candidates.forEach(({ person, claims }, candidate) => {
    const evidence: Evidence[] = [];
    const missing: string[] = [];
    let guesses = 0;
    requirements.forEach(({ label }, index) => {
      const claim = claims.find((claim) => claim.requirement === index && confirmed.has(claim));
      if (claim) {
        evidence.push({ requirement: label, quote: claim.quote, source: toSource(claim.result) });
      } else if (guessed.has(guessKey(candidate, index))) {
        guesses += 1;
      } else {
        missing.push(label);
      }
    });

    const met = requirements.length - missing.length;
    const outcome = missing.length === 0 ? "exact match" : met >= minimum ? "partial match" : "dropped";
    log.line(
      `  ${person.name}: ${outcome}, meets ${met} of ${requirements.length}` +
        (guesses > 0 ? ` (${guesses} by name guess)` : "") +
        (missing.length > 0 ? `; not confirmed: ${missing.join(", ")}` : ""),
    );

    if (missing.length === 0) {
      full.push({ person: { ...person, evidence, missing }, guesses });
    } else if (met >= minimum) {
      partialMatches.push({ ...person, evidence, missing });
    }
  });

  // People whose sources confirm everything come before those who rely on a
  // name guess, and the closest partial matches first. Sorts keep Gemini's
  // order for ties.
  full.sort((a, b) => a.guesses - b.guesses);
  partialMatches.sort((a, b) => a.missing.length - b.missing.length);
  for (const { person } of full.slice(MAX_PEOPLE)) {
    log.line(`  ${person.name}: cut, over the limit of ${MAX_PEOPLE} exact matches`);
  }
  for (const person of partialMatches.slice(MAX_PARTIAL_MATCHES)) {
    log.line(`  ${person.name}: cut, over the limit of ${MAX_PARTIAL_MATCHES} partial matches`);
  }
  return {
    people: full.slice(0, MAX_PEOPLE).map(({ person }) => person),
    partialMatches: partialMatches.slice(0, MAX_PARTIAL_MATCHES),
  };
}

// Reads the plan's requirements, dropping blanks and repeats.
function readRequirements(plan: unknown): Requirement[] {
  const requirements: Requirement[] = [];
  for (const item of isRecord(plan) && Array.isArray(plan.requirements) ? plan.requirements : []) {
    if (!isRecord(item)) continue;
    const label = cleanText(item.label, 60);
    if (!label || requirements.some((requirement) => requirement.label === label)) continue;
    requirements.push({ label, guessable: item.kind === "gender" || item.kind === "heritage" });
  }
  return requirements.slice(0, MAX_REQUIREMENTS);
}

// Written here rather than by Gemini, because only the server knows who passed
// the checks. Gemini's suggestion for a better search is added when few match.
function replyFor(
  fullCount: number,
  partialCount: number,
  requirementCount: number,
  suggestion: string,
): string {
  if (fullCount > 0) {
    const found = fullCount === 1 ? "1 person who matches" : `${fullCount} people who match`;
    const request = requirementCount > 1 ? "everything you asked for" : "your request";
    return [`I found ${found} ${request}.`, fullCount < MAX_PEOPLE ? suggestion : ""].filter(Boolean).join(" ");
  }

  if (partialCount > 0) {
    return ["Nobody in the results matches everything you asked for.", suggestion].filter(Boolean).join(" ");
  }

  return `I couldn't find anyone who matches. ${suggestion || "Try a broader search."}`;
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

// Runs searches (and reads shared links) in parallel. One failed search
// shouldn't sink the others, so failures are logged and skipped, and the first
// error is kept in case every search fails.
async function runSearches(
  queries: string[],
  links: string[],
  log: SearchLog,
): Promise<{ batches: WebResult[][]; error: unknown }> {
  const settled = await Promise.allSettled([
    ...(links.length > 0 ? [readPages(links)] : []),
    ...queries.map((query) => searchWeb(query, RESULTS_PER_QUERY)),
  ]);

  const names = [...(links.length > 0 ? ["Shared links"] : []), ...queries.map((query) => `"${query}"`)];
  const batches: WebResult[][] = [];
  let error: unknown;
  settled.forEach((item, index) => {
    if (item.status === "fulfilled") {
      batches.push(item.value.results);
      log.line(`${names[index]}: ${item.value.results.length} pages${cacheNote(item.value.cachedAt)}`);
    } else {
      error ??= item.reason;
      log.line(`${names[index]}: failed (${item.reason instanceof Error ? item.reason.message : "unknown error"})`);
    }
  });

  return { batches, error };
}

// Says when results came from the development cache, so a search that reused
// old pages (and spent no credit) is easy to spot.
function cacheNote(cachedAt: number | null): string {
  if (cachedAt === null) return "";

  const minutes = Math.round((Date.now() - cachedAt) / 60_000);
  const age = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const saved =
    minutes < 60
      ? age.format(-minutes, "minute")
      : minutes < 48 * 60
        ? age.format(-Math.round(minutes / 60), "hour")
        : age.format(-Math.round(minutes / 1440), "day");
  return ` (from the dev cache, saved ${saved})`;
}

function logResults(results: WebResult[], offset: number, log: SearchLog) {
  log.line(`${results.length} new pages after removing repeats and blocked sites:`);
  results.forEach((result, index) => {
    log.line(`  [${offset + index + 1}] ${hostname(result.url)} · ${cleanText(result.title, 90) || "(untitled)"}`);
  });
}

// Asks Gemini to pick out the people named in some results, then keeps those
// who pass the name check, with the claims whose quotes are in the results.
async function findCandidates(
  turns: ChatTurn[],
  aboutYou: string,
  excludeNames: string[],
  requirements: Requirement[],
  results: WebResult[],
  log: SearchLog,
): Promise<{ candidates: Candidate[]; suggestion: string }> {
  if (results.length === 0) {
    log.line("No pages to read.");
    return { candidates: [], suggestion: "" };
  }

  const numberedResults = results
    .map((result, index) => `[${index + 1}] ${result.title || "(untitled)"}\nURL: ${result.url}\n${result.content}`)
    .join("\n\n");
  const contents = toContents(turns);
  contents[contents.length - 1].parts[0].text += `\n\nWeb results:\n\n${numberedResults}`;

  const found = parseJson(
    getCandidateText(
      await generateContent({
        systemInstruction: { parts: [{ text: peopleInstructions(aboutYou, excludeNames, requirements) }] },
        contents,
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: PEOPLE_SCHEMA },
      }),
    ),
  );

  const listed = isRecord(found) && Array.isArray(found.people) ? found.people : [];
  const suggestion = isRecord(found) ? cleanText(found.suggestion, 300) : "";
  log.line(`Gemini listed ${listed.length} people.${suggestion ? ` Suggestion: ${suggestion}` : ""}`);

  const labels = requirements.map((requirement) => requirement.label);
  return { candidates: readCandidates(listed, results, excludeNames, labels, log), suggestion };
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
  const notes = skippedLinkedIn ? ["I skipped the LinkedIn link, since Nurbo doesn't read LinkedIn."] : [];
  const log = new SearchLog(
    `"${cleanText(turns[turns.length - 1].text, 200)}"` + (turns.length > 1 ? ` (turn ${turns.length} of the chat)` : ""),
  );
  log.line(`Profile: ${aboutYou.replace(/\s*\n\s*/g, " | ") || "(empty)"}`);
  if (excludeNames.length > 0) log.line(`Already suggested: ${excludeNames.join("; ")}`);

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
    const requirements = readRequirements(plan);
    const labels = requirements.map((requirement) => requirement.label);

    log.step("Plan");
    log.line(
      `Requirements: ${
        requirements
          .map(({ label, guessable }) => (guessable ? `${label} [name guess allowed]` : label))
          .join(" · ") || "(none)"
      }`,
    );
    for (const query of queries) log.line(`Query: ${query}`);
    if (links.length > 0) log.line(`Links to read: ${links.join(", ")}`);
    if (question) log.line(`Clarifying question: ${question}`);

    if (links.length === 0 && (question || queries.length === 0)) {
      const result: FindPeopleResult = {
        reply: [...notes, question || "Who would you like to find? Mention a company, field, role, or school."].join(" "),
        requirements: [],
        people: [],
        partialMatches: [],
        sources: [],
        queries: [],
      };
      return Response.json(result);
    }

    // 2. Run the first searches (and read any shared links), then ask Gemini to
    // pick out the people named in the results.
    const ranQueries = queries.slice(0, FIRST_QUERIES);
    log.step(`Search: first ${ranQueries.length} of ${queries.length} queries`);
    const first = await runSearches(ranQueries, links, log);
    let results = mergeResults(first.batches);
    logResults(results, 0, log);
    if (links.length > 0 && !links.some((link) => results.some((result) => sameUrl(result.url, link)))) {
      notes.push("I couldn't read the link you shared.");
    }

    log.step("People step");
    let { candidates, suggestion } = await findCandidates(turns, aboutYou, excludeNames, requirements, results, log);

    // 3. Run the remaining searches only if the first ones found too few people.
    const remaining = queries.slice(FIRST_QUERIES);
    const rest = remaining.length === 1 ? "the last query" : `the last ${remaining.length} queries`;
    let succeeded = first.batches.length;
    if (remaining.length > 0 && candidates.length < MAX_PEOPLE) {
      log.step(`Search: ${candidates.length} people found, so running ${rest}`);
      ranQueries.push(...remaining);
      const later = await runSearches(remaining, [], log);
      succeeded += later.batches.length;

      const seen = new Set(results.map((result) => result.url));
      const added = mergeResults(later.batches).filter((result) => !seen.has(result.url));
      logResults(added, results.length, log);
      results = [...results, ...added];

      if (added.length > 0) {
        log.step("People step: new pages");
        const named = [...excludeNames, ...candidates.map((candidate) => candidate.person.name)];
        const more = await findCandidates(turns, aboutYou, named, requirements, added, log);
        candidates = [...candidates, ...more.candidates];
        suggestion = more.suggestion || suggestion;
      }
    } else if (remaining.length > 0) {
      log.line("");
      log.line(`Skipped ${rest}: the first ones found ${candidates.length} people.`);
    }

    // If every search failed, report why rather than saying nothing was found.
    if (succeeded === 0) throw first.error;

    if (results.length === 0) {
      const result: FindPeopleResult = {
        reply: [...notes, "I couldn't find any pages about that. Try different wording or a broader search."].join(" "),
        requirements: labels,
        people: [],
        partialMatches: [],
        sources: [],
        queries: ranQueries,
      };
      return Response.json(result);
    }

    // 4. Have Gemini fact-check each quoted claim and judge name guesses, and
    // split the people into full and partial matches.
    log.step("Fact-check and name guesses");
    const { confirmed, guessed } = await checkEvidence(candidates, requirements, log);

    log.step("Result");
    const { people, partialMatches } = splitMatches(candidates, confirmed, guessed, requirements, log);
    const reply = replyFor(people.length, partialMatches.length, requirements.length, suggestion);
    log.line(`Reply: ${[...notes, reply].join(" ")}`);

    const result: FindPeopleResult = {
      reply: [...notes, reply].join(" "),
      requirements: labels,
      people,
      partialMatches,
      sources: results.slice(0, 10).map(toSource),
      queries: ranQueries,
    };
    return Response.json(result);
  } catch (error: unknown) {
    log.line("");
    log.line(`Failed: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof GeminiError || error instanceof TavilyError) {
      return Response.json(
        { error: error.message },
        { status: error.status === 429 ? 429 : 502 },
      );
    }
    return Response.json({ error: "Could not search for people. Please try again." }, { status: 500 });
  } finally {
    log.print();
  }
}
