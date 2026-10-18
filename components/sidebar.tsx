import Link from "next/link";

export default function Sidebar() {
  return (
    <aside className="border-b border-gray-200 p-4 md:min-h-screen md:w-56 md:border-b-0 md:border-r">
      <Link href="/" className="text-lg font-bold">
        Jetwork.ai
      </Link>

      <nav aria-label="Main navigation" className="mt-6 flex gap-3 md:flex-col">
        <Link className="rounded px-3 py-2 hover:bg-gray-100" href="/">
          Email
        </Link>
        <Link className="rounded px-3 py-2 hover:bg-gray-100" href="/profile">
          Profile
        </Link>
      </nav>
    </aside>
  );
}