import { useId } from 'react';
import { formatLimit, limitBytes, type SizeLimitChoice } from '../lib/sizeLimit';
import { OptionGroup } from './OptionGroup';

interface Preset {
  /** Bytes, or null for "No limit". */
  bytes: number | null;
  description?: string;
}

interface Props {
  label: string;
  presets: Preset[];
  value: SizeLimitChoice;
  onChange(value: SizeLimitChoice): void;
}

export function SizeLimitField({ label, presets, value, onChange }: Props) {
  const inputId = useId();
  const invalid = value.preset === 'custom' && limitBytes(value) === undefined;
  const options = [
    ...presets.map((p) => ({
      value: p.bytes === null ? 'none' : String(p.bytes),
      label: p.bytes === null ? 'No limit' : formatLimit(p.bytes),
      description: p.description,
    })),
    { value: 'custom', label: 'Custom', description: 'Type your own limit' },
  ];

  return (
    <div className="space-y-2">
      <OptionGroup label={label} value={value.preset} options={options} onChange={(preset) => onChange({ ...value, preset })} />
      {value.preset === 'custom' && (
        <div className="space-y-1">
          <label htmlFor={inputId} className="flex items-center gap-2 text-sm font-medium">
            Maximum size
            <input
              id={inputId}
              type="text"
              inputMode="decimal"
              value={value.custom}
              aria-invalid={invalid}
              onChange={(event) => onChange({ ...value, custom: event.target.value })}
              className="min-h-11 w-24 rounded-xl border border-slate-300 bg-white px-3 aria-invalid:border-red-500 dark:border-slate-700 dark:bg-slate-900"
            />
            MB
          </label>
          {invalid && <p className="text-sm text-red-600 dark:text-red-400">Enter a size of at least 0.01 MB, for example 0.5 or 3.</p>}
        </div>
      )}
    </div>
  );
}
