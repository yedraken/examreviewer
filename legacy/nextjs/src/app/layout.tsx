import type { Metadata } from 'next';
import Link from 'next/link';
import 'katex/dist/katex.min.css';
import './globals.css';

export const metadata: Metadata = { title: 'Exam Deep Review' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <nav className="flex items-center gap-4 border-b border-zinc-200 bg-white px-6 py-3 text-sm dark:border-zinc-800 dark:bg-zinc-950">
          <Link href="/" className="font-semibold">
            Exam Deep Review
          </Link>
          <Link href="/">Dashboard</Link>
          <Link href="/ingest">Add questions</Link>
          <Link href="/srs">Review queue</Link>
        </nav>
        <main className="mx-auto max-w-7xl p-6">{children}</main>
      </body>
    </html>
  );
}
