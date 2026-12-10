import { CalendarDays } from 'lucide-react';
import { PERIOD_LABELS, type PeriodKey } from '../lib/dates';

export interface PeriodValue {
  key: PeriodKey;
  from: string;
  to: string;
}

const KEYS: PeriodKey[] = ['all', 'today', 'week', 'month', 'lastMonth', 'year', 'custom'];

export function PeriodPicker({ value, onChange, exclude = [], id = 'period' }: { value: PeriodValue; onChange: (v: PeriodValue) => void; exclude?: PeriodKey[]; id?: string }) {
  return (
    <div className="period-picker">
      <label htmlFor={id} className="sr-only">
        Period
      </label>
      <div className="search" style={{ flex: '0 1 190px' }}>
        <CalendarDays size={17} />
        <select id={id} className="select" style={{ paddingLeft: 38 }} value={value.key} onChange={(e) => onChange({ ...value, key: e.target.value as PeriodKey })}>
          {KEYS.filter((k) => !exclude.includes(k)).map((k) => (
            <option key={k} value={k}>
              {PERIOD_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
      {value.key === 'custom' && (
        <div className="custom">
          <input type="date" className="input" aria-label="From date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
          <span className="muted">to</span>
          <input type="date" className="input" aria-label="To date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
        </div>
      )}
    </div>
  );
}
