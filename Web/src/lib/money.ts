/**
 * All money is stored and calculated as integer paise (₹1 = 100 paise)
 * so that sums never suffer from floating-point error.
 */

export const MAX_AMOUNT_PAISE = 10_000_000_00; // ₹1 crore per expense / payment

const fmt0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format paise as rupees: whole amounts without decimals (₹467), others with two (₹33.34). */
export function formatINR(paise: number): string {
  const v = paise / 100;
  return paise % 100 === 0 ? fmt0.format(v) : fmt2.format(v);
}

/** Compact rupees for chart axes: ₹0, ₹950, ₹1.2K, ₹3.4L. */
export function formatINRCompact(paise: number): string {
  const r = paise / 100;
  const a = Math.abs(r);
  if (a >= 1_00_000) return `₹${trim(r / 1_00_000)}L`;
  if (a >= 1_000) return `₹${trim(r / 1_000)}K`;
  return `₹${Math.round(r)}`;
}
function trim(n: number): string {
  return n.toFixed(1).replace(/\.0$/, '');
}

/** Plain decimal string of paise, e.g. 3334 -> "33.34", 500 -> "5". Used to prefill inputs and in CSV. */
export function paiseToInput(paise: number): string {
  const neg = paise < 0;
  const a = Math.abs(paise);
  const r = Math.floor(a / 100);
  const p = a % 100;
  const s = p === 0 ? String(r) : `${r}.${String(p).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/** Fixed two-decimal string, for CSV. */
export function paiseToFixed(paise: number): string {
  const neg = paise < 0;
  const a = Math.abs(paise);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/**
 * Parse a user-typed rupee amount into integer paise without using floats.
 * Accepts "100", "100.5", "1,234.56", "₹ 99". Returns null if invalid (incl. >2 decimals).
 */
export function parseRupees(input: string): number | null {
  const s = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const paise = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(paise)) return null;
  return paise;
}

/**
 * Parse a percentage with up to 2 decimals into basis points (1% = 100 bp).
 * "33.33" -> 3333. Returns null if invalid.
 */
export function parsePercent(input: string): number | null {
  const s = input.replace(/[%\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

export function bpToInput(bp: number): string {
  const w = Math.floor(bp / 100);
  const f = bp % 100;
  return f === 0 ? String(w) : `${w}.${String(f).padStart(2, '0').replace(/0$/, '')}`;
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
