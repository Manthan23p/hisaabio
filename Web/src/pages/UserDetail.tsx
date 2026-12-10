import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, CircleAlert, CircleCheck, HandCoins, Pencil, PieChart, Receipt, Scale, Trash2, Wallet } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useDialog } from '../hooks/useDialog';
import { useConfirm, useToast } from '../components/feedback';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { BarChart } from '../components/BarChart';
import { Modal } from '../components/Modal';
import { PaymentDialog, type PaymentDialogInit } from '../components/PaymentDialog';
import { PeriodPicker, type PeriodValue } from '../components/PeriodPicker';
import { Pager, scrollToList, usePaged } from '../components/Pager';
import { ExpenseIcon } from '../components/ExpenseItem';
import { Avatar, Button, EmptyState, Field, Money, PageSkeleton, Segmented } from '../components/ui';
import { AppError, deleteUser, DuplicateUserError, renameUser } from '../db/repo';
import { obligationsFor, type Debt } from '../lib/balances';
import { useDebts } from '../hooks/useSettlementPlan';
import { describePeriod, formatTime, inPeriod, lastMonths, lastWeeks, relativeDay, resolvePeriod } from '../lib/dates';
import { formatINR, sum } from '../lib/money';
import { goBack } from '../lib/nav';
import { MAX_NAME_LENGTH } from '../lib/names';
import type { User } from '../lib/types';

export default function UserDetailPage() {
  const { id } = useParams();
  const { loading, userMap } = useData();
  if (loading) return <PageSkeleton variant="list" />;
  const user = id ? userMap.get(id) : undefined;
  if (!user) {
    return (
      <div className="page">
        <div className="card">
          <EmptyState icon={<CircleAlert size={30} />} title="Person not found" actions={<Link className="btn btn-primary" to="/users">Back to people</Link>}>
            They may have been deleted.
          </EmptyState>
        </div>
      </div>
    );
  }
  return <UserDetail key={user.id} user={user} />;
}

type TimelineItem =
  | { kind: 'expense'; sortKey: string; id: string; date: string; time: string; title: string; amount: number; paid: number; share: number }
  | { kind: 'payment'; sortKey: string; id: string; date: string; time: string; other: string; amount: number; dir: 'out' | 'in'; void: boolean };

