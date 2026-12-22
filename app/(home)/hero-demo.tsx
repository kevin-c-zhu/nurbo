"use client";

// The demo beside the headline on the home page: a sped-up, made-up search
// played in copies of the app's pages, built from the app's own styles so
// it's sharp at any size and follows the light or dark theme. A student types
// who they want to meet, gets matches, scrolls through them, picks the last
// one and sends the draft, which
// then shows in their Gmail's Sent folder and at the bottom of their
// Relationships list. It loops. With reduced motion on, it holds still on the
// matches.
//
// Everything in it is invented: the people, firms and emails, all puns.
// The mail window is a plain one, not a copy of Gmail's. When the real
// pages change, update these copies to match (see app/people-finder.tsx,
// app/email-composer.tsx and app/(app)/relationships/relationships.tsx).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CheckIcon,
  EyeIcon,
  GraduationCapIcon,
  MapPinIcon,
  SendIcon,
  SpinnerIcon,
} from "../../components/icons";

const QUERY = "YC founders from Vanderbilt building in healthcare";
const REQUIREMENTS = ["founded a Y Combinator startup", "studied at Vanderbilt", "healthcare"];

// Names and startups are puns, so no one could take them for real people or
// companies, and the email address can be shown as is.
const PEOPLE = [
  {
    name: "Sally Startup",
    title: "Co-founder & CEO",
    company: "Pivot Health",
    position: "Co-founder & CEO",
    education: "Vanderbilt University, B.S. Biomedical Engineering",
    location: "San Francisco, CA",
    summary:
      "Co-founded Pivot Health, which makes scheduling software for rural clinics, and took it through Y Combinator in 2021.",
  },
  {
    name: "Seth Seed",
    title: "Founder & CTO",
    company: "Runway Rx",
    position: "Founder & CTO",
    education: "Vanderbilt University, B.S. Computer Science",
    location: "New York, NY",
    summary:
      "Built Runway Rx's app for comparing prescription prices after studying computer science at Vanderbilt, and went through Y Combinator in 2023.",
  },
  {
    name: "Becca Burnrate",
    title: "Co-founder",
    company: "Hockey Stick Health",
    position: "Co-founder",
    education: "Vanderbilt University, B.A. Neuroscience",
    location: "Nashville, TN",
    summary:
      "Started Hockey Stick Health, which turns nurses' shift notes into checklists, a year after graduating from Vanderbilt, and went through Y Combinator in 2024.",
  },
];

// The person the demo picks, by their place in PEOPLE: the last, after
// scrolling through all three, as a student would. Someone who started a
// company right out of school is a natural first person to ask about it.
const PICKED = 2;

// A coffee chat request in a common shape: who the student is, one thing
// they've built that ties to the person's work (as if from their Profile),
// what the search found about the person, why they're writing, and a
// specific ask.
const EMAIL = {
  to: "becca@hockeystickhealth.com",
  subject: "Vanderbilt student interested in health tech",
  preview: "Hi Becca, I'm currently a Biomedical Engineering student at…",
  body: `Hi Becca,

I'm currently a Biomedical Engineering student at Vanderbilt with a focus on digital health. I also volunteer as an EMT, and last spring I built an app that all 40 EMTs on our squad now use to hand off patient notes between shifts. I saw that you started Hockey Stick Health a year after graduating, and I'm trying to learn as much as I can from founders' experiences in healthcare.

If you have time, I'd love to set up a call to discuss your career, especially how you chose to start a company. I look forward to hearing from you!

Thank you,
Alex`,
};

