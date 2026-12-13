import type { ReactNode } from 'react';

interface Props {
  title: string;
  description: string;
  checked: boolean;
  onChange(checked: boolean): void;
  children: ReactNode;
}

/** A switchable group of options: the options show only while it is turned on. */
export function ToggleSection({ title, description, checked, onChange, children }: Props) {
  return (
    <section className={`space-y-4 rounded-2xl border p-4 ${checked ? 'border-blue-300 dark:border-blue-800' : 'border-slate-200 dark:border-slate-800'}`}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-5 accent-blue-600" />
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-slate-600 dark:text-slate-400">{description}</span>
        </span>
      </label>
      {checked && children}
    </section>
  );
}
