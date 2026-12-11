"use client";

// The people finder is a chat: the student describes who they want to reach,
// /api/find-people searches the web, and each result can be picked to fill in
// the professional's details and draft an email. People who match only part of
// the request stay hidden until the student asks to see them.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  isFacultyDetails,
  isFindPeopleResult,
  isRecord,
  type ChatTurn,
  type FacultyDetails,
  type Person,
} from "../lib/people";
import {
  CheckIcon,
  ExternalLinkIcon,
  GraduationCapIcon,
  MapPinIcon,
  SendIcon,
  SpinnerIcon,
} from "../components/icons";
import { useMessageBar } from "../components/message-bar";
import { useEmailDraft } from "./email-draft-provider";

export type Message =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      requirements: string[];
      // The web searches this reply ran, so a follow-up can try different ones.
      queries: string[];
      people: Person[];
      partialMatches: Person[];
      showPartialMatches: boolean;
    };

const EXAMPLE_PROMPTS = [
  "Goldman Sachs TMT bankers who went to my school",
  "Professors at my school researching human-computer interaction",
  "Product managers at Stripe who studied computer science",
];

const FIND_MORE_PROMPT =
  "Find more people who match, different from the ones you already suggested.";

const MAX_TURNS = 12;

// Joins parts of a request as "A, B and C".
const listFormat = new Intl.ListFormat("en", { type: "conjunction" });

type PeopleFinderProps = {
  aboutYou: string;
  isDrafting: boolean;
  onSelect: (person: Person, faculty: FacultyDetails | null) => Promise<void>;
};

function readError(data: unknown, fallback: string): string {
  return isRecord(data) && typeof data.error === "string" ? data.error : fallback;
}

// The people a reply has shown the student. Partial matches they never opened
// don't count, so a later search can suggest them again.
function shownPeople(message: Message): Person[] {
  if (message.role === "user") return [];
  return message.showPartialMatches ? [...message.people, ...message.partialMatches] : message.people;
}