// People already on the student's Relationships list, oldest first, as the
// list has them, with one of each status: the earliest have become close,
// the latest is a Target not emailed yet. The Sent folder shows their
// emails newest first.
const EARLIER: {
  name: string;
  company: string;
  position: string;
  status: string;
  // When the student emailed them, and the email. Null for a Target.
  email: { daysAgo: number; subject: string; preview: string } | null;
}[] = [
  {
    name: "Larry Leverage",
    company: "Leveraged & Co.",
    position: "Analyst",
    status: "Close",
    email: {
      daysAgo: 41,
      subject: "Vanderbilt sophomore interested in banking",
      preview: "Hi Larry, I'm a sophomore at Vanderbilt and saw that you…",
    },
  },
  {
    name: "Victor Venture",
    company: "Term Sheet Ventures",
    position: "Associate",
    status: "Strong",
    email: {
      daysAgo: 30,
      subject: "Question about your path into venture capital",
      preview: "Hi Victor, I'm a Vanderbilt student interested in early-stage…",
    },
  },
  {
    name: "Paige Product",
    company: "Roadmap Labs",
    position: "Product Manager",
    status: "Warm",
    email: {
      daysAgo: 19,
      subject: "Vanderbilt student curious about product management",
      preview: "Hi Paige, I'm studying biomedical engineering at Vanderbilt and…",
    },
  },
  {
    name: "Rita Research",
    company: "Vanderbilt University",
    position: "Professor",
    status: "Met",
    email: {
      daysAgo: 11,
      subject: "Question about your health policy research",
      preview: "Hi Professor Research, I'm a Vanderbilt sophomore and read your paper on…",
    },
  },
  {
    name: "Fiona Framework",
    company: "Two-by-Two Consulting",
    position: "Consultant",
    status: "Sent",
    email: {
      daysAgo: 5,
      subject: "Fellow Commodore interested in consulting",
      preview: "Hi Fiona, I saw that you went from Vanderbilt to Two-by-Two and…",
    },
  },
  {
    name: "Pete Partner",
    company: "Dry Powder Capital",
    position: "Partner",
    status: "Target",
    email: null,
  },
];

// The Relationships status colors (see app/(app)/relationships/relationships.tsx).
const STATUS_STYLES: Record<string, { dot: string; text: string }> = {
  // A hollow dot: picked, but not emailed yet.
  Target: { dot: "border border-foreground/50", text: "text-foreground/60" },
  Sent: { dot: "bg-foreground/45", text: "text-foreground/75" },
  Met: { dot: "bg-status-met-dot", text: "text-status-met" },
  Warm: { dot: "bg-status-warm-dot", text: "text-status-warm" },
  Strong: { dot: "bg-status-strong-dot", text: "text-status-strong" },
  Close: { dot: "bg-status-close-dot", text: "text-status-close" },
};

// What the window's title bar says on each page of the demo.
const TITLES = ["Compose email", "Compose email", "Gmail · Sent", "Relationships"];

// When each step happens, in milliseconds from the start of a loop.
const T = {
  typeStart: 600,
  typeEach: 55,
  send: 2900,
  reply: 5100,
  cards: [5400, 5700, 6000],
  // The pointer comes over the results and scrolls to the second person,
  // then the third.
  cursorIn: 6400,
  scrollToSecond: 7100,
  scrollToThird: 8400,
  toDraft: 9700,
  clickDraft: 10600,
  emailPage: 12000,
  emailFound: 13000,
  draftShown: 13400,
  toSend: 15000,
  clickSend: 16000,
  sent: 16900,
  mailPage: 18000,
  mailRow: 18400,
  relationshipsPage: 21000,
  relationshipsRow: 21400,
  fadeOut: 24600,
  loop: 25100,
};

// The moment shown instead of the loop when reduced motion is on: the
// results, scrolled to the top.
const STILL = 6500;

