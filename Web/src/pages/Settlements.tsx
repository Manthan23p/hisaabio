import { useMemo, useRef, useState } from 'react';
import { ArrowRight, CircleCheck, HandCoins, History, Info, Plus, Users as UsersIcon } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useDialog } from '../hooks/useDialog';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { PaymentDialog, type PaymentDialogInit } from '../components/PaymentDialog';
import { SettlementDetail } from '../components/SettlementDetail';
import { Avatar, Button, EmptyState, PageSkeleton } from '../components/ui';
import { obligationsFor, type Debt } from '../lib/balances';
import { useDebts } from '../hooks/useSettlementPlan';
import { Pager, scrollToList, usePaged } from '../components/Pager';
import { formatDate, formatTime } from '../lib/dates';
import { formatINR } from '../lib/money';

export default function SettlementsPage() {
  const { loading, users, userMap, ledger, settlements } = useData();
  const [who, setWho] = useState<string>('all');
  const [showVoid, setShowVoid] = useState(false);
  const pay = useDialog<PaymentDialogInit>();
  const detail = useDialog<string>();

  // Fewest-payments plan, derived on the fly from the ledger and never stored.
  const { debts } = useDebts();
  const history = useMemo(
    () =>
      settlements
        .filter((s) => (showVoid || s.status === 'recorded') && (who === 'all' || s.fromId === who || s.toId === who))
        .sort((a, b) => `${b.date}${b.time}${b.createdAt}`.localeCompare(`${a.date}${a.time}${a.createdAt}`)),
    [settlements, showVoid, who],
  );
  const paged = usePaged(history, 10, `${who}-${showVoid}`);
  const historyTop = useRef<HTMLElement>(null);
  const voidCount = settlements.filter((s) => s.status === 'void' && (who === 'all' || s.fromId === who || s.toId === who)).length;

  if (loading) return <PageSkeleton variant="list" />;

  const sel = who === 'all' ? null : userMap.get(who);
  const ob = sel ? obligationsFor(debts, sel.id) : null;
  const net = sel ? ledger.totals.get(sel.id)?.net ?? 0 : 0;
  const totalOutstanding = debts.reduce((a, d) => a + d.amount, 0);
  const isYou = sel?.isDefault;
  const name = (id: string) => userMap.get(id)?.name ?? 'Unknown';

  const markPaid = (d: Debt) => pay.show({ kind: 'create', fromId: d.from, toId: d.to, amount: d.amount, suggested: true });

  return (
    <div className="page">
      <div className="page-head" style={{ display: 'block' }}>
        <div className="row between" style={{ gap: 12 }}>
          <h1>Settle Up</h1>
          <label htmlFor="settle-user" className="sr-only">
            Show payments for
          </label>
          <div className="search" style={{ flex: '0 1 170px', minWidth: 130 }}>
            <UsersIcon size={16} />
            <select id="settle-user" className="select" style={{ paddingLeft: 36, minHeight: 40 }} value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">Everyone</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="sub">See who needs to pay whom. Mark payments when they are done.</p>
        <Button className="mt-2" variant="soft" icon={<Plus size={18} />} onClick={() => pay.show({ kind: 'create', fromId: sel?.id ?? '', toId: '', amount: 0, suggested: false })}>
          Add a payment
        </Button>
      </div>

      {sel && ob && (
        <div className="grid grid-stats section stagger">
          <div className="card stat tone-neg">
            <div className="label">{isYou ? 'You need to pay' : `${sel.name} needs to pay`}</div>
            <div className="value">
              <AnimatedNumber value={ob.payTotal} format={formatINR} />
            </div>
            <div className="hint">
              {ob.pay.length} {ob.pay.length === 1 ? 'person' : 'people'}
            </div>
          </div>
          <div className="card stat tone-pos">
            <div className="label">{isYou ? 'You will get' : `${sel.name} will get`}</div>
            <div className="value">
              <AnimatedNumber value={ob.receiveTotal} format={formatINR} />
            </div>
            <div className="hint">
              {ob.receive.length} {ob.receive.length === 1 ? 'person' : 'people'}
            </div>
          </div>
          <div className={`card stat ${net > 0 ? 'tone-pos' : net < 0 ? 'tone-neg' : ''}`}>
            <div className="label">Balance</div>
            <div className="value">
              <AnimatedNumber value={net} format={(n) => (n > 0 ? `+${formatINR(n)}` : n < 0 ? `−${formatINR(-n)}` : formatINR(0))} />
            </div>
            <div className="hint">{net > 0 ? 'gets money back' : net < 0 ? 'needs to pay' : 'all clear'}</div>
          </div>
          <div className="card stat">
            <div className="label">Payments done</div>
            <div className="value">
              <AnimatedNumber value={(ledger.totals.get(sel.id)?.settledPaid ?? 0) + (ledger.totals.get(sel.id)?.settledReceived ?? 0)} format={formatINR} />
            </div>
            <div className="hint">
              gave {formatINR(ledger.totals.get(sel.id)?.settledPaid ?? 0)} · got {formatINR(ledger.totals.get(sel.id)?.settledReceived ?? 0)}
            </div>
          </div>
        </div>
      )}

      <div className="callout section">
        <Info size={18} />
        <span>
          <b>Dashed cards are only reminders.</b> They do not change anything. Totals change only when you tap <b>Mark as paid</b>.
        </span>
      </div>

      {sel && ob ? (
        <div className="grid grid-2 section">
          <section>
            <div className="section-head">
              <h2>{isYou ? 'You need to pay' : `${sel.name} needs to pay`}</h2>
              <span className="sub">{formatINR(ob.payTotal)}</span>
            </div>
            {ob.pay.length ? (
              <div className="debt-list list-anim">
                {ob.pay.map((d) => (
                  <DebtCard key={`${d.from}-${d.to}`} d={d} kind="pay" onPay={markPaid} />
                ))}
              </div>
            ) : (
              <div className="settled-all">
                <CircleCheck size={22} className="check-anim" /> {isYou ? 'You don’t need to pay anyone.' : `${sel.name} doesn’t need to pay anyone.`}
              </div>
            )}
          </section>
          <section>
            <div className="section-head">
              <h2>{isYou ? 'You will get' : `${sel.name} will get`}</h2>
              <span className="sub">{formatINR(ob.receiveTotal)}</span>
            </div>
            {ob.receive.length ? (
              <div className="debt-list list-anim">
                {ob.receive.map((d) => (
                  <DebtCard key={`${d.from}-${d.to}`} d={d} kind="receive" onPay={markPaid} />
                ))}
              </div>
            ) : (
              <div className="settled-all">
                <CircleCheck size={22} className="check-anim" /> Nobody needs to pay {isYou ? 'you' : sel.name}.
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="section">
          <div className="section-head">
            <h2>Payments to make</h2>
            <span className="sub">
              {debts.length} payment{debts.length === 1 ? '' : 's'} · {formatINR(totalOutstanding)}
            </span>
          </div>
          {debts.length ? (
            <div className="debt-list list-anim">
              {debts.map((d) => (
                <DebtCard key={`${d.from}-${d.to}`} d={d} kind="neutral" onPay={markPaid} />
              ))}
            </div>
          ) : (
            <div className="settled-all">
              <CircleCheck size={22} className="check-anim" /> All clear! Nobody needs to pay.
            </div>
          )}
        </section>
      )}

      <section className="section" ref={historyTop}>
        <div className="section-head">
          <div className="row" style={{ gap: 8 }}>
            <History size={20} className="muted" />
            <h2>Payments done</h2>
          </div>
          {voidCount > 0 && (
            <label className="check">
              <input type="checkbox" checked={showVoid} onChange={(e) => setShowVoid(e.target.checked)} /> Show cancelled ({voidCount})
            </label>
          )}
        </div>
        <div className="card flush">
          {history.length === 0 ? (
            <EmptyState icon={<HandCoins size={30} />} title="No payments yet">
              When someone pays, tap <b>Mark as paid</b> above. The payment will show here.
            </EmptyState>
          ) : (
            <div className="list list-anim" key={paged.page}>
              {paged.items.map((s) => (
                <button type="button" key={s.id} className={`list-item ${s.status === 'void' ? 'voided' : ''}`} onClick={() => detail.show(s.id)}>
                  <div className="avatar-stack">
                    <Avatar user={userMap.get(s.fromId)} size="sm" />
                    <Avatar user={userMap.get(s.toId)} size="sm" />
                  </div>
                  <div className="grow">
                    <div className="title">
                      {name(s.fromId)} paid {name(s.toId)}
                    </div>
                    <div className="meta">
                      {formatDate(s.date)}
                      {s.time && ` · ${formatTime(s.time)}`}
                      {s.note && ` · ${s.note}`}
                    </div>
                  </div>
                  <div className="right">
                    <div className="amount">{formatINR(s.amount)}</div>
                    {s.status === 'void' ? <span className="badge">Cancelled</span> : <span className="badge pos">Paid</span>}
                  </div>
                </button>
              ))}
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
      <SettlementDetail
        id={detail.data}
        open={detail.open}
        onClose={detail.hide}
        onEdit={(s) => {
          detail.hide();
          window.setTimeout(() => pay.show({ kind: 'edit', settlement: s }), 230);
        }}
      />
    </div>
  );
}

function DebtCard({ d, kind, onPay }: { d: Debt; kind: 'pay' | 'receive' | 'neutral'; onPay: (d: Debt) => void }) {
  const { userMap } = useData();
  const name = (id: string) => userMap.get(id)?.name ?? 'Unknown';
  return (
    <div className={`debt ${kind === 'neutral' ? '' : kind} interactive`}>
      <div className="flow">
        <Avatar user={userMap.get(d.from)} />
        <ArrowRight size={18} className="arrow" />
        <Avatar user={userMap.get(d.to)} />
        <div className="names" style={{ marginLeft: 4 }}>
          <div className="who">
            {name(d.from)} → {name(d.to)}
          </div>
          <span className="badge dashed" title="A reminder — not paid yet">
            Not paid yet
          </span>
        </div>
      </div>
      <div className="debt-actions">
        <span className="amount">{formatINR(d.amount)}</span>
        <Button size="sm" variant="success" icon={<CircleCheck size={16} />} onClick={() => onPay(d)}>
          Mark as paid
        </Button>
      </div>
    </div>
  );
}
