import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-10 text-center">
      <h1 className="serif text-4xl">Page not found</h1>
      <p className="mt-1 text-sm text-fg2">That page does not exist.</p>
      <Link href="/" className="btn mt-5" style={{ color: "var(--text)" }}>
        Back to the portfolio
      </Link>
    </div>
  );
}
