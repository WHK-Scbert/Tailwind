import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { d } = await getI18n();
  return (
    <div className="card mx-auto mt-10 max-w-lg p-10 text-center">
      <h1 className="serif text-4xl">{d.errors.notFoundTitle}</h1>
      <p className="mt-1 text-sm text-fg2">{d.errors.notFoundBody}</p>
      <Link href="/" className="btn mt-5" style={{ color: "var(--text)" }}>
        {d.errors.backHome}
      </Link>
    </div>
  );
}