// A date some days back, as Relationships shows it ("12/14/2026") and as a
// mail list does ("Dec 14").
function pastDate(daysAgo: number, style: "numeric" | "short"): string {
  const date = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return style === "numeric"
    ? date.toLocaleDateString("en-US")
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Dates depend on the visitor's clock, so they're filled in only in the
// browser, where those pages of the demo show: this is false on the server.
function useIsBrowser(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export default function HeroDemo() {
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const isBrowser = useIsBrowser();
  const [time, setTime] = useState(0);
  const t = reducedMotion ? STILL : time;

  useEffect(() => {
    if (reducedMotion) return;
    const start = performance.now();
    const timer = setInterval(() => setTime((performance.now() - start) % T.loop), 50);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  const typed = QUERY.slice(0, Math.max(0, Math.floor((t - T.typeStart) / T.typeEach)));
  const isTyping = t >= T.typeStart && t < T.send;
  const hasSent = t >= T.send;
  const isSearching = hasSent && t < T.reply;
  const hasReplied = t >= T.reply;
  const cardsShown = T.cards.filter((at) => t >= at).length;
  const isDrafting = t >= T.clickDraft;
  const onEmailPage = t >= T.emailPage;
  const isFindingEmail = onEmailPage && t < T.emailFound;
  const isDraftShown = t >= T.draftShown;
  const isSending = t >= T.clickSend && t < T.sent;
  const isSent = t >= T.sent;
  const isFading = t >= T.fadeOut;
  // The search, the email, the Sent folder, then Relationships.
  const page =
    t >= T.relationshipsPage ? 3 : t >= T.mailPage ? 2 : t >= T.emailPage ? 1 : 0;
  const isMailRowShown = t >= T.mailRow;
  const isRelationshipRowShown = t >= T.relationshipsRow;
  const cursorTarget =
    t >= T.toSend && t < T.mailPage
      ? "send"
      : t >= T.toDraft && t < T.emailPage
        ? "draft"
        : t >= T.cursorIn && t < T.emailPage
          ? "results"
          : null;
  // How far down the results are scrolled: to the reply, then the second
  // person, then the bottom, where the third person's card ends.
  const scrollStep =
    t >= T.scrollToThird ? 3 : t >= T.scrollToSecond ? 2 : hasReplied && cardsShown > 0 ? 1 : 0;
  const isCursorShown = !reducedMotion && t >= T.cursorIn && t < T.mailPage;
  const isPressing =
    (t >= T.clickDraft && t < T.clickDraft + 160) || (t >= T.clickSend && t < T.clickSend + 160);

  const frameRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLLIElement>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
  const cursorRef = useRef<HTMLDivElement>(null);

  // Like the real chat, the log scrolls to the top of the reply as it comes
  // in. Then the student scrolls down through the results, and it starts at
  // the top again for each loop.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    const top =
      scrollStep === 3
        ? log.scrollHeight - log.clientHeight
        : scrollStep === 2
          ? (cardRefs.current[1]?.offsetTop ?? 0) - 12
          : scrollStep === 1
            ? (replyRef.current?.offsetTop ?? 0) - 12
            : 0;
    log.scrollTo({ top, behavior: reducedMotion || scrollStep === 0 ? "auto" : "smooth" });
  }, [scrollStep, reducedMotion]);

  // The pointer glides to the button it's about to click, or rests near the
  // bottom corner between clicks.
  useEffect(() => {
    const frame = frameRef.current;
    const cursor = cursorRef.current;
    if (!frame || !cursor) return;
    const box = frame.getBoundingClientRect();
    const target = cursorTarget
      ? frame.querySelector<HTMLElement>(`[data-demo-target="${cursorTarget}"]`)
      : null;
    const spot = target?.getBoundingClientRect();
    const x = spot ? spot.left - box.left + spot.width / 2 : box.width * 0.78;
    const y = spot ? spot.top - box.top + spot.height / 2 : box.height * 0.88;
    cursor.style.transform = `translate(${x}px, ${y}px)`;
  }, [cursorTarget, page]);

  return (
    <div
      role="img"
      aria-label="A sped-up example with made-up people: a student types “YC founders from Vanderbilt building in healthcare”, gets three matches, scrolls through them, picks the third and sends the email Nurbo drafts. The email then shows in their Gmail's Sent folder, and the person is added to their Relationships list."
      className="overflow-hidden rounded-xl border border-foreground/15 bg-background shadow-2xl shadow-black/50 light:shadow-black/15"
    >
      {/* The window's title bar. */}
      <div className="flex items-center gap-2 border-b border-foreground/10 px-4 py-3">
        <span className="size-3 rounded-full bg-[#ff5f57]" />
        <span className="size-3 rounded-full bg-[#febc2e]" />
        <span className="size-3 rounded-full bg-[#28c840]" />
        <span className="ml-3 text-xs text-foreground/50">{TITLES[page]}</span>
      </div>

      <div
        ref={frameRef}
        className="pointer-events-none relative h-[41rem] bg-foreground/[0.03] select-none"
      >
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${isFading ? "opacity-0" : "opacity-100"}`}
        >
          {/* Step 1: the search. */}
          <div
            className={`absolute inset-0 flex flex-col p-4 transition-opacity duration-500 sm:p-5 ${
              page === 0 ? "opacity-100" : "opacity-0"
            }`}
          >
            <StepHeading step={1} title="Find the professional">
              Describe who you want to meet, then pick someone.
            </StepHeading>

            <div
              ref={logRef}
              data-demo-target="results"
              className="relative mt-4 min-h-0 flex-1 overflow-hidden rounded-lg border border-foreground/10 bg-background p-3"
            >
              <ol className="space-y-4">
                {hasSent ? (
                  <li className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md border border-accent/20 bg-accent/10 px-3.5 py-2 text-sm">
                    {QUERY}
                  </li>
                ) : null}

                {isSearching ? (
                  <li className="flex items-center gap-2 px-1 text-sm text-foreground/60">
                    <SpinnerIcon />
                    Searching the web…
                  </li>
                ) : null}

                {hasReplied ? (
                  <li ref={replyRef}>
                    <p className="mb-1.5 px-1 text-xs text-foreground/60">
                      Searching for:{" "}
                      <span className="text-foreground/80">{REQUIREMENTS.join(" · ")}</span>
                    </p>
                    <p className="max-w-[95%] rounded-2xl rounded-bl-md border border-foreground/10 bg-foreground/[0.04] px-3.5 py-2.5 text-sm">
                      I found 3 people who match everything you asked for.
                    </p>
                    <ul className="mt-3 space-y-2">
                      {PEOPLE.map((person, index) => (
                        <li
                          key={person.name}
                          ref={(element) => {
                            cardRefs.current[index] = element;
                          }}
                          className={`rounded-lg border p-3.5 transition-all duration-500 ${
                            index < cardsShown
                              ? "translate-y-0 opacity-100"
                              : "translate-y-2 opacity-0"
                          } ${
                            index === PICKED && isDrafting
                              ? "border-accent/60 bg-accent/5"
                              : "border-foreground/15"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold">{person.name}</p>
                              <p className="text-sm text-foreground/70">
                                {person.title} · {person.company}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full border border-foreground/15 px-2 py-0.5 text-[11px] font-medium text-foreground/60">
                              Professional
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/60">
                            <span className="inline-flex items-center gap-1.5">
                              <GraduationCapIcon className="size-3.5 shrink-0" />
                              {person.education}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <MapPinIcon className="size-3.5 shrink-0" />
                              {person.location}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-foreground/80">{person.summary}</p>
                          <div className="mt-3 flex items-center justify-between gap-3">
                            <span className="text-xs text-accent">Find on LinkedIn</span>
                            <span
                              data-demo-target={index === PICKED ? "draft" : undefined}
                              className={`btn px-3 py-1.5 text-xs transition-transform ${
                                index === PICKED && isDrafting ? "btn-primary" : "btn-secondary"
                              } ${index === PICKED && isPressing ? "scale-95" : ""}`}
                            >
                              {index === PICKED && isDrafting ? (
                                <>
                                  <SpinnerIcon className="size-3.5" />
                                  Drafting…
                                </>
                              ) : (
                                "Draft email"
                              )}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                ) : null}
              </ol>
            </div>

            <div className="mt-3 flex items-end gap-2">
              <div className="input min-h-[4.25rem] text-sm">
                {typed ? (
                  <>
                    {hasSent ? null : typed}
                    {isTyping ? (
                      <span className="ml-px inline-block h-4 w-px translate-y-0.5 bg-foreground" />
                    ) : null}
                  </>
                ) : null}
                {!typed || hasSent ? (
                  <span className="text-foreground/35">
                    Example: Goldman Sachs TMT bankers who went to my school
                  </span>
                ) : null}
              </div>
              <span className="btn btn-primary h-11 w-11 shrink-0 px-0">
                {isSearching ? <SpinnerIcon /> : <SendIcon />}
              </span>
            </div>
          </div>

          {/* Step 3: the email. */}
          <div
            className={`absolute inset-0 flex flex-col p-4 transition-opacity duration-500 sm:p-5 ${
              page === 1 ? "opacity-100" : "opacity-0"
            }`}
          >
            <StepHeading step={3} title="The email">
              Review for errors, then send.
            </StepHeading>

            <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3.5">
              <div>
                <p className="field-label">Recipient</p>
                <div className="input mt-1.5 py-2 text-sm">
                  {isFindingEmail ? (
                    <span className="text-foreground/35">jordan@example.com</span>
                  ) : (
                    <span>{EMAIL.to}</span>
                  )}
                </div>
                {isFindingEmail ? (
                  <p className="field-hint mt-1 flex items-center gap-1.5 text-xs">
                    <SpinnerIcon className="size-3.5" />
                    Looking up their email with Hunter…
                  </p>
                ) : null}
              </div>

              <div>
                <p className="field-label">Subject line</p>
                <div className="input mt-1.5 py-2 text-sm">
                  {isDraftShown ? EMAIL.subject : <span className="text-foreground/35">&nbsp;</span>}
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                <p className="field-label">Email body</p>
                <div
                  className={`input mt-1.5 min-h-0 flex-1 overflow-hidden text-[13px] leading-relaxed whitespace-pre-line transition-opacity duration-500 ${
                    isDraftShown ? "opacity-100" : "opacity-60"
                  }`}
                >
                  {isDraftShown ? (
                    EMAIL.body
                  ) : (
                    <span className="flex items-center gap-2 text-foreground/50">
                      <SpinnerIcon />
                      Drafting your email…
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-3.5 flex justify-end gap-2">
              <span className="btn btn-secondary py-[7px]">
                <EyeIcon />
                Preview
              </span>
              <span
                data-demo-target="send"
                className={`btn btn-primary transition-transform ${isPressing && onEmailPage ? "scale-95" : ""}`}
              >
                {isSending ? (
                  <>
                    <SpinnerIcon />
                    Sending…
                  </>
                ) : isSent ? (
                  <>
                    <CheckIcon />
                    Sent
                  </>
                ) : (
                  <>
                    <SendIcon />
                    Send email
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

          {/* The Sent folder of the student's Gmail, in a plain mail
              window. */}
          <div
            className={`absolute inset-0 flex transition-opacity duration-500 ${
              page === 2 ? "opacity-100" : "opacity-0"
            }`}
          >
            {/* The folder list, left out on phones to leave room for the
                emails. */}
            <div className="w-28 shrink-0 space-y-1 border-r border-foreground/10 p-3 text-sm max-sm:hidden">
              <p className="px-2 py-1.5 text-foreground/60">Inbox</p>
              <p className="rounded-md bg-accent/15 px-2 py-1.5 font-medium">Sent</p>
              <p className="px-2 py-1.5 text-foreground/60">Drafts</p>
            </div>
            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <p className="text-sm font-semibold">Sent</p>
              <ul className="mt-3 border-y border-foreground/10">
                <MailRow
                  isNew
                  isShown={isMailRowShown}
                  to={PEOPLE[PICKED].name}
                  subject={EMAIL.subject}
                  preview={EMAIL.preview}
                  date="Just now"
                />
                {[...EARLIER].reverse().map((person) =>
                  person.email ? (
                    <MailRow
                      key={person.name}
                      isShown
                      to={person.name}
                      subject={person.email.subject}
                      preview={person.email.preview}
                      date={isBrowser ? pastDate(person.email.daysAgo, "short") : ""}
                    />
                  ) : null,
                )}
              </ul>
            </div>
          </div>

          {/* The Relationships list, where the person just emailed is added
              at the bottom. */}
          <div
            className={`absolute inset-0 flex flex-col p-4 transition-opacity duration-500 sm:p-5 ${
              page === 3 ? "opacity-100" : "opacity-0"
            }`}
          >
            <p className="text-sm font-semibold">Relationships</p>
            <p className="field-hint">Everyone you email is added here.</p>
            <div className="mt-4 overflow-hidden rounded-lg border border-foreground/10 bg-background text-xs">
              <RelationshipRow
                isHeader
                isShown
                cells={["Name", "Company", "Position", "Status", "Last contacted"]}
              />
              {EARLIER.map((row) => (
                <RelationshipRow
                  key={row.name}
                  isShown
                  cells={[
                    row.name,
                    row.company,
                    row.position,
                    row.status,
                    row.email && isBrowser ? pastDate(row.email.daysAgo, "numeric") : "",
                  ]}
                />
              ))}
              <RelationshipRow
                isNew
                isShown={isRelationshipRowShown}
                cells={[
                  PEOPLE[PICKED].name,
                  PEOPLE[PICKED].company,
                  PEOPLE[PICKED].position,
                  "Sent",
                  isBrowser ? pastDate(0, "numeric") : "",
                ]}
              />
            </div>
          </div>

        {/* The pointer. Its tip is at the top left of the box. */}
        <div
          ref={cursorRef}
          aria-hidden="true"
          className={`absolute top-0 left-0 transition-[transform,opacity] duration-700 ease-in-out ${
            isCursorShown ? "opacity-100" : "opacity-0"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className={`size-6 -translate-x-1 -translate-y-0.5 drop-shadow-md transition-transform duration-150 ${
              isPressing ? "scale-90" : ""
            }`}
          >
            <path
              d="M5 3.5v15.2l4.2-4.1 2.7 6.1 2.6-1.1-2.7-6h5.9z"
              fill="white"
              stroke="black"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

function StepHeading({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-accent/40 text-xs font-semibold text-accent tabular-nums">
        {step}
      </span>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="field-hint">{children}</p>
      </div>
    </div>
  );
}

// One email in the Sent folder. The new one slides in at the top, tinted.
function MailRow({
  to,
  subject,
  preview,
  date,
  isShown,
  isNew = false,
}: {
  to: string;
  subject: string;
  preview: string;
  date: string;
  isShown: boolean;
  isNew?: boolean;
}) {
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)] overflow-hidden transition-all duration-500 ${
        isShown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      } ${isNew ? "bg-accent/[0.08]" : ""} [&:not(:first-child)]:border-t [&:not(:first-child)]:border-foreground/10`}
    >
      <div className="min-h-0 min-w-0">
        <div className="flex items-baseline gap-3 px-2 py-3 text-sm">
          <span className={`w-20 shrink-0 truncate sm:w-24 ${isNew ? "font-semibold" : "text-foreground/80"}`}>
            To: {to}
          </span>
          <span className="min-w-0 flex-1 truncate">
            <span className={isNew ? "font-semibold" : "text-foreground/80"}>{subject}</span>
            <span className="text-foreground/50"> · {preview}</span>
          </span>
          <span className="shrink-0 text-xs text-foreground/55">{date}</span>
        </div>
      </div>
    </li>
  );
}

// One row of the Relationships list, or its header. The new row slides in
// at the bottom, tinted. Position is left out on narrow screens.
function RelationshipRow({
  cells,
  isShown,
  isHeader = false,
  isNew = false,
}: {
  cells: string[];
  isShown: boolean;
  isHeader?: boolean;
  isNew?: boolean;
}) {
  const [name, company, position, status, date] = cells;
  const style = STATUS_STYLES[status];
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)] overflow-hidden transition-all duration-500 ${
        isShown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      } ${isNew ? "bg-accent/[0.08]" : ""} ${isHeader ? "bg-foreground/[0.04] font-medium text-foreground/60" : "border-t border-foreground/10"}`}
    >
      <div className="min-h-0 min-w-0">
        <div className="grid grid-cols-[1.1fr_1.3fr_0.8fr_1fr] gap-3 px-3 py-2.5 sm:grid-cols-[1.1fr_1.3fr_1fr_0.8fr_1fr]">
          <span className={`truncate ${isNew ? "font-semibold" : ""}`}>{name}</span>
          <span className="truncate">{company}</span>
          <span className="truncate max-sm:hidden">{position}</span>
          <span className={`flex items-center gap-1.5 truncate ${style?.text ?? ""}`}>
            {style ? <span className={`size-2 shrink-0 rounded-full ${style.dot}`} /> : null}
            {status}
          </span>
          <span className="truncate">{date}</span>
        </div>
      </div>
    </div>
  );
}
