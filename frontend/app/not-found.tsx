import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-slate-600">The page you asked for does not exist.</p>
      <Link href="/" className="underline">
        Back to the home page
      </Link>
    </div>
  );
}
