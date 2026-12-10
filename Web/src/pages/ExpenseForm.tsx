import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CircleAlert, CircleCheck, Equal, IndianRupee, Percent, RotateCcw, Sparkles, UserPlus, Wand2 } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useConfirm, useToast } from '../components/feedback';
import { Avatar, Button, EmptyState, Field, PageSkeleton, Segmented } from '../components/ui';
import { AppError, addUser, DuplicateUserError, saveExpense } from '../db/repo';
import { isValidISODate, nowTime, todayISO } from '../lib/dates';
import { newId } from '../lib/ids';
import { goBack } from '../lib/nav';
import { isNativeApp } from '../lib/platform';
import { bpToInput, formatINR, MAX_AMOUNT_PAISE, paiseToInput, parsePercent, parseRupees, sum } from '../lib/money';
import { checkShares, equalPercents, orderParticipants, splitEqual, splitPercent, type Share, type SplitMethod } from '../lib/split';
import type { Expense, User } from '../lib/types';

interface FormState {
  title: string;
  notes: string;
  amount: string;
  date: string;
  time: string;
  payerId: string;
  participants: string[];
  method: SplitMethod;
  custom: Record<string, string>;
  pct: Record<string, string>;
  /** False while custom/percent values are only auto-filled, so they can follow amount changes. */
  touched: boolean;
}

export default function ExpenseFormPage() {
  const { id } = useParams();
  const { loading, expenses } = useData();
  if (loading) return <PageSkeleton variant="form" />;
  const existing = id ? expenses.find((e) => e.id === id) : undefined;
  if (id && !existing) {
    return (
      <div className="page">
        <div className="card">
          <EmptyState icon={<CircleAlert size={30} />} title="Expense not found" actions={<Link className="btn btn-primary" to="/expenses">Back to expenses</Link>}>
            It may have been deleted.
          </EmptyState>
        </div>
      </div>
    );
  }
  return <ExpenseForm key={id ?? 'new'} existing={existing} />;
}

function fromExpense(e: Expense): FormState {
  return {
    title: e.title,
    notes: e.notes,
    amount: paiseToInput(e.amount),
    date: e.date,
    time: e.time,
    payerId: e.payerId,
    participants: e.shares.map((s) => s.userId),
    method: e.splitMethod,
    custom: Object.fromEntries(e.shares.map((s) => [s.userId, paiseToInput(s.amount)])),
    pct: Object.fromEntries(e.shares.map((s) => [s.userId, bpToInput(s.percentBp ?? 0)])),
    touched: e.splitMethod !== 'equal',
  };
}

function blank(users: User[], youId: string): FormState {
  return {
    title: '',
    notes: '',
    amount: '',
    date: todayISO(),
    time: nowTime(),
    payerId: youId,
    participants: users.map((u) => u.id),
    method: 'equal',
    custom: {},
    pct: {},
    touched: false,
  };
}

