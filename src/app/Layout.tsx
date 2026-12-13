import { Link, Outlet } from 'react-router-dom';
import { FileStack } from 'lucide-react';

export const SOURCE_URL = 'https://github.com/Badrri-Narayanan/pdf-tool-factory';

export function Layout() {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-14 max-w-5xl items-center px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <FileStack aria-hidden className="size-5 text-blue-600" />
            PDF Tool Factory
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-28 text-sm text-slate-500 sm:pb-8 dark:text-slate-400">
        Free and open source under the{' '}
        <a href={`${SOURCE_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" className="underline hover:text-blue-600">
          GNU AGPL-3.0
        </a>
        .{' '}
        <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-blue-600">
          Source code
        </a>
      </footer>
    </div>
  );
}
