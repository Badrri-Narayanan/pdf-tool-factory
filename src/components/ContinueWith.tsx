import { ArrowRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { nextTools } from '../app/tools';
import { handOff } from '../lib/handoff';

/** "Continue with…" buttons that open the result in another tool, without downloading it first. */
export function ContinueWith({ files }: { files: File[] }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tools = nextTools(files, pathname);
  if (tools.length === 0) return null;

  return (
    <nav aria-label="Continue with another tool" className="space-y-2 border-t border-emerald-200 pt-4 dark:border-emerald-900">
      <p className="text-sm font-semibold">Continue with</p>
      <ul className="flex flex-wrap gap-2">
        {tools.map(({ path, next, icon: Icon }) => (
          <li key={path}>
            <button
              type="button"
              onClick={() => {
                handOff(path, files);
                navigate(path);
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
            >
              <Icon aria-hidden className="size-4 text-blue-600" /> {next}
              <ArrowRight aria-hidden className="size-3.5 text-slate-400" />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
