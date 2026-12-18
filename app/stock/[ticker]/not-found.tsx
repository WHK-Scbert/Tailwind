import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-10 text-center">
      <p className="serif text-3xl">That ticker is not in your portfolio.</p>
      <Link href="/" className="btn mt-5" style={{ color: "var(--text)" }}>
        Back to the portfolio
      </Link>
    </div>
  );
}
