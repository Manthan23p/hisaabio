import { useMemo, useRef, useState } from 'react';
import { ArrowRight, HandCoins } from 'lucide-react';
import { Modal } from './Modal';
import { Avatar, Button, Field } from './ui';
import { useConfirm, useToast } from './feedback';
import { useData } from '../hooks/useData';
import { buildLedger, debtBetween, settlementPlan } from '../lib/balances';
import { nowTime, todayISO, isValidISODate, formatTimestamp } from '../lib/dates';
import { newId } from '../lib/ids';
import { formatINR, MAX_AMOUNT_PAISE, paiseToInput, parseRupees } from '../lib/money';
import { AppError, findRecentSimilarSettlement, recordSettlement, updateSettlement } from '../db/repo';
import type { Settlement } from '../lib/types';

export type PaymentDialogInit =
  | { kind: 'create'; fromId: string; toId: string; amount: number; suggested: boolean }
  | { kind: 'edit'; settlement: Settlement };

/**
 * Record (or correct) a real payment. A suggestion only pre-fills this form —
 * nothing changes in the ledger until "Record payment" succeeds.
 */
export function PaymentDialog({ open, init, onClose }: { open: boolean; init: PaymentDialogInit | null; onClose: () => void }) {
  if (!init) return null;
  return <PaymentDialogInner open={open} init={init} onClose={onClose} />;
}

