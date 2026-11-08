"use client";

// The people finder is a chat: the student describes who they want to reach,
// /api/find-people searches the web, and each result can be picked to fill in
// the professional's details and draft an email.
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
  AlertCircleIcon,
  CheckIcon,
  ExternalLinkIcon,
  GraduationCapIcon,
  MapPinIcon,
  SendIcon,
  SpinnerIcon,
} from "../components/icons";

type Message =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      people: Person[];
    };

const EXAMPLE_PROMPTS = [
  "Goldman Sachs TMT bankers who went to my school",
  "Professors at my school researching human-computer interaction",
  "Product managers at Stripe who studied computer science",
];

const FIND_MORE_PROMPT =
  "Find more people who match, different from the ones you already suggested.";

const MAX_TURNS = 12;

type PeopleFinderProps = {
  aboutYou: string;
  isDrafting: boolean;
  onSelect: (person: Person, faculty: FacultyDetails | null) => Promise<void>;
};

function readError(data: unknown, fallback: string): string {
  return isRecord(data) && typeof data.error === "string" ? data.error : fallback;
}

// Assistant turns are sent back with the names already suggested, so Gemini can
// handle follow-ups like "find more" without repeating anyone.
function toChatTurn(message: Message): ChatTurn {
  if (message.role === "user" || message.people.length === 0) {
    return { role: message.role, text: message.text };
  }

  const suggested = message.people
    .map((person) => `${person.name} (${[person.title, person.organization].filter(Boolean).join(", ")})`)
    .join("; ");
  return { role: "assistant", text: `${message.text}\n\nPeople suggested: ${suggested}` };
}

export default function PeopleFinder({ aboutYou, isDrafting, onSelect }: PeopleFinderProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLLIElement>(null);

  // Keep the newest activity in view: the top of a new reply (so its first
  // result shows), or the bottom of the log while waiting.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;

    const last = messages.at(-1);
    const top =
      last?.role === "assistant" && lastMessageRef.current
        ? lastMessageRef.current.offsetTop - 8
        : log.scrollHeight;
    log.scrollTo({ top, behavior: "smooth" });
  }, [messages, isSearching]);

  async function search(text: string) {
    const query = text.trim();
    if (!query || isSearching) return;

    const previousMessages = messages;
    const nextMessages: Message[] = [...messages, { role: "user", text: query }];
    setMessages(nextMessages);
    setInput("");
    setErrorMessage("");
    setNotice("");
    setIsSearching(true);

    try {
      const response = await fetch("/api/find-people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aboutYou,
          messages: nextMessages.slice(-MAX_TURNS).map(toChatTurn),
          excludeNames: messages.flatMap((message) =>
            message.role === "assistant" ? message.people.map((person) => person.name) : [],
          ),
        }),
      });
      const data: unknown = await response.json();

      if (!response.ok || !isFindPeopleResult(data)) {
        // Put the request back so the student can retry without retyping it.
        setMessages(previousMessages);
        setInput(query);
        setErrorMessage(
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
          people: data.people,
        },
      ]);
    } catch {
      setMessages(previousMessages);
      setInput(query);
      setErrorMessage("Could not reach the server. Is npm run dev still running?");
    } finally {
      setIsSearching(false);
    }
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
    setNotice("");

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
          setNotice(
            `${readError(data, `Couldn't read ${person.name}'s faculty page.`)} Drafted from the search results instead.`,
          );
        }
      } catch {
        setNotice(
          `Couldn't read ${person.name}'s faculty page. Drafted from the search results instead.`,
        );
      } finally {
        setReadingId(null);
      }
    }

    await onSelect(person, faculty);
  }

  const lastMessage = messages.at(-1);
  const canFindMore =
    !isSearching && lastMessage?.role === "assistant" && lastMessage.people.length > 0;

  return (
    <div className="mt-4">
      <div
        ref={logRef}
        className="relative max-h-[34rem] min-h-64 overflow-y-auto rounded-lg border border-foreground/10 bg-background p-3"
      >
        <ol className="space-y-4" aria-live="polite">
          <li className="max-w-[95%] rounded-2xl rounded-bl-md border border-foreground/10 bg-foreground/[0.04] px-3.5 py-2.5 text-sm">
            <p>
              Who would you like to reach out to? Describe a company, team, role, field, or
              school, and I&apos;ll search the web for real people.
            </p>
            {messages.length === 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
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
              </div>
            ) : null}
          </li>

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
                <p className="max-w-[95%] rounded-2xl rounded-bl-md border border-foreground/10 bg-foreground/[0.04] px-3.5 py-2.5 text-sm whitespace-pre-wrap">
                  {message.text}
                </p>

                {message.people.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {message.people.map((person) => (
                      <PersonCard
                        key={person.id}
                        person={person}
                        isSelected={selectedId === person.id}
                        isReading={readingId === person.id}
                        isDrafting={isDrafting && selectedId === person.id}
                        isDisabled={Boolean(readingId) || isDrafting}
                        onSelect={() => void selectPerson(person)}
                      />
                    ))}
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

      {notice ? <p className="mt-3 text-sm text-foreground/60">{notice}</p> : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-3 flex gap-2.5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-400"
        >
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
          <p>{errorMessage}</p>
        </div>
      ) : null}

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
          placeholder="Example: Goldman Sachs TMT bankers who went to Vanderbilt"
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

// Opens a LinkedIn people search in the student's own browser. Jetwork itself
// never contacts LinkedIn.
function linkedInSearchUrl(person: Person): string {
  const company = person.organization.split(",")[0].trim();
  const keywords = [person.name, company].filter(Boolean).join(" ");
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

type PersonCardProps = {
  person: Person;
  isSelected: boolean;
  isReading: boolean;
  isDrafting: boolean;
  isDisabled: boolean;
  onSelect: () => void;
};

function PersonCard({
  person,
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
