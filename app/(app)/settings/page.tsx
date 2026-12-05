// How the student wants Jetwork to work for them. Details about who they are
// belong on the Profile page instead, so it has room to grow.
export default function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10 md:px-10 md:py-12">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-accent">Settings</h1>
        <p className="mt-1.5 text-sm text-foreground/60">
          Adjust how Jetwork works for you.
        </p>
      </header>
    </main>
  );
}
