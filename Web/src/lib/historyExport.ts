import type { Expense, Settlement, User } from './types';
import type { Sheet } from './xlsx';

const SPLIT = { equal: 'Equal', custom: 'By amount', percentage: 'By %' } as const;
const rupees = (paise: number) => paise / 100;

/** The two sheets of the History download: "Bills" and "Paybacks". */
export function historySheets(bills: Expense[], paybacks: Settlement[], users: Map<string, User>): Sheet[] {
  const name = (id: string) => users.get(id)?.name ?? 'Unknown';
  return [
    {
      name: 'Bills',
      total: true,
      emptyNote: 'No bills for the chosen filters.',
      columns: [
        { header: 'Date', width: 12 },
        { header: 'Time', width: 8 },
        { header: 'What for', width: 28 },
        { header: 'Notes', width: 26 },
        { header: 'Total', width: 13, money: true },
        { header: 'Who paid', width: 16 },
        { header: 'Split type', width: 12 },
        { header: 'People', width: 30 },
        { header: 'Each person’s part', width: 48 },
      ],
      rows: bills.map((e) => [
        e.date,
        e.time,
        e.title,
        e.notes,
        rupees(e.amount),
        name(e.payerId),
        SPLIT[e.splitMethod],
        e.shares.map((s) => name(s.userId)).join(', '),
        e.shares.map((s) => `${name(s.userId)}: ₹${rupees(s.amount).toFixed(2)}${s.percentBp !== undefined ? ` (${(s.percentBp / 100).toFixed(2).replace(/\.00$/, '')}%)` : ''}`).join('; '),
      ]),
    },
    {
      name: 'Paybacks',
      total: true,
      emptyNote: 'No paybacks for the chosen filters.',
      columns: [
        { header: 'Date', width: 12 },
        { header: 'Time', width: 8 },
        { header: 'Who gave', width: 16 },
        { header: 'Who got', width: 16 },
        { header: 'Amount', width: 13, money: true },
        { header: 'Status', width: 11 },
        { header: 'Note', width: 28 },
      ],
      // Cancelled paybacks are listed for reference but left out of the total.
      rows: paybacks.map((s) => [s.date, s.time, name(s.fromId), name(s.toId), s.status === 'void' ? null : rupees(s.amount), s.status === 'void' ? `Cancelled (₹${rupees(s.amount).toFixed(2)})` : 'Paid', s.note]),
    },
  ];
}

export function historyFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `hisaabio-history-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.xlsx`;
}
