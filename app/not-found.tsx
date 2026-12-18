import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card p-6">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-fg2">That page does not exist.</p>
      <Link href="/" className="mt-2 inline-block text-sm">
        Back to the portfolio
      </Link>
    </div>
  );
}
