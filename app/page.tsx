import EmailComposer from "./email-composer";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10 md:px-10 md:py-12 xl:max-w-6xl">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-accent">Compose email</h1>
        <p className="mt-1.5 text-sm text-foreground/60">
          Describe who you&apos;re reaching out to, generate a tailored draft, then review
          and send it.
        </p>
      </header>

      <EmailComposer />
    </main>
  );
}
