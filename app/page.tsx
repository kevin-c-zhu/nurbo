import EmailComposer from "./email-composer";

export default function Home() {
  return (
    <main className="p-10 max-w-3xl">
      <h1 className="text-4xl font-bold">Jetwork.ai</h1>
      <p className="mt-4">
        Network, Jet Speed 🚀
      </p>

      <EmailComposer />
    </main>
  );
}
