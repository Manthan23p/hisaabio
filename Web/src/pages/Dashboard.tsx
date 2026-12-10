import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CircleHelp,
  HandCoins,
  PieChart,
  Plus,
  Receipt,
  Scale,
  Sparkles,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useData } from '../hooks/useData';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { BarChart } from '../components/BarChart';
import { PeriodPicker, type PeriodValue } from '../components/PeriodPicker';
import { PageSkeleton, Segmented } from '../components/ui';
import { obligationsFor } from '../lib/balances';
import { useDebts } from '../hooks/useSettlementPlan';
import { describePeriod, inPeriod, lastMonths, lastWeeks, resolvePeriod } from '../lib/dates';
import { formatINR, sum } from '../lib/money';

const signed = (n: number) => (n > 0 ? `+${formatINR(n)}` : n < 0 ? `−${formatINR(-n)}` : formatINR(0));

export default function DashboardPage() {
  const { loading, users, expenses, ledger, you } = useData();
  const [pv, setPv] = useState<PeriodValue>({ key: 'month', from: '', to: '' });
  const [chartMode, setChartMode] = useState<'week' | 'month'>('week');
  const youId = you?.id ?? 'you';

  const period = resolvePeriod(pv.key, pv);
  const stats = useMemo(() => {
    const inP = expenses.filter((e) => inPeriod(e.date, period));
    const per = new Map<string, { paid: number; share: number }>();
    for (const u of users) per.set(u.id, { paid: 0, share: 0 });
    for (const e of inP) {
      per.get(e.payerId) && (per.get(e.payerId)!.paid += e.amount);
      for (const s of e.shares) per.get(s.userId) && (per.get(s.userId)!.share += s.amount);
    }
    return {
      count: inP.length,
      total: sum(inP.map((e) => e.amount)),
      paidByYou: per.get(youId)?.paid ?? 0,
      yourShare: per.get(youId)?.share ?? 0,
      per,
    };
  }, [expenses, users, youId, period.from, period.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const { debts } = useDebts();
  const ob = obligationsFor(debts, youId);
  const net = ledger.totals.get(youId)?.net ?? 0;
  const unsettled = sum(debts.map((d) => d.amount));

  const chartRows = useMemo(() => {
    const buckets = chartMode === 'week' ? lastWeeks(8) : lastMonths(6);
    return buckets.map((b) => {
      let yours = 0;
      let total = 0;
      for (const e of expenses) {
        if (e.date < b.from || e.date > b.to) continue;
        total += e.amount;
        yours += e.shares.find((s) => s.userId === youId)?.amount ?? 0;
      }
      return { key: b.key, label: b.label, longLabel: b.longLabel, values: [yours, total - yours] };
    });
  }, [expenses, chartMode, youId]);

  if (loading) return <PageSkeleton variant="dashboard" />;

  const firstRun = expenses.length === 0;
  const meterTotal = ob.payTotal + ob.receiveTotal;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Home</h1>
          <p className="sub">Hi {you?.name ?? 'there'}! Here is your money summary.</p>
        </div>
        <PeriodPicker value={pv} onChange={setPv} id="dash-period" />
      </div>

      {firstRun && (
        <div className="card pad-lg mb-2" style={{ marginBottom: 16 }}>
          <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
            <div className="dialog-icon brand" style={{ marginBottom: 0 }}>
              <Sparkles size={22} />
            </div>
            <div className="grow">
              <h2>Welcome to Hisaabio</h2>
              <p className="muted small mt-1">Your profile “{you?.name}” is ready. Your data stays only on this device. No sign-up needed.</p>
              <div className="row wrap mt-2" style={{ gap: 8 }}>
                <Link to="/users" className="btn btn-soft btn-sm">
                  <UserPlus size={16} /> 1. Add friends
                </Link>
                <Link to="/add" className="btn btn-primary btn-sm">
                  <Plus size={16} /> 2. Add an expense
                </Link>
                <Link to="/settlements" className="btn btn-sm">
                  <HandCoins size={16} /> 3. Settle up
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
        {/* Hero: net balance */}
        <section className="hero" aria-label="Your balance">
          <div className="shine" />
          <div className="hero-top">
            <div>
              <div className="eyebrow">
                <Scale size={15} /> Your balance (all time)
              </div>
              <div className="big">
                <AnimatedNumber value={net} format={signed} />
              </div>
              <span className="status-pill">
                <span className="dot" style={{ background: net > 0 ? '#6ee7b7' : net < 0 ? '#fca5a5' : '#e0e7ff' }} />
                {net > 0 ? 'You will get money back' : net < 0 ? 'You need to pay money' : 'All clear — nothing to pay'}
              </span>
            </div>
            <Link to="/settlements" className="btn btn-hero btn-sm">
              Settle up <ArrowRight size={16} className="nudge" />
            </Link>
          </div>
          <div className="hero-split">
            <div className="cell">
              <span>
                <ArrowUpRight size={14} /> You need to pay
              </span>
              <strong>
                <AnimatedNumber value={ob.payTotal} format={formatINR} />
              </strong>
            </div>
            <div className="cell">
              <span>
                <ArrowDownLeft size={14} /> You will get
              </span>
              <strong>
                <AnimatedNumber value={ob.receiveTotal} format={formatINR} />
              </strong>
            </div>
          </div>
          <div className="balance-meter" aria-hidden>
            <div className="track">
              {meterTotal > 0 ? (
                <>
                  {ob.payTotal > 0 && <span className="seg owe" style={{ width: `${(ob.payTotal / meterTotal) * 100}%` }} />}
                  {ob.receiveTotal > 0 && <span className="seg owed" style={{ width: `${(ob.receiveTotal / meterTotal) * 100}%` }} />}
                </>
              ) : null}
            </div>
            <div className="meter-legend">
              <span>{ob.pay.length} to pay</span>
              <span>{ob.receive.length} to get</span>
            </div>
          </div>
        </section>

        <div className="stack">
          <div className="grid grid-stats stagger" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="card stat interactive">
              <div className="label">
                <span className="icon">
                  <Receipt size={16} />
                </span>
                Total spent
              </div>
              <div className="value">
                <AnimatedNumber value={stats.total} format={formatINR} />
              </div>
              <div className="hint">
                {stats.count} expense{stats.count === 1 ? '' : 's'} · {describePeriod(period)}
              </div>
            </div>
            <div className="card stat tone-brand interactive">
              <div className="label">
                <span className="icon">
                  <Wallet size={16} />
                </span>
                You paid
              </div>
              <div className="value">
                <AnimatedNumber value={stats.paidByYou} format={formatINR} />
              </div>
              <div className="hint">money you gave</div>
            </div>
            <div className="card stat tone-brand interactive">
              <div className="label">
                <span className="icon">
                  <PieChart size={16} />
                </span>
                Your part
              </div>
              <div className="value">
                <AnimatedNumber value={stats.yourShare} format={formatINR} />
              </div>
              <div className="hint">cost of what you used</div>
            </div>
            <div className="card stat interactive">
              <div className="label">
                <span className="icon">
                  <HandCoins size={16} />
                </span>
                Still to pay back
              </div>
              <div className="value">
                <AnimatedNumber value={unsettled} format={formatINR} />
              </div>
              <div className="hint">
                {debts.length} payment{debts.length === 1 ? '' : 's'} waiting
              </div>
            </div>
          </div>
        </div>
      </div>

      <details className="disclosure section">
        <summary>
          <CircleHelp size={17} /> What do these words mean?
          <ChevronRight size={16} className="chev" />
        </summary>
        <div className="explain mt-2">
          <div className="term">
            <Wallet size={18} className="muted" style={{ flex: 'none' }} />
            <div>
              <b>You paid</b>
              <span>Money you gave at the shop, also for other people.</span>
            </div>
          </div>
          <div className="term">
            <PieChart size={18} className="muted" style={{ flex: 'none' }} />
            <div>
              <b>Your part</b>
              <span>The cost of only what you used. This is what you really spent.</span>
            </div>
          </div>
          <div className="term">
            <Scale size={18} className="muted" style={{ flex: 'none' }} />
            <div>
              <b>Balance</b>
              <span>What you paid minus your part, after paybacks. Plus (+) means you get money back. Minus (−) means you need to pay.</span>
            </div>
          </div>
        </div>
      </details>

      <section className="card pad-lg section" aria-labelledby="chart-h">
        <div className="card-title">
          <div>
            <h2 id="chart-h">Spending</h2>
            <div className="sub">{chartMode === 'week' ? 'Last 8 weeks' : 'Last 6 months'} · everyone</div>
          </div>
          <Segmented
            label="Chart period"
            value={chartMode}
            onChange={setChartMode}
            options={[
              { value: 'week', label: 'Weekly' },
              { value: 'month', label: 'Monthly' },
            ]}
          />
        </div>
        <BarChart
          key={chartMode}
          title={`${chartMode === 'week' ? 'Weekly' : 'Monthly'} spending: your part and others’ part`}
          rows={chartRows}
          series={[
            { name: 'Your part', color: 'var(--series-1)' },
            { name: 'Others’ part', color: 'var(--series-2)' },
          ]}
        />
      </section>
    </div>
  );
}
