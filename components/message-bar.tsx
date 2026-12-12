"use client";

// The bar that floats at the bottom of the screen with short messages, like
// "Email sent." or "Removed Jordan Lee." with an Undo button. Pages in the
// (app) group show one with useMessageBar(). Only the newest message shows,
// and switching pages closes it.
//
// Messages go away after 8 seconds; while the mouse is over the bar or it has
// focus, it waits, and the 8 seconds start over after. Errors are red and stay
// until they're closed, so they can't be missed.
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { AlertCircleIcon, XIcon } from "./icons";

const MESSAGE_MS = 8000;

// A button in the bar, like Undo. Clicking it doesn't close the bar; the
// action decides whether to.
type BarAction = { label: string; onClick: () => void };

type BarMessage = { id: string; text: string; isError: boolean; action?: BarAction };

type MessageBarControls = {
  showMessage: (text: string, action?: BarAction) => void;
  showError: (text: string) => void;
  // Closes whatever is showing.
  hideMessage: () => void;
  // Closes the bar only if it's showing an error. For when the student tries
  // again or changes what caused it, so a fixed error doesn't stay up.
  hideError: () => void;
};

const MessageBarContext = createContext<MessageBarControls | null>(null);

export function MessageBarProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<BarMessage | null>(null);
  const pathname = usePathname();
  const [messagePathname, setMessagePathname] = useState(pathname);

  // Switching pages closes the bar. Updating state while rendering is how
  // React suggests resetting state when a value like this changes.
  if (pathname !== messagePathname) {
    setMessagePathname(pathname);
    setMessage(null);
  }

  const controls = useMemo<MessageBarControls>(
    () => ({
      showMessage: (text, action) =>
        setMessage({ id: crypto.randomUUID(), text, isError: false, action }),
      showError: (text) => setMessage({ id: crypto.randomUUID(), text, isError: true }),
      hideMessage: () => setMessage(null),
      hideError: () => setMessage((current) => (current?.isError ? null : current)),
    }),
    [],
  );

  return (
    <MessageBarContext value={controls}>
      {children}
      {message ? (
        // A new key restarts the countdown for each new message.
        <MessageBar key={message.id} message={message} onDismiss={controls.hideMessage} />
      ) : null}
    </MessageBarContext>
  );
}

export function useMessageBar(): MessageBarControls {
  const controls = useContext(MessageBarContext);
  if (!controls) {
    throw new Error("useMessageBar must be used inside MessageBarProvider.");
  }
  return controls;
}

// Centered over the page, beside the sidebar on wide screens. Long messages
// wrap instead of stretching across the screen.
function MessageBar({ message, onDismiss }: { message: BarMessage; onDismiss: () => void }) {
  const { text, isError, action } = message;
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isPaused = isHovered || hasFocus;
  // Reads the latest onDismiss without restarting the countdown on every render.
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (isError || isPaused) return;
    const timer = setTimeout(() => dismiss(), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [isError, isPaused]);

  return (
    <div
      role={isError ? "alert" : "status"}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHasFocus(false);
      }}
      // The page's background color underneath keeps the red tint of errors
      // from being see-through.
      className="fixed bottom-6 left-1/2 z-20 w-max max-w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg bg-background text-sm shadow-lg shadow-black/40 light:shadow-black/10 transition-[opacity,translate] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none md:left-[calc(50%+7.5rem)] md:max-w-[min(32rem,calc(100vw-17rem))]"
    >
      <div
        className={`flex items-center gap-1 rounded-lg border py-1.5 pr-1.5 pl-4 ${
          isError ? "border-danger/30 bg-danger/10 text-danger" : "border-foreground/15"
        }`}
      >
        {isError ? <AlertCircleIcon className="mt-1.5 mr-1.5 size-4 shrink-0 self-start" /> : null}
        {/* Wraps anywhere, so long file names stay readable. */}
        <p className="min-w-0 py-1 pr-2 wrap-anywhere">{text}</p>
        {action ? (
          <button
            type="button"
            onClick={action.onClick}
            className="shrink-0 rounded-md px-2.5 py-1 font-medium text-accent transition-colors hover:bg-accent/10 focus-visible:bg-accent/10 focus-visible:outline-none"
          >
            {action.label}
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-foreground/50 transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:bg-foreground/10 focus-visible:text-foreground focus-visible:outline-none"
        >
          <XIcon className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
