import EmailComposer from "../email-composer";

// On wide screens the page is exactly the window's height and the composer's
// box fills what's left under the heading, so everything fits without
// scrolling. Below the minimum height (short windows) it scrolls instead of
// squeezing the chat.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col px-6 py-10 md:px-10 md:py-12 xl:h-dvh xl:min-h-[44rem] xl:max-w-6xl xl:pb-8">
      <header className="shrink-0">
        <h1 className="text-2xl font-semibold tracking-tight text-accent">Compose email</h1>
        <p className="mt-1.5 text-sm text-foreground/60">
          Chat about who you want to meet, pick someone from the results, then review and send.
        </p>
      </header>

      <EmailComposer />
    </main>
  );
}
