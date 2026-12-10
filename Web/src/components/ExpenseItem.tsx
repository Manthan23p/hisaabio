import { Link } from 'react-router-dom';
import {
  BookOpen,
  Bus,
  Coffee,
  Dumbbell,
  Film,
  Fuel,
  Gift,
  House,
  Pill,
  Plane,
  Receipt,
  Shirt,
  ShoppingCart,
  Utensils,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useData } from '../hooks/useData';
import { formatDate, formatTime, relativeDay } from '../lib/dates';
import { formatINR } from '../lib/money';
import type { Expense } from '../lib/types';
import { AvatarStack } from './ui';

const RULES: [RegExp, LucideIcon, string][] = [
  [/food|dinner|lunch|breakfast|pizza|biryani|swiggy|zomato|meal|mess|snack|maggi|restaurant/i, Utensils, '#f97316'],
  [/grocer|vegetable|milk|bread|egg|kirana|mart|blinkit|zepto|bigbasket/i, ShoppingCart, '#16a34a'],
  [/electric|power|light bill|current/i, Zap, '#eab308'],
  [/wifi|internet|broadband|recharge|data/i, Wifi, '#0ea5e9'],
  [/rent|room|hostel|pg|maintenance|house/i, House, '#8b5cf6'],
  [/uber|ola|auto|cab|bus|metro|train|rapido|travel|ticket/i, Bus, '#06b6d4'],
  [/flight|trip|holiday|goa|tour/i, Plane, '#3b82f6'],
  [/petrol|fuel|diesel/i, Fuel, '#ef4444'],
  [/movie|netflix|prime|hotstar|spotify|party|game/i, Film, '#ec4899'],
  [/tea|coffee|chai|juice/i, Coffee, '#a16207'],
  [/medic|pharma|doctor|pill/i, Pill, '#14b8a6'],
  [/laundry|cloth|shirt|wash/i, Shirt, '#6366f1'],
  [/book|notes|xerox|print|stationery/i, BookOpen, '#0891b2'],
  [/gym|sport|cricket|football/i, Dumbbell, '#64748b'],
  [/gift|birthday|cake/i, Gift, '#db2777'],
];

export function ExpenseIcon({ title, size = 40 }: { title: string; size?: number }) {
  const hit = RULES.find(([re]) => re.test(title));
  const Icon = hit?.[1] ?? Receipt;
  const color = hit?.[2] ?? '#6366f1';
  return (
    <span className="cat-icon" style={{ width: size, height: size, background: `color-mix(in srgb, ${color} 14%, transparent)`, color }} aria-hidden>
      <Icon size={Math.round(size * 0.48)} />
    </span>
  );
}

const METHOD = { equal: 'Equal', custom: 'By amount', percentage: 'By %' } as const;

/** Expense as a list row (mobile + compact lists). Optionally highlights one user's share. */
export function ExpenseRow({ e, focusUserId, showDate = true }: { e: Expense; focusUserId?: string; showDate?: boolean }) {
  const { userMap } = useData();
  const payer = userMap.get(e.payerId);
  const myShare = focusUserId ? e.shares.find((s) => s.userId === focusUserId)?.amount : undefined;
  return (
    <Link to={`/expenses/${e.id}`} className="list-item">
      <ExpenseIcon title={e.title} />
      <div className="grow">
        <div className="title">{e.title}</div>
        <div className="meta">
          {showDate && <>{relativeDay(e.date)}{e.time ? ` · ${formatTime(e.time)}` : ''} · </>}
          Paid by <b style={{ color: 'var(--text-2)' }}>{payer?.name ?? 'Unknown'}</b> · {METHOD[e.splitMethod]}
        </div>
      </div>
      <div className="right">
        <div className="amount">{formatINR(e.amount)}</div>
        {myShare !== undefined ? (
          <div className="tiny muted">part {formatINR(myShare)}</div>
        ) : (
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 2 }}>
            <AvatarStack users={e.participantIds.map((id) => userMap.get(id))} max={3} />
          </div>
        )}
      </div>
    </Link>
  );
}

export function methodLabel(m: Expense['splitMethod']) {
  return { equal: 'Split equally', custom: 'Split by amount', percentage: 'Split by %' }[m];
}

export { formatDate };
