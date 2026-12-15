import EmailComposer from "../../email-composer";

// The Email page, at /email. Signed-in students who open the home page (/) are
// sent here.
//
// On wide screens the page is exactly the window's height and the composer's
// box fills what's left under the heading, so everything fits without
// scrolling. Below the minimum height (short windows) it scrolls instead of
// squeezing the chat.
export default function EmailPage() {
  return (
    <main className="page flex flex-col xl:h-dvh xl:min-h-[44rem] xl:pb-8">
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
