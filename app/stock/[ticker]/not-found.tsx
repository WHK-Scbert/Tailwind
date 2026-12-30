import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-10 text-center">
      <p className="serif text-3xl">Tailwind doesn&apos;t cover that ticker yet.</p>
      <p className="mt-3 text-sm text-fg2">Signed in, you can add any listed stock or cryptocurrency from the front page.</p>
      <Link href="/" className="btn mt-5" style={{ color: "var(--text)" }}>
        Back to the front page
      </Link>
    </div>
  );
}