// Groups partial matches by the parts of the request their sources don't
// confirm, largest group first.
function missingGroups(people: Person[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const person of people) {
    const label = listFormat.format(person.missing);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

// Assistant turns are sent back with the requirements searched for, the queries
// already run, and the names already suggested, so Gemini can handle follow-ups
// like "find more" without changing the request, rerunning the same searches,
// or repeating anyone.
function toChatTurn(message: Message): ChatTurn {
  if (message.role === "user") return { role: "user", text: message.text };

  const people = shownPeople(message);
  const suggested = people
    .map((person) => `${person.name} (${[person.title, person.organization].filter(Boolean).join(", ")})`)
    .join("; ");
  const text = [
    message.text,
    message.requirements.length > 0 ? `Requirements: ${message.requirements.join("; ")}` : "",
    message.queries.length > 0 ? `Searched for: ${message.queries.join("; ")}` : "",
    people.length > 0 ? `People suggested: ${suggested}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { role: "assistant", text };
}

export default function PeopleFinder({ aboutYou, isDrafting, onSelect }: PeopleFinderProps) {
  // The chat, typed search, and picked person live in EmailDraftProvider so they
  // survive switching pages.
  const draft = useEmailDraft();
  const [messages, setMessages] = draft.chatMessages;
  const [input, setInput] = draft.chatInput;
  const [selectedId, setSelectedId] = draft.selectedPersonId;
  const [isSearching, setIsSearching] = useState(false);
  const { showMessage, showError, hideMessage, hideError } = useMessageBar();
  const [readingId, setReadingId] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLLIElement>(null);

  // Keep the newest activity in view: the top of a new reply (so its first
  // result shows), or the bottom of the log while waiting. Only when a message
  // is added or removed, so showing partial matches doesn't scroll away.
  const messageCount = messages.length;
  const lastRole = messages.at(-1)?.role;
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;

    const top =
      lastRole === "assistant" && lastMessageRef.current
        ? lastMessageRef.current.offsetTop - 8
        : log.scrollHeight;
    log.scrollTo({ top, behavior: "smooth" });
  }, [messageCount, lastRole, isSearching]);

  async function search(text: string) {
    const query = text.trim();
    if (!query || isSearching) return;

    const previousMessages = messages;
    const nextMessages: Message[] = [...messages, { role: "user", text: query }];
    setMessages(nextMessages);
    setInput("");
    hideError();
    setIsSearching(true);

    try {
      const response = await fetch("/api/find-people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aboutYou,
          messages: nextMessages.slice(-MAX_TURNS).map(toChatTurn),
          excludeNames: messages.flatMap((message) => shownPeople(message).map((person) => person.name)),
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok || !isFindPeopleResult(data)) {
        // Put the request back so the student can retry without retyping it.
        setMessages(previousMessages);
        setInput(query);
        showError(
          response.ok
            ? "The search response was invalid. Please try again."
            : readError(data, "Could not search for people. Please try again."),
        );
        return;
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: data.reply,
          requirements: data.requirements,
          queries: data.queries,
          people: data.people,
          partialMatches: data.partialMatches,
          showPartialMatches: false,
        },
      ]);
    } catch {
      setMessages(previousMessages);
      setInput(query);
      showError("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsSearching(false);
    }
  }

  function togglePartialMatches(index: number) {
    setMessages((current) =>
      current.map((message, i) =>
        i === index && message.role === "assistant"
          ? { ...message, showPartialMatches: !message.showPartialMatches }
          : message,
      ),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void search(input);
    }
  }

  async function selectPerson(person: Person) {
    if (readingId || isDrafting) return;

    setSelectedId(person.id);
    hideMessage();

    // For professors, read their faculty page first so the email can mention
    // their actual research. If that fails, fall back to the search details.
    let faculty: FacultyDetails | null = null;
    if (person.kind === "professor" && person.profileUrl) {
      setReadingId(person.id);
      try {
        const response = await fetch("/api/read-faculty-page", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: person.profileUrl, name: person.name }),
        });
        const data: unknown = await response.json();

        if (response.ok && isRecord(data) && isFacultyDetails(data.details)) {
          faculty = data.details;
        } else {
          showMessage(
            `${readError(data, `Couldn't read ${person.name}'s faculty page.`)} Drafted from the search results instead.`,
          );
        }
      } catch {
        showMessage(
          `Couldn't read ${person.name}'s faculty page. Drafted from the search results instead.`,
        );
      } finally {
        setReadingId(null);
      }
    }

    await onSelect(person, faculty);
  }

  // Partial matches get a checklist of the request's requirements; exact
  // matches meet them all, so they don't need one.
  function renderCard(person: Person, requirements: string[] | null = null) {
    return (
      <PersonCard
        key={person.id}
        person={person}
        requirements={requirements}
        isSelected={selectedId === person.id}
        isReading={readingId === person.id}
        isDrafting={isDrafting && selectedId === person.id}
        isDisabled={Boolean(readingId) || isDrafting}
        onSelect={() => void selectPerson(person)}
      />
    );
  }

  const lastMessage = messages.at(-1);
  const canFindMore =
    !isSearching &&
    lastMessage?.role === "assistant" &&
    lastMessage.people.length + lastMessage.partialMatches.length > 0;

  return (
    // On wide screens the chat fills the space the Email page's box gives it
    // and scrolls inside; on narrower ones it has a set height range.
    <div className="mt-4 flex min-h-0 flex-1 flex-col">
      <div
        ref={logRef}
        className="relative max-h-[34rem] min-h-64 overflow-y-auto rounded-lg border border-foreground/10 bg-background p-3 xl:max-h-none xl:min-h-0 xl:flex-1"
      >
        <ol className="space-y-4" aria-live="polite">
          {messages.length === 0 ? (
            <li className="flex flex-wrap gap-2">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void search(prompt)}
                  className="rounded-full border border-foreground/20 px-3 py-1 text-left text-xs text-foreground/80 transition-colors hover:border-accent/50 hover:text-accent"
                >
                  {prompt}
                </button>
              ))}
            </li>
          ) : null}

          {messages.map((message, index) =>
            message.role === "user" ? (
              <li
                key={index}
                className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md border border-accent/20 bg-accent/10 px-3.5 py-2 text-sm whitespace-pre-wrap"
              >
                {message.text}
              </li>
            ) : (
              <li key={index} ref={index === messages.length - 1 ? lastMessageRef : null}>
                {message.requirements.length > 0 ? (
                  <p className="mb-1.5 px-1 text-xs text-foreground/60">
                    Searching for:{" "}
                    <span className="text-foreground/80">{message.requirements.join(" · ")}</span>
                  </p>
                ) : null}
                <p className="max-w-[95%] rounded-2xl rounded-bl-md border border-foreground/10 bg-foreground/[0.04] px-3.5 py-2.5 text-sm whitespace-pre-wrap">
                  {message.text}
                </p>

                {message.people.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {message.people.map((person) => renderCard(person))}
                  </ul>
                ) : null}

                {message.partialMatches.length > 0 ? (
                  <PartialMatchesOffer
                    people={message.partialMatches}
                    hasExactMatches={message.people.length > 0}
                    isShown={message.showPartialMatches}
                    onToggle={() => togglePartialMatches(index)}
                  />
                ) : null}

                {message.showPartialMatches && message.partialMatches.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {message.partialMatches.map((person) => renderCard(person, message.requirements))}
                  </ul>
                ) : null}
              </li>
            ),
          )}

          {isSearching ? (
            <li className="flex items-center gap-2 px-1 text-sm text-foreground/60">
              <SpinnerIcon />
              Searching the web…
            </li>
          ) : null}
        </ol>
      </div>

      {canFindMore ? (
        <button
          type="button"
          onClick={() => void search(FIND_MORE_PROMPT)}
          className="btn btn-secondary mt-3 px-3 py-1.5 text-xs"
        >
          Find more people
        </button>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-3 flex items-end gap-2">
        <label htmlFor="people-search" className="sr-only">
          Describe who you want to find
        </label>
        <textarea
          id="people-search"
          rows={2}
          className="input min-h-0 resize-none"
          placeholder="Example: Goldman Sachs TMT bankers who went to my school"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="submit"
          disabled={isSearching || !input.trim()}
          className="btn btn-primary h-11 w-11 shrink-0 px-0"
          aria-label="Search"
        >
          {isSearching ? <SpinnerIcon /> : <SendIcon />}
        </button>
      </form>
    </div>
  );
}

type PartialMatchesOfferProps = {
  people: Person[];
  hasExactMatches: boolean;
  isShown: boolean;
  onToggle: () => void;
};

// Says how many partial matches there are and which parts of the request their
// sources don't confirm, with a button to show or hide them. When nobody matches
// everything, it says so first, since that's where the eye lands.
function PartialMatchesOffer({ people, hasExactMatches, isShown, onToggle }: PartialMatchesOfferProps) {
  const count = people.length === 1 ? "1 partial match" : `${people.length} partial matches`;

  return (
    <div className="mt-3 rounded-lg border border-dashed border-foreground/20 px-3.5 py-3 text-sm">
      {hasExactMatches ? null : <p className="mb-1 font-semibold">No exact matches</p>}
      <p>
        {isShown ? `${count}.` : `Want to see ${count}?`}{" "}
        {people.length === 1 ? "The sources don't confirm:" : "Their sources don't confirm:"}
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-foreground/70">
        {missingGroups(people).map((group) => (
          <li key={group.label}>
            {group.label} · {group.count === 1 ? "1 person" : `${group.count} people`}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isShown}
        className="btn btn-secondary mt-3 px-3 py-1.5 text-xs"
      >
        {isShown ? "Hide partial matches" : "Show partial matches"}
      </button>
    </div>
  );
}

// Opens a LinkedIn people search in the student's own browser. Nurbo itself
// never contacts LinkedIn.
function linkedInSearchUrl(person: Person): string {
  const company = person.organization.split(",")[0].trim();
  const keywords = [person.name, company].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

type PersonCardProps = {
  person: Person;
  // Shown as a checklist when given: every requirement, checked if this person
  // meets it.
  requirements: string[] | null;
  isSelected: boolean;
  isReading: boolean;
  isDrafting: boolean;
  isDisabled: boolean;
  onSelect: () => void;
};

function PersonCard({
  person,
  requirements,
  isSelected,
  isReading,
  isDrafting,
  isDisabled,
  onSelect,
}: PersonCardProps) {
  const role = [person.title, person.organization].filter(Boolean).join(" · ");

  return (
    <li
      className={`rounded-lg border p-3.5 transition-colors ${
        isSelected ? "border-accent/60 bg-accent/5" : "border-foreground/15"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{person.name}</p>
          {role ? <p className="text-sm text-foreground/70">{role}</p> : null}
        </div>
        <span className="shrink-0 rounded-full border border-foreground/15 px-2 py-0.5 text-[11px] font-medium text-foreground/60">
          {person.kind === "professor" ? "Professor" : "Professional"}
        </span>
      </div>

      {person.education || person.location ? (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/60">
          {person.education ? (
            <span className="inline-flex items-center gap-1.5">
              <GraduationCapIcon className="size-3.5 shrink-0" />
              {person.education}
            </span>
          ) : null}
          {person.location ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="size-3.5 shrink-0" />
              {person.location}
            </span>
          ) : null}
        </div>
      ) : null}

      {requirements && requirements.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs">
          {requirements.map((requirement) => {
            const isMet = !person.missing.includes(requirement);
            const evidence = person.evidence.find((item) => item.requirement === requirement);
            return (
              <li
                key={requirement}
                className={`flex items-start gap-1.5 ${isMet ? "text-foreground/70" : "text-foreground/50"}`}
              >
                {isMet ? (
                  <span
                    aria-hidden="true"
                    className="mt-px flex size-3.5 shrink-0 items-center justify-center rounded-full bg-accent text-background"
                  >
                    <CheckIcon className="size-2.5" />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-px size-3.5 shrink-0 rounded-full border border-current"
                  />
                )}
                <span>
                  <span className="sr-only">{isMet ? "Matches: " : "Not confirmed: "}</span>
                  <span className={`font-medium ${isMet ? "text-foreground/90" : ""}`}>{requirement}</span>
                  {evidence ? (
                    <>
                      : “{evidence.quote}”{" "}
                      <a
                        href={evidence.source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        {evidence.source.title}
                      </a>
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {person.summary ? <p className="mt-2 text-sm text-foreground/80">{person.summary}</p> : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <a
          href={linkedInSearchUrl(person)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
        >
          Find on LinkedIn
          <ExternalLinkIcon className="size-3" />
        </a>

        <button
          type="button"
          onClick={onSelect}
          disabled={isDisabled}
          className={`btn px-3 py-1.5 text-xs ${isSelected ? "btn-primary" : "btn-secondary"} ${
            isReading || isDrafting ? "disabled:opacity-100" : ""
          }`}
        >
          {isReading ? (
            <>
              <SpinnerIcon className="size-3.5" />
              Reading faculty page…
            </>
          ) : isDrafting ? (
            <>
              <SpinnerIcon className="size-3.5" />
              Drafting…
            </>
          ) : isSelected ? (
            <>
              <CheckIcon className="size-3.5" />
              Draft again
            </>
          ) : (
            "Draft email"
          )}
        </button>
      </div>
    </li>
  );
}
