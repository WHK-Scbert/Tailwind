import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card p-6">
      <p className="font-medium">That ticker is not in your portfolio.</p>
      <Link href="/" className="mt-2 inline-block text-sm">
        Back to the portfolio
      </Link>
    </div>
  );
}