function PaymentDialogInner({ open, init, onClose }: { open: boolean; init: PaymentDialogInit; onClose: () => void }) {
  const { users, userMap, expenses, settlements, ledger } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const editing = init.kind === 'edit' ? init.settlement : null;

  // ID fixed for the life of this dialog → repeated submits are idempotent.
  const [id] = useState(() => editing?.id ?? newId());
  const [fromId, setFromId] = useState(editing?.fromId ?? (init.kind === 'create' ? init.fromId : ''));
  const [toId, setToId] = useState(editing?.toId ?? (init.kind === 'create' ? init.toId : ''));
  const [amountStr, setAmountStr] = useState(paiseToInput(editing?.amount ?? (init.kind === 'create' ? init.amount : 0)) || '');
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [time, setTime] = useState(editing?.time ?? nowTime());
  const [note, setNote] = useState(editing?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const busy = useRef(false);

  // When editing, measure the outstanding amount as if this payment didn't exist.
  const others = useMemo(() => (editing ? settlements.filter((s) => s.id !== editing.id) : settlements), [editing, settlements]);
  const baseLedger = useMemo(() => (editing ? buildLedger(expenses, others, users.map((u) => u.id)) : ledger), [editing, expenses, others, ledger, users]);
  const pairOk = !!fromId && !!toId && fromId !== toId;
  const outstanding = pairOk ? debtBetween(settlementPlan(baseLedger, others), fromId, toId) : 0;
  const amount = parseRupees(amountStr);
  // Simulate the payment to show exactly what would remain in the same view.
  const remainingAfter = (amt: number) => {
    const sim: Settlement = { id, fromId, toId, amount: amt, date, time, note: '', status: 'recorded', createdAt: 0, updatedAt: 0 };
    const all = [...others, sim];
    return debtBetween(settlementPlan(buildLedger(expenses, all, users.map((u) => u.id)), all), fromId, toId);
  };
  const after = pairOk && amount !== null && amount > 0 ? remainingAfter(amount) : outstanding;

  const errors = {
    from: !fromId ? 'Please choose who gave the money.' : null,
    to: !toId ? 'Please choose who got the money.' : fromId === toId ? 'Please choose two different people.' : null,
    amount: amount === null || amountStr.trim() === '' ? 'Please enter a correct amount, like 200 or 99.50.' : amount <= 0 ? 'Amount must be more than ₹0.' : amount > MAX_AMOUNT_PAISE ? 'Amount is too large.' : null,
    date: !isValidISODate(date) ? 'Please pick a date.' : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const name = (uid: string) => userMap.get(uid)?.name ?? '—';

  async function submit() {
    setSubmitted(true);
    if (!valid || busy.current || amount === null) return;
    busy.current = true;
    setSaving(true);
    try {
      if (editing) {
        await updateSettlement({ id, fromId, toId, amount, date, time, note });
        toast.success('Payment changed. Totals updated.');
      } else {
        const similar = await findRecentSimilarSettlement(fromId, toId, amount);
        if (similar && similar.id !== id) {
          const ok = await confirm({
            title: 'Added this already?',
            tone: 'warn',
            message: `You already added ${formatINR(amount)} from ${name(fromId)} to ${name(toId)} at ${formatTimestamp(similar.createdAt)}. Add it again?`,
            confirmLabel: 'Yes, add again',
            cancelLabel: 'No',
          });
          if (!ok) return;
        }
        const res = await recordSettlement({ id, fromId, toId, amount, date, time, note });
        if (!res.duplicate) {
          const left = remainingAfter(amount);
          toast.success(left > 0 ? `Saved ${formatINR(amount)}. ${formatINR(left)} is still left to pay.` : `Saved ${formatINR(amount)}. ${name(fromId)} and ${name(toId)} are now clear.`);
        }
      }
      onClose();
    } catch (e) {
      toast.error(e instanceof AppError ? e.message : 'Could not save the payment. Please try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const userOptions = users.map((u) => (
    <option key={u.id} value={u.id}>
      {u.name}
    </option>
  ));

  return (
    <Modal
      open={open}
      onClose={onClose}
      locked={saving}
      title={editing ? 'Edit payment' : 'Mark as paid'}
      subtitle={editing ? 'Fix a payment that was entered wrong.' : init.kind === 'create' && init.suggested ? 'Write down the money that was given. It can be the full amount or only part of it.' : 'Write down money given from one person to another.'}
      icon={
        <div className="dialog-icon brand">
          <HandCoins size={22} />
        </div>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="success" onClick={submit} loading={saving} disabled={submitted && !valid}>
            {editing ? 'Save changes' : 'Save payment'}
          </Button>
        </>
      }
    >
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <Field label="Who gave money" htmlFor="pay-from" error={submitted ? errors.from : null}>
              <select id="pay-from" className="select" value={fromId} onChange={(e) => setFromId(e.target.value)}>
                <option value="">Choose…</option>
                {userOptions}
              </select>
            </Field>
          </div>
          <ArrowRight size={20} className="muted" style={{ marginBottom: 13, flex: 'none' }} />
          <div className="grow">
            <Field label="Who got it" htmlFor="pay-to" error={submitted ? errors.to : null}>
              <select id="pay-to" className="select" value={toId} onChange={(e) => setToId(e.target.value)}>
                <option value="">Choose…</option>
                {userOptions}
              </select>
            </Field>
          </div>
        </div>

        {fromId && toId && fromId !== toId && (
          <div className={`alloc ${outstanding > 0 ? '' : 'ok'}`}>
            <span className="row" style={{ gap: 6 }}>
              <Avatar user={userMap.get(fromId)} size="xs" />
              {outstanding > 0
                ? `${name(fromId)} needs to pay ${name(toId)}`
                : outstanding < 0
                  ? `${name(toId)} needs to pay ${name(fromId)}`
                  : 'Nothing to pay between them'}
            </span>
            <b className="num">{formatINR(Math.abs(outstanding))}</b>
          </div>
        )}

        <Field label="Amount paid" htmlFor="pay-amount" error={submitted ? errors.amount : null}>
          <div className="input-money xl">
            <span className="prefix">₹</span>
            <input id="pay-amount" className={`input ${submitted && errors.amount ? 'invalid' : ''}`} inputMode="decimal" autoComplete="off" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} placeholder="0" data-autofocus />
          </div>
        </Field>
        {outstanding > 0 && (
          <div className="row wrap" style={{ gap: 8, marginTop: -6 }}>
            <button type="button" className="chip plain" onClick={() => setAmountStr(paiseToInput(outstanding))}>
              All · {formatINR(outstanding)}
            </button>
            {outstanding >= 2 && (
              <button type="button" className="chip plain" onClick={() => setAmountStr(paiseToInput(Math.round(outstanding / 2)))}>
                Half · {formatINR(Math.round(outstanding / 2))}
              </button>
            )}
          </div>
        )}
        {amount !== null && amount > 0 && pairOk && outstanding > 0 && (
          <div className={`callout ${after === 0 ? 'pos' : after < 0 ? 'warn' : ''}`} style={{ padding: '10px 14px' }}>
            <span>
              {after > 0 && (
                <>
                  Part payment. <b>{formatINR(after)}</b> will still be left to pay.
                </>
              )}
              {after === 0 && <>This clears everything between {name(fromId)} and {name(toId)}.</>}
              {after < 0 && (
                <>
                  This is more than needed. {name(toId)} will then need to give {name(fromId)} {formatINR(-after)} back.
                </>
              )}
            </span>
          </div>
        )}

        <div className="form-row">
          <Field label="Date" htmlFor="pay-date" error={submitted ? errors.date : null}>
            <input id="pay-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Time" htmlFor="pay-time">
            <input id="pay-time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="pay-note">
          <input id="pay-note" className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. UPI, cash" />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