function UserDetail({ user }: { user: User }) {
  const { expenses, settlements, ledger, userMap } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [pv, setPv] = useState<PeriodValue>({ key: 'month', from: '', to: '' });
  const [chartMode, setChartMode] = useState<'week' | 'month'>('week');
  const pay = useDialog<PaymentDialogInit>();
  const rename = useDialog<true>();
  const period = resolvePeriod(pv.key, pv);
  const name = (uid: string) => userMap.get(uid)?.name ?? 'Unknown';

  const mine = useMemo(() => expenses.filter((e) => e.payerId === user.id || e.participantIds.includes(user.id)), [expenses, user.id]);
  const shareOf = (e: (typeof expenses)[number]) => e.shares.find((s) => s.userId === user.id)?.amount ?? 0;

  const p = useMemo(() => {
    const inP = mine.filter((e) => inPeriod(e.date, period));
    const paid = sum(inP.filter((e) => e.payerId === user.id).map((e) => e.amount));
    const share = sum(inP.map(shareOf));
    return { count: inP.length, paid, share };
  }, [mine, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const { debts } = useDebts();
  const ob = obligationsFor(debts, user.id);
  const t = ledger.totals.get(user.id);

  const chartRows = useMemo(() => {
    const buckets = chartMode === 'week' ? lastWeeks(8) : lastMonths(6);
    return buckets.map((b) => ({
      key: b.key,
      label: b.label,
      longLabel: b.longLabel,
      values: [sum(mine.filter((e) => e.date >= b.from && e.date <= b.to).map(shareOf))],
    }));
  }, [mine, chartMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const timeline = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];
    for (const e of mine) {
      if (!inPeriod(e.date, period)) continue;
      items.push({ kind: 'expense', sortKey: `${e.date}${e.time}${e.createdAt}`, id: e.id, date: e.date, time: e.time, title: e.title, amount: e.amount, paid: e.payerId === user.id ? e.amount : 0, share: shareOf(e) });
    }
    for (const s of settlements) {
      if ((s.fromId !== user.id && s.toId !== user.id) || !inPeriod(s.date, period)) continue;
      const out = s.fromId === user.id;
      items.push({ kind: 'payment', sortKey: `${s.date}${s.time}${s.createdAt}`, id: s.id, date: s.date, time: s.time, other: out ? s.toId : s.fromId, amount: s.amount, dir: out ? 'out' : 'in', void: s.status === 'void' });
    }
    return items.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [mine, settlements, user.id, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const paged = usePaged(timeline, 10, `${period.from}-${period.to}`);
  const historyTop = useRef<HTMLElement>(null);

  async function onDelete() {
    const ok = await confirm({ title: `Delete ${user.name}?`, message: 'They are not in any expense or payment, so nothing else changes.', confirmLabel: 'Yes, delete', tone: 'danger' });
    if (!ok) return;
    try {
      await deleteUser(user.id);
      toast.success(`${user.name} deleted.`);
      navigate('/users', { replace: true });
    } catch (e) {
      toast.error(e instanceof AppError ? e.message : 'Could not delete this person.');
    }
  }

  const markPaid = (d: Debt) => pay.show({ kind: 'create', fromId: d.from, toId: d.to, amount: d.amount, suggested: true });
  const isUnused = mine.length === 0 && !settlements.some((s) => s.fromId === user.id || s.toId === user.id);
  const net = t?.net ?? 0;

  return (
    <div className="page">
      <button type="button" className="back-link link-btn" style={{ color: 'var(--text-3)' }} onClick={() => goBack(navigate, '/users')}>
        <ArrowLeft size={16} /> Back
      </button>

      <div className="page-head">
        <div className="profile-head">
          <Avatar user={user} size="xl" />
          <div>
            <h1 style={{ overflowWrap: 'anywhere' }}>{user.name}</h1>
            <div className="row wrap mt-1" style={{ gap: 6 }}>
              {user.isDefault && <span className="badge brand">You</span>}
              <span className="badge">{mine.length} expenses</span>
            </div>
          </div>
        </div>
        <div className="page-actions">
          <Button variant="ghost" icon={<Pencil size={16} />} onClick={() => rename.show(true)}>
            Change name
          </Button>
          {!user.isDefault && isUnused && (
            <Button variant="danger-soft" icon={<Trash2 size={16} />} onClick={onDelete}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {/* All-time balance */}
      <div className="grid grid-stats stagger">
        <div className={`card stat ${net > 0 ? 'tone-pos' : net < 0 ? 'tone-neg' : ''}`}>
          <div className="label">
            <span className="icon">
              <Scale size={16} />
            </span>
            Balance
          </div>
          <div className="value">
            <AnimatedNumber value={net} format={(n) => (n > 0 ? `+${formatINR(n)}` : n < 0 ? `−${formatINR(-n)}` : formatINR(0))} />
          </div>
          <div className="hint">all time</div>
        </div>
        <div className="card stat tone-neg">
          <div className="label">
            <span className="icon">
              <ArrowUpRight size={16} />
            </span>
            Needs to pay
          </div>
          <div className="value">
            <AnimatedNumber value={ob.payTotal} format={formatINR} />
          </div>
          <div className="hint">not paid yet</div>
        </div>
        <div className="card stat tone-pos">
          <div className="label">
            <span className="icon">
              <ArrowDownLeft size={16} />
            </span>
            Will get
          </div>
          <div className="value">
            <AnimatedNumber value={ob.receiveTotal} format={formatINR} />
          </div>
          <div className="hint">not paid yet</div>
        </div>
        <div className="card stat">
          <div className="label">
            <span className="icon">
              <CircleCheck size={16} />
            </span>
            Paid back
          </div>
          <div className="value">
            <AnimatedNumber value={(t?.settledPaid ?? 0) + (t?.settledReceived ?? 0)} format={formatINR} />
          </div>
          <div className="hint">
            gave {formatINR(t?.settledPaid ?? 0)} · got {formatINR(t?.settledReceived ?? 0)}
          </div>
        </div>
      </div>

      {(ob.pay.length > 0 || ob.receive.length > 0) && (
        <div className="grid grid-2 section">
          {[
            { title: `${user.isDefault ? 'You need to pay' : `${user.name} needs to pay`}`, list: ob.pay, kind: 'pay' as const },
            { title: `${user.isDefault ? 'You will get' : `${user.name} will get`}`, list: ob.receive, kind: 'receive' as const },
          ].map((g) => (
            <section key={g.kind}>
              <div className="section-head">
                <h2>{g.title}</h2>
                <span className="sub">{formatINR(sum(g.list.map((d) => d.amount)))}</span>
              </div>
              {g.list.length ? (
                <div className="debt-list list-anim">
                  {g.list.map((d) => (
                    <div key={`${d.from}-${d.to}`} className={`debt ${g.kind}`}>
                      <div className="flow">
                        <Avatar user={userMap.get(g.kind === 'pay' ? d.to : d.from)} />
                        <div className="names">
                          <div className="who">{g.kind === 'pay' ? `pay ${name(d.to)}` : `from ${name(d.from)}`}</div>
                          <span className="badge dashed">Not paid yet</span>
                        </div>
                      </div>
                      <div className="debt-actions">
                        <span className="amount">{formatINR(d.amount)}</span>
                        <Button size="sm" variant="success" icon={<CircleCheck size={16} />} onClick={() => markPaid(d)}>
                          Mark as paid
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="settled-all">
                  <CircleCheck size={20} /> Nothing here.
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Period summary */}
      <div className="section-head section">
        <h2>Spending summary</h2>
        <PeriodPicker value={pv} onChange={setPv} id="user-period" />
      </div>
      <div className="grid grid-stats stagger" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))' }}>
        <div className="card stat tone-brand">
          <div className="label">
            <span className="icon">
              <Wallet size={16} />
            </span>
            Paid
          </div>
          <div className="value">
            <AnimatedNumber value={p.paid} format={formatINR} />
          </div>
          <div className="hint">{describePeriod(period)}</div>
        </div>
        <div className="card stat tone-brand">
          <div className="label">
            <span className="icon">
              <PieChart size={16} />
            </span>
            Own part
          </div>
          <div className="value">
            <AnimatedNumber value={p.share} format={formatINR} />
          </div>
          <div className="hint">{p.count} expenses</div>
        </div>
        <div className="card stat">
          <div className="label">
            <span className="icon">
              <Scale size={16} />
            </span>
            Paid minus part
          </div>
          <div className="value">
            <Money paise={p.paid - p.share} signed />
          </div>
          <div className="hint">for these dates</div>
        </div>
      </div>

      <section className="card pad-lg section">
        <div className="card-title">
          <div>
            <h2>{user.isDefault ? 'Your' : `${user.name}’s`} spending over time</h2>
            <div className="sub">{chartMode === 'week' ? 'Weekly, last 8 weeks' : 'Monthly, last 6 months'}</div>
          </div>
          <Segmented
            label="Summary period"
            value={chartMode}
            onChange={setChartMode}
            options={[
              { value: 'week', label: 'Weekly' },
              { value: 'month', label: 'Monthly' },
            ]}
          />
        </div>
        <BarChart key={chartMode} title={`${user.name}'s part of expenses`} rows={chartRows} series={[{ name: 'Own part', color: 'var(--series-1)' }]} height={200} />
      </section>

      <section className="section" ref={historyTop}>
        <div className="section-head">
          <h2>History</h2>
          <span className="sub">
            {timeline.length} item{timeline.length === 1 ? '' : 's'} · {describePeriod(period)}
          </span>
        </div>
        <div className="card flush">
          {timeline.length === 0 ? (
            <EmptyState icon={<Receipt size={30} />} title="Nothing for these dates">
              Try “All time”.
            </EmptyState>
          ) : (
            <div className="list list-anim" key={paged.page}>
              {paged.items.map((it) =>
                it.kind === 'expense' ? (
                  <Link key={`e${it.id}`} to={`/expenses/${it.id}`} className="list-item">
                    <ExpenseIcon title={it.title} />
                    <div className="grow">
                      <div className="title">{it.title}</div>
                      <div className="meta">
                        {relativeDay(it.date)}
                        {it.time && ` · ${formatTime(it.time)}`} · {it.paid ? `Paid ${formatINR(it.paid)}` : 'Did not pay'} · total {formatINR(it.amount)}
                      </div>
                    </div>
                    <div className="right">
                      <div className="amount">{formatINR(it.share)}</div>
                      <div className="tiny muted">{it.share ? 'own part' : 'not in it'}</div>
                    </div>
                  </Link>
                ) : (
                  <Link key={`p${it.id}`} to="/settlements" className={`list-item ${it.void ? 'voided' : ''}`}>
                    <span className="cat-icon" style={{ background: it.dir === 'out' ? 'var(--neg-soft)' : 'var(--pos-soft)', color: it.dir === 'out' ? 'var(--neg)' : 'var(--pos)' }}>
                      <HandCoins size={19} />
                    </span>
                    <div className="grow">
                      <div className="title">
                        {it.dir === 'out' ? `Gave money to ${name(it.other)}` : `Got money from ${name(it.other)}`}
                      </div>
                      <div className="meta">
                        {relativeDay(it.date)}
                        {it.time && ` · ${formatTime(it.time)}`} · {it.void ? 'Cancelled payment' : 'Payment'}
                      </div>
                    </div>
                    <div className="right">
                      <div className={`amount ${it.void ? '' : it.dir === 'out' ? 'amt-neg' : 'amt-pos'}`}>
                        {it.dir === 'out' ? '−' : '+'}
                        {formatINR(it.amount)}
                      </div>
                      <div className="tiny muted row" style={{ gap: 3, justifyContent: 'flex-end' }}>
                        payment <ArrowRight size={11} />
                      </div>
                    </div>
                  </Link>
                ),
              )}
            </div>
          )}
          <Pager
            page={paged.page}
            pages={paged.pages}
            onChange={(p) => {
              paged.setPage(p);
              scrollToList(historyTop.current);
            }}
          />
        </div>
      </section>

      <PaymentDialog key={pay.key} open={pay.open} init={pay.data} onClose={pay.hide} />
      <RenameDialog key={`r${rename.key}`} open={rename.open} user={user} onClose={rename.hide} />
    </div>
  );
}

function RenameDialog({ open, user, onClose }: { open: boolean; user: User; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [value, setValue] = useState(user.name);
  const [error, setError] = useState<string | null>(null);
  const [dupe, setDupe] = useState<User | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setDupe(null);
    setSaving(true);
    try {
      await renameUser(user.id, value);
      toast.success('Name changed everywhere.');
      onClose();
    } catch (err) {
      if (err instanceof DuplicateUserError) setDupe(err.existing);
      else setError(err instanceof AppError ? err.message : 'Could not rename.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      locked={saving}
      title="Change name"
      subtitle="Only the name changes. All their expenses and payments stay the same."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => save()} loading={saving} disabled={!value.trim()}>
            Save name
          </Button>
        </>
      }
    >
      <form onSubmit={save}>
        <Field label="Name" htmlFor="rename-input" error={error}>
          <input id="rename-input" className="input" value={value} maxLength={MAX_NAME_LENGTH} onChange={(e) => setValue(e.target.value)} data-autofocus />
        </Field>
        {dupe && (
          <div className="callout warn mt-2" style={{ padding: '10px 14px' }}>
            <CircleAlert size={18} />
            <div>
              <b>{dupe.name}</b> is already added.
              <div className="actions">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    onClose();
                    navigate(`/users/${dupe.id}`);
                  }}
                >
                  Open {dupe.name}
                </Button>
              </div>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