function ExpenseForm({ existing }: { existing?: Expense }) {
  const { users, userMap, you } = useData();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const isEdit = !!existing;

  const [initial] = useState<FormState>(() => (existing ? fromExpense(existing) : blank(users, you?.id ?? users[0]?.id ?? '')));
  const [s, setS] = useState<FormState>(initial);
  const [id] = useState(() => existing?.id ?? newId());
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useRef(false);
  const busy = useRef(false);

  const amount = parseRupees(s.amount);
  const total = amount ?? 0;
  // Participants in stable user order, payer first (payer absorbs leftover paise).
  const ordered = useMemo(
    () => orderParticipants(users.filter((u) => s.participants.includes(u.id)).map((u) => u.id), s.payerId),
    [users, s.participants, s.payerId],
  );

  const { shares, badInputs } = useMemo(() => {
    const bad = new Set<string>();
    let out: Share[];
    if (s.method === 'equal') out = splitEqual(total, ordered);
    else if (s.method === 'custom') {
      out = ordered.map((uid) => {
        const raw = (s.custom[uid] ?? '').trim();
        const v = raw === '' ? 0 : parseRupees(raw);
        if (v === null) bad.add(uid);
        return { userId: uid, amount: v ?? 0 };
      });
    } else {
      const parts = ordered.map((uid) => {
        const raw = (s.pct[uid] ?? '').trim();
        const v = raw === '' ? 0 : parsePercent(raw);
        if (v === null || (v ?? 0) > 10000) bad.add(uid);
        return { userId: uid, percentBp: v ?? 0 };
      });
      out = splitPercent(total, parts);
    }
    return { shares: out, badInputs: bad };
  }, [s.method, s.custom, s.pct, ordered, total]);

  const check = checkShares(s.method, total, shares);
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);

  const errors = {
    title: !s.title.trim() ? 'Please write what it was for.' : s.title.trim().length > 80 ? 'Please make it shorter (max 80 letters).' : null,
    amount: s.amount.trim() === '' ? 'Enter the total amount.' : amount === null ? 'Please enter a correct amount, like 120 or 99.50.' : amount <= 0 ? 'Amount must be more than ₹0.' : amount > MAX_AMOUNT_PAISE ? 'Amount is too large (max ₹1 crore).' : null,
    date: !isValidISODate(s.date) ? 'Please pick a date.' : null,
    payer: !userMap.has(s.payerId) ? 'Please choose who paid.' : null,
    participants: ordered.length === 0 ? 'Please choose at least one person.' : null,
    split: badInputs.size ? 'Some parts are not correct numbers.' : amount && amount > 0 && !check.ok ? check.error ?? 'The parts do not match the total.' : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  /* --------------------------------------------- unsaved-changes guard */
  // `saved` also covers "discard": once the user chooses to leave, stop guarding so the
  // router's replay of a Back (POP) navigation can't prompt a second time.
  const prompting = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked' || prompting.current) return;
    prompting.current = true;
    void confirm({
      title: 'Leave without saving?',
      message: 'Your changes to this expense will be lost.',
      confirmLabel: 'Leave',
      cancelLabel: 'Stay',
      tone: 'danger',
    }).then((ok) => {
      prompting.current = false;
      if (ok) {
        saved.current = true;
        blocker.proceed?.();
      } else blocker.reset?.();
    });
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  /* ----------------------------------------------------------- updates */
  const equalCustom = (tot: number, ids: string[]) => Object.fromEntries(splitEqual(tot, ids).map((x) => [x.userId, paiseToInput(x.amount)]));
  const equalPct = (ids: string[]) => {
    const p = equalPercents(ids.length);
    return Object.fromEntries(ids.map((uid, i) => [uid, bpToInput(p[i])]));
  };

  /** Apply a change; untouched auto-filled custom/percent values follow the new amount/participants. */
  function update(patch: Partial<FormState>) {
    setS((prev) => {
      const next = { ...prev, ...patch };
      if (!next.touched && next.method !== 'equal') {
        const ids = orderParticipants(users.filter((u) => next.participants.includes(u.id)).map((u) => u.id), next.payerId);
        if (next.method === 'custom') next.custom = equalCustom(parseRupees(next.amount) ?? 0, ids);
        else next.pct = equalPct(ids);
      }
      return next;
    });
  }

  function setMethod(m: SplitMethod) {
    setS((prev) => {
      const next: FormState = { ...prev, method: m };
      const hasValues = (rec: Record<string, string>) => ordered.some((uid) => (rec[uid] ?? '').trim() !== '');
      if (m === 'custom' && (!prev.touched || !hasValues(prev.custom))) {
        next.custom = equalCustom(total, ordered);
        next.touched = false;
      }
      if (m === 'percentage' && (!prev.touched || !hasValues(prev.pct))) {
        next.pct = equalPct(ordered);
        next.touched = false;
      }
      return next;
    });
  }

  function toggleParticipant(uid: string) {
    update({ participants: s.participants.includes(uid) ? s.participants.filter((x) => x !== uid) : [...s.participants, uid] });
  }

  function adjustManually() {
    setS((prev) => ({ ...prev, method: 'custom', custom: equalCustom(total, ordered), touched: true }));
  }

  function resetEqual() {
    setS((prev) => (prev.method === 'percentage' ? { ...prev, pct: equalPct(ordered), touched: false } : { ...prev, custom: equalCustom(total, ordered), touched: false }));
  }

  function fillRemaining(uid: string) {
    if (s.method === 'custom') {
      const cur = parseRupees(s.custom[uid] || '0') ?? 0;
      const v = Math.max(0, cur + check.remaining);
      setS((p) => ({ ...p, touched: true, custom: { ...p.custom, [uid]: paiseToInput(v) } }));
    } else {
      const cur = parsePercent(s.pct[uid] || '0') ?? 0;
      const v = Math.max(0, cur + (10000 - check.percentTotal));
      setS((p) => ({ ...p, touched: true, pct: { ...p.pct, [uid]: bpToInput(v) } }));
    }
  }

  /* --------------------------------------------------------- quick add */
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [dupe, setDupe] = useState<User | null>(null);
  const [addErr, setAddErr] = useState<string | null>(null);
  async function quickAdd() {
    setDupe(null);
    setAddErr(null);
    try {
      const u = await addUser(newName);
      update({ participants: [...s.participants, u.id] });
      setNewName('');
      setAdding(false);
      toast.success(`${u.name} added.`);
    } catch (e) {
      if (e instanceof DuplicateUserError) setDupe(e.existing);
      else setAddErr(e instanceof AppError ? e.message : 'Could not add person.');
    }
  }
  function pickExisting(u: User) {
    if (!s.participants.includes(u.id)) update({ participants: [...s.participants, u.id] });
    setDupe(null);
    setNewName('');
    setAdding(false);
  }

  /* ------------------------------------------------------------- save */
  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setSubmitted(true);
    if (!valid || amount === null) {
      toast.error('Please fix the boxes marked in red.');
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const res = await saveExpense(
        { id, title: s.title, notes: s.notes, amount, date: s.date, time: s.time, payerId: s.payerId, splitMethod: s.method, shares },
        isEdit ? 'update' : 'create',
      );
      saved.current = true;
      toast.success(isEdit ? 'Saved. All totals updated.' : `Saved "${res.expense.title}" · ${formatINR(res.expense.amount)}`);
      // In the Android app a new expense returns straight to Home; the form entry is replaced
      // so Back doesn't reopen it. Edits (and the web app) still show the saved expense.
      if (!isEdit && isNativeApp()) navigate('/', { replace: true });
      else navigate(`/expenses/${id}`, { replace: isEdit });
    } catch (err) {
      toast.error(err instanceof AppError ? err.message : 'Could not save. Please try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const payer = userMap.get(s.payerId);
  const methodOptions = [
    { value: 'equal' as const, label: 'Equal', icon: <Equal size={15} /> },
    { value: 'custom' as const, label: 'By amount', icon: <IndianRupee size={15} /> },
    { value: 'percentage' as const, label: 'By %', icon: <Percent size={15} /> },
  ];

  return (
    <form className="page" onSubmit={submit} noValidate>
      <button type="button" className="back-link link-btn" style={{ color: 'var(--text-3)' }} onClick={() => goBack(navigate)}>
        <ArrowLeft size={16} /> Back
      </button>
      <div className="page-head">
        <div>
          <h1>{isEdit ? 'Edit expense' : 'Add expense'}</h1>
          <p className="sub">{isEdit ? 'All totals will update. Payments already made stay the same.' : 'Enter the cost, who paid, and who shares it.'}</p>
        </div>
      </div>

      <div className="form-layout">
        <div className="stack">
          <section className="card pad-lg form-grid">
            <Field label="Total amount" htmlFor="f-amount" error={submitted ? errors.amount : null}>
              <div className="input-money xl">
                <span className="prefix">₹</span>
                <input
                  id="f-amount"
                  className={`input ${submitted && errors.amount ? 'invalid' : ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  value={s.amount}
                  onChange={(e) => update({ amount: e.target.value })}
                  autoFocus={!isEdit}
                />
              </div>
            </Field>
            <Field label="What was it for?" htmlFor="f-title" error={submitted ? errors.title : null}>
              <input id="f-title" className={`input ${submitted && errors.title ? 'invalid' : ''}`} placeholder="e.g. Dinner, Groceries, Electricity bill" maxLength={80} value={s.title} onChange={(e) => update({ title: e.target.value })} />
            </Field>
            <div className="form-row">
              <Field label="Date" htmlFor="f-date" error={submitted ? errors.date : null}>
                <input id="f-date" type="date" className="input" value={s.date} onChange={(e) => update({ date: e.target.value })} />
              </Field>
              <Field label="Time (optional)" htmlFor="f-time">
                <input id="f-time" type="time" className="input" value={s.time} onChange={(e) => update({ time: e.target.value })} />
              </Field>
            </div>
            <Field label="Notes (optional)" htmlFor="f-notes">
              <textarea id="f-notes" className="textarea" rows={2} maxLength={500} placeholder="Any extra details" value={s.notes} onChange={(e) => update({ notes: e.target.value })} />
            </Field>
          </section>

          <section className="card pad-lg form-grid">
            <div>
              <div className="field-label mb-2" id="payer-label">
                Who paid?
              </div>
              <div className="chips" role="radiogroup" aria-labelledby="payer-label">
                {users.map((u) => (
                  <button key={u.id} type="button" role="radio" aria-checked={s.payerId === u.id} aria-pressed={s.payerId === u.id} className="chip" onClick={() => update({ payerId: u.id })}>
                    <Avatar user={u} size="sm" />
                    {u.name}
                    {s.payerId === u.id && (
                      <span className="tick">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {submitted && errors.payer && <div className="form-error mt-1">{errors.payer}</div>}
            </div>

            <div>
              <div className="row between mb-2">
                <div className="field-label" id="parts-label">
                  Who shares it? <span className="muted">({ordered.length})</span>
                </div>
                <div className="row" style={{ gap: 12 }}>
                  <button type="button" className="link-btn" onClick={() => update({ participants: users.map((u) => u.id) })}>
                    All
                  </button>
                  <button type="button" className="link-btn" onClick={() => update({ participants: [] })}>
                    None
                  </button>
                </div>
              </div>
              <div className="chips" role="group" aria-labelledby="parts-label">
                {users.map((u) => {
                  const on = s.participants.includes(u.id);
                  return (
                    <button key={u.id} type="button" aria-pressed={on} className="chip" onClick={() => toggleParticipant(u.id)}>
                      <Avatar user={u} size="sm" />
                      {u.name}
                      {on && (
                        <span className="tick">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
                {!adding && (
                  <button type="button" className="chip plain" onClick={() => setAdding(true)} style={{ borderStyle: 'dashed' }}>
                    <UserPlus size={16} /> Add person
                  </button>
                )}
              </div>
              {adding && (
                <div className="stack-sm mt-2">
                  <div className="row">
                    <input
                      className="input"
                      placeholder="Name"
                      value={newName}
                      maxLength={40}
                      aria-label="New person's name"
                      autoFocus
                      onChange={(e) => {
                        setNewName(e.target.value);
                        setDupe(null);
                        setAddErr(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void quickAdd();
                        }
                        if (e.key === 'Escape') setAdding(false);
                      }}
                    />
                    <Button type="button" variant="soft" onClick={quickAdd} disabled={!newName.trim()}>
                      Add
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                      Cancel
                    </Button>
                  </div>
                  {addErr && <div className="form-error">{addErr}</div>}
                  {dupe && (
                    <div className="callout warn" style={{ padding: '10px 12px' }}>
                      <CircleAlert size={18} />
                      <div>
                        <b>{dupe.name}</b> is already added.
                        <div className="actions">
                          <Button type="button" size="sm" variant="primary" onClick={() => pickExisting(dupe)}>
                            Use {dupe.name}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {submitted && errors.participants && <div className="form-error mt-1">{errors.participants}</div>}
            </div>
          </section>
        </div>

        <section className="card pad-lg preview-col" aria-labelledby="split-h">
          <div className="card-title">
            <div>
              <h2 id="split-h">How to split</h2>
              <div className="sub">Each person’s part</div>
            </div>
          </div>
          <Segmented label="How to split" block options={methodOptions} value={s.method} onChange={setMethod} />

          <div className="mt-2">
            {ordered.length === 0 ? (
              <p className="muted small" style={{ padding: '18px 0', textAlign: 'center' }}>
                Select who shares this expense.
              </p>
            ) : (
              ordered.map((uid) => {
                const u = userMap.get(uid)!;
                const sh = shares.find((x) => x.userId === uid)!;
                const pct = total > 0 ? (sh.amount / total) * 100 : 0;
                const isPayer = uid === s.payerId;
                return (
                  <div className="share-row" key={uid}>
                    <Avatar user={u} size="sm" />
                    <div className="who">
                      <b>{u.name}</b>
                      <span>{isPayer ? 'Paid the bill' : payer ? `Has to pay ${payer.name} ${formatINR(sh.amount)}` : ''}</span>
                    </div>
                    {s.method === 'equal' ? (
                      <div className="val">
                        {formatINR(sh.amount)}
                        <small>{pct.toFixed(pct % 1 ? 2 : 0)}%</small>
                      </div>
                    ) : (
                      <div className="inputs">
                        {s.method === 'custom' ? (
                          <div className="input-money">
                            <span className="prefix">₹</span>
                            <input
                              className={`input num ${badInputs.has(uid) ? 'invalid' : ''}`}
                              inputMode="decimal"
                              aria-label={`${u.name}'s share in rupees`}
                              value={s.custom[uid] ?? ''}
                              placeholder="0"
                              onChange={(e) => setS((p) => ({ ...p, touched: true, custom: { ...p.custom, [uid]: e.target.value } }))}
                            />
                          </div>
                        ) : (
                          <div className="input-suffix">
                            <input
                              className={`input num ${badInputs.has(uid) ? 'invalid' : ''}`}
                              inputMode="decimal"
                              aria-label={`${u.name}'s percentage`}
                              value={s.pct[uid] ?? ''}
                              placeholder="0"
                              onChange={(e) => setS((p) => ({ ...p, touched: true, pct: { ...p.pct, [uid]: e.target.value } }))}
                            />
                            <span className="suffix">%</span>
                          </div>
                        )}
                      </div>
                    )}
                    {s.method === 'percentage' && (
                      <div className="tiny muted" style={{ gridColumn: '2 / -1', textAlign: 'right', marginTop: -4 }}>
                        = {formatINR(sh.amount)}
                      </div>
                    )}
                    {s.method !== 'equal' &&
                      !check.ok &&
                      ((s.method === 'custom' && check.remaining > 0) || (s.method === 'percentage' && check.percentTotal < 10000)) && (
                        <div style={{ gridColumn: '2 / -1', textAlign: 'right', marginTop: -4 }}>
                          <button type="button" className="link-btn tiny" onClick={() => fillRemaining(uid)}>
                            <Wand2 size={12} /> Add the rest{' '}
                            {s.method === 'custom' ? formatINR(check.remaining) : `${bpToInput(10000 - check.percentTotal)}%`}
                          </button>
                        </div>
                      )}
                    <div className="share-bar" aria-hidden>
                      <span style={{ width: `${Math.min(100, pct)}%`, background: isPayer ? 'var(--pos-mark)' : undefined }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {ordered.length > 0 && (
            <div className="stack-sm mt-2">
              {amount !== null && amount > 0 && (
                <div className={`alloc ${check.ok && !badInputs.size ? 'ok' : 'bad'}`} role="status">
                  <span className="row" style={{ gap: 6 }}>
                    {check.ok && !badInputs.size ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
                    {s.method === 'percentage'
                      ? `${bpToInput(check.percentTotal)}% of 100%`
                      : `${formatINR(check.allocated)} of ${formatINR(total)}`}
                  </span>
                  <span className="num">
                    {check.ok && !badInputs.size
                      ? 'Matches total'
                      : s.method === 'percentage'
                        ? `${check.percentTotal < 10000 ? `${bpToInput(10000 - check.percentTotal)}% left` : `${bpToInput(check.percentTotal - 10000)}% too much`}`
                        : check.remaining > 0
                          ? `${formatINR(check.remaining)} left`
                          : `${formatINR(-check.remaining)} too much`}
                  </span>
                </div>
              )}
              {submitted && errors.split && <div className="form-error">{errors.split}</div>}
              <div className="row wrap" style={{ gap: 14 }}>
                {s.method === 'equal' ? (
                  <button type="button" className="link-btn" onClick={adjustManually} disabled={!amount}>
                    <Sparkles size={14} /> Change parts myself
                  </button>
                ) : (
                  <button type="button" className="link-btn" onClick={resetEqual}>
                    <RotateCcw size={14} /> Make equal again
                  </button>
                )}
              </div>
              {s.method === 'equal' && total > 0 && sum(shares.map((x) => x.amount)) === total && new Set(shares.map((x) => x.amount)).size > 1 && (
                <p className="tiny muted">Extra paise go to the person who paid, so the parts always add up to exactly {formatINR(total)}.</p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="sticky-actions">
        <Button type="button" variant="ghost" onClick={() => goBack(navigate)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="lg" loading={saving} icon={<Check size={18} />}>
          {isEdit ? 'Save changes' : 'Save expense'}
        </Button>
      </div>
    </form>
  );
}
