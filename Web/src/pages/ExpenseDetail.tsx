import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CircleAlert, Clock, Pencil, StickyNote, Trash2 } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useConfirm, useToast } from '../components/feedback';
import { Avatar, Button, EmptyState, PageSkeleton } from '../components/ui';
import { ExpenseIcon, methodLabel } from '../components/ExpenseItem';
import { deleteExpense } from '../db/repo';
import { formatDate, formatTime, formatTimestamp } from '../lib/dates';
import { formatINR } from '../lib/money';
import { goBack } from '../lib/nav';

export default function ExpenseDetailPage() {
  const { id } = useParams();
  const { loading, expenses, userMap } = useData();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);

  if (loading) return <PageSkeleton variant="list" />;
  const e = expenses.find((x) => x.id === id);
  if (!e) {
    return (
      <div className="page">
        <div className="card">
          <EmptyState icon={<CircleAlert size={30} />} title={deleting ? 'Expense deleted' : 'Expense not found'} actions={<Link className="btn btn-primary" to="/expenses">Back to expenses</Link>}>
            It may have been deleted.
          </EmptyState>
        </div>
      </div>
    );
  }
  const payer = userMap.get(e.payerId);

  async function onDelete() {
    const ok = await confirm({
      title: 'Delete this expense?',
      message: (
        <>
          <b>{e!.title}</b> ({formatINR(e!.amount)}) will be removed and all totals will update. Payments already made do not change.
        </>
      ),
      confirmLabel: 'Yes, delete',
      tone: 'danger',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteExpense(e!.id);
      toast.success('Deleted. All totals updated.');
      navigate('/expenses', { replace: true });
    } catch {
      setDeleting(false);
      toast.error('Could not delete the expense.');
    }
  }

  return (
    <div className="page">
      <button type="button" className="back-link link-btn" style={{ color: 'var(--text-3)' }} onClick={() => goBack(navigate, '/expenses')}>
        <ArrowLeft size={16} /> Back
      </button>

      <div className="card pad-lg">
        <div className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
          <ExpenseIcon title={e.title} size={52} />
          <div className="grow">
            <h1 style={{ fontSize: '1.4rem', overflowWrap: 'anywhere' }}>{e.title}</h1>
            <div className="row wrap muted small mt-1" style={{ gap: 12 }}>
              <span className="row" style={{ gap: 4 }}>
                <CalendarDays size={14} /> {formatDate(e.date)}
              </span>
              {e.time && (
                <span className="row" style={{ gap: 4 }}>
                  <Clock size={14} /> {formatTime(e.time)}
                </span>
              )}
              <span className="badge brand">{methodLabel(e.splitMethod)}</span>
            </div>
          </div>
        </div>
        <div className="row between wrap mt-3" style={{ gap: 16 }}>
          <div>
            <div className="muted small">Total</div>
            <div style={{ fontSize: '2.2rem', fontWeight: 760, letterSpacing: '-0.03em' }} className="num">
              {formatINR(e.amount)}
            </div>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <Avatar user={payer} />
            <div>
              <div className="muted small">Who paid</div>
              <div className="bold">{payer?.name ?? 'Unknown'}</div>
            </div>
          </div>
        </div>
        {e.notes && (
          <div className="callout mt-3" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
            <StickyNote size={18} />
            <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{e.notes}</span>
          </div>
        )}
      </div>

      <section className="card pad-lg section">
        <div className="card-title">
          <div>
            <h2>Each person’s part</h2>
            <div className="sub">
              {e.shares.length} {e.shares.length === 1 ? 'person' : 'people'} · adds up to {formatINR(e.shares.reduce((a, s) => a + s.amount, 0))}
            </div>
          </div>
        </div>
        <div className="list-anim">
          {e.shares.map((s) => {
            const u = userMap.get(s.userId);
            const isPayer = s.userId === e.payerId;
            const pct = e.amount ? (s.amount / e.amount) * 100 : 0;
            return (
              <div className="share-row" key={s.userId}>
                <Avatar user={u} size="sm" />
                <div className="who">
                  <b>
                    <Link to={`/users/${s.userId}`} style={{ color: 'inherit' }}>
                      {u?.name ?? 'Unknown'}
                    </Link>
                  </b>
                  <span className={isPayer ? '' : 'amt-neg'}>{isPayer ? 'Paid the bill (this is their own part)' : `Has to pay ${payer?.name ?? 'the payer'} ${formatINR(s.amount)}`}</span>
                </div>
                <div className="val">
                  {formatINR(s.amount)}
                  <small>{s.percentBp !== undefined ? `${(s.percentBp / 100).toFixed(2).replace(/\.00$/, '')}%` : `${pct.toFixed(pct % 1 ? 1 : 0)}%`}</small>
                </div>
                <div className="share-bar" aria-hidden>
                  <span style={{ width: `${pct}%`, background: isPayer ? 'var(--pos-mark)' : undefined }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="row wrap between section" style={{ gap: 10 }}>
        <span className="tiny muted">
          Added {formatTimestamp(e.createdAt)}
          {e.updatedAt !== e.createdAt && ` · edited ${formatTimestamp(e.updatedAt)}`}
        </span>
        <div className="row" style={{ gap: 10 }}>
          <Button variant="danger-soft" icon={<Trash2 size={17} />} onClick={onDelete} loading={deleting}>
            Delete
          </Button>
          <Link to={`/expenses/${e.id}/edit`} className="btn btn-primary">
            <Pencil size={17} /> Edit
          </Link>
        </div>
      </div>
    </div>
  );
}
