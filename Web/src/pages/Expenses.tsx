import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, HandCoins, History, Plus, Search, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { useData } from '../hooks/useData';
import { useDialog } from '../hooks/useDialog';
import { useToast } from '../components/feedback';
import { Avatar, AvatarStack, Button, EmptyState, PageSkeleton, Segmented } from '../components/ui';
import { ExpenseIcon, ExpenseRow } from '../components/ExpenseItem';
import { PeriodPicker, type PeriodValue } from '../components/PeriodPicker';
import { Pager, scrollToList, usePaged } from '../components/Pager';
import { PaymentDialog, type PaymentDialogInit } from '../components/PaymentDialog';
import { SettlementDetail } from '../components/SettlementDetail';
import { describePeriod, formatDate, formatTime, relativeDay, resolvePeriod, type PeriodKey } from '../lib/dates';
import { filterExpenses, filterPaybacks, sortHistory, type HistoryItem, type HistoryView, type SortKey } from '../lib/filters';
import { formatINR, sum } from '../lib/money';
import { saveFile } from '../lib/download';
import type { SplitMethod } from '../lib/split';
import type { Settlement } from '../lib/types';

const METHOD_SHORT = { equal: 'Equal', custom: 'By amount', percentage: 'By %' } as const;

/**
 * History: every bill (expense) and every payback between people,
 * with search, filters, paging and an Excel download of exactly what is shown.
 */
export default function HistoryPage() {
  const { loading, expenses, settlements, users, userMap } = useData();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const pay = useDialog<PaymentDialogInit>();
  const detail = useDialog<string>();
  const [downloading, setDownloading] = useState(false);
  const [showFilters, setShowFilters] = useState(() => !!(params.get('payer') || params.get('part') || params.get('m')));

  const get = (k: string, d = '') => params.get(k) ?? d;
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  const clearFilters = () => setParams(view === 'all' ? new URLSearchParams() : new URLSearchParams({ v: view }), { replace: true });

  const view = (['all', 'bills', 'paybacks'].includes(get('v')) ? get('v') : 'all') as HistoryView;
  const period: PeriodValue = { key: (get('p', 'all') as PeriodKey) || 'all', from: get('from'), to: get('to') };
  const filter = useMemo(
    () => ({
      search: get('q'),
      period: resolvePeriod(period.key, { from: period.from, to: period.to }),
      payerId: get('payer'),
      participantId: get('part'),
      // Split type only applies to bills, so it is only used in the Bills view.
      method: (view === 'bills' ? get('m') : '') as SplitMethod | '',
      sort: (get('sort', 'newest') as SortKey) || 'newest',
    }),
    [params], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const bills = useMemo(() => (view === 'paybacks' ? [] : filterExpenses(expenses, userMap, filter)), [view, expenses, userMap, filter]);
  const paybacks = useMemo(
    () =>
      view === 'bills'
        ? []
        : sortHistory(
            filterPaybacks(settlements, userMap, filter).map((s) => ({ kind: 'payback' as const, s })),
            filter.sort,
          ).map((it) => (it as { s: Settlement }).s),
    [view, settlements, userMap, filter],
  );
  const items = useMemo<HistoryItem[]>(
    () => sortHistory([...bills.map((e) => ({ kind: 'bill' as const, e })), ...paybacks.map((s) => ({ kind: 'payback' as const, s }))], filter.sort),
    [bills, paybacks, filter.sort],
  );

  // 20 per page; a new search/filter/view goes back to page 1.
  const paged = usePaged(items, 20, params.toString());
  const listTop = useRef<HTMLDivElement>(null);
  const goPage = (p: number) => {
    paged.setPage(p);
    scrollToList(listTop.current);
  };
  const activeFilters = [filter.payerId, filter.participantId, filter.method].filter(Boolean).length + (period.key !== 'all' ? 1 : 0) + (filter.search ? 1 : 0);

  if (loading) return <PageSkeleton variant="list" />;

  const billsTotal = sum(bills.map((e) => e.amount));
  const paybacksTotal = sum(paybacks.filter((s) => s.status === 'recorded').map((s) => s.amount));
  const name = (id: string) => userMap.get(id)?.name ?? 'Unknown';
  const nothingAtAll = expenses.length === 0 && settlements.length === 0;

  async function download() {
    if (downloading) return;
    setDownloading(true);
    try {
      // Loaded only when needed, so the app itself stays small.
      const [{ buildXlsx, XLSX_MIME }, { historySheets, historyFileName }] = await Promise.all([import('../lib/xlsx'), import('../lib/historyExport')]);
      const bytes = buildXlsx(historySheets(bills, paybacks, userMap));
      const ok = await saveFile(historyFileName(), bytes, XLSX_MIME, 'Hisaabio history');
      if (ok) toast.success(`Excel file saved: ${bills.length} bill${bills.length === 1 ? '' : 's'} and ${paybacks.length} payback${paybacks.length === 1 ? '' : 's'}.`);
    } catch (e) {
      console.error(e);
      toast.error('Could not save the Excel file.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head" style={{ display: 'block' }}>
        <div className="row between" style={{ gap: 12 }}>
          <h1>History</h1>
          <Button variant="default" size="sm" icon={<Download size={17} />} onClick={download} loading={downloading} disabled={!items.length} title="Download as Excel (2 sheets: Bills and Paybacks)">
            Excel
          </Button>
        </div>
        <p className="sub">All bills and paybacks. Tap one to see the details.</p>
      </div>

      {nothingAtAll ? (
        <div className="card">
          <EmptyState
            icon={<History size={32} />}
            title="Nothing here yet"
            actions={
              <Link to="/add" className="btn btn-primary">
                <Plus size={18} /> Add your first expense
              </Link>
            }
          >
            Add a shared cost, like dinner or the light bill. Bills and paybacks will show here.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="card">
            <Segmented<HistoryView>
              label="Show"
              block
              value={view}
              onChange={(v) => set({ v: v === 'all' ? '' : v, m: v === 'bills' ? get('m') : '' })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'bills', label: 'Bills' },
                { value: 'paybacks', label: 'Paybacks' },
              ]}
            />
            <div className="filters mt-2">
              <label className="search">
                <span className="sr-only">Search history</span>
                <Search size={18} />
                <input className="input" type="search" placeholder="Search by name, title or note…" value={filter.search} onChange={(e) => set({ q: e.target.value })} />
              </label>
              <PeriodPicker
                value={period}
                onChange={(v) => set({ p: v.key === 'all' ? '' : v.key, from: v.key === 'custom' ? v.from : '', to: v.key === 'custom' ? v.to : '' })}
                id="exp-period"
              />
              <Button variant={showFilters ? 'soft' : 'default'} icon={<SlidersHorizontal size={17} />} onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
                Filters{activeFilters ? ` · ${activeFilters}` : ''}
              </Button>
            </div>
            {showFilters && (
              <div className="filter-panel">
                <div className="field">
                  <label htmlFor="f-payer">Who paid</label>
                  <select id="f-payer" className="select" value={filter.payerId} onChange={(e) => set({ payer: e.target.value })}>
                    <option value="">Anyone</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="f-part">Person in it</label>
                  <select id="f-part" className="select" value={filter.participantId} onChange={(e) => set({ part: e.target.value })}>
                    <option value="">Anyone</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                {view === 'bills' && (
                  <div className="field">
                    <label htmlFor="f-method">Split type</label>
                    <select id="f-method" className="select" value={filter.method} onChange={(e) => set({ m: e.target.value })}>
                      <option value="">Any</option>
                      <option value="equal">Equal</option>
                      <option value="custom">By amount</option>
                      <option value="percentage">By %</option>
                    </select>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="f-sort">Order</label>
                  <select id="f-sort" className="select" value={filter.sort} onChange={(e) => set({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="highest">Biggest amount</option>
                    <option value="lowest">Smallest amount</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="result-bar" aria-live="polite" ref={listTop}>
            <span>
              {view !== 'paybacks' && (
                <>
                  <strong>{bills.length}</strong> bill{bills.length === 1 ? '' : 's'} · <strong>{formatINR(billsTotal)}</strong> ·{' '}
                </>
              )}
              {view !== 'bills' && (
                <>
                  <strong>{paybacks.length}</strong> payback{paybacks.length === 1 ? '' : 's'} · <strong>{formatINR(paybacksTotal)}</strong> ·{' '}
                </>
              )}
              {describePeriod(filter.period)}
            </span>
            {activeFilters > 0 && (
              <button type="button" className="link-btn" onClick={clearFilters}>
                <X size={14} /> Clear filters
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<SearchX size={32} />}
                title="Nothing found"
                actions={
                  activeFilters > 0 ? (
                    <Button variant="soft" onClick={clearFilters}>
                      Show everything
                    </Button>
                  ) : undefined
                }
              >
                {activeFilters > 0 ? 'Try other words, dates or people.' : view === 'paybacks' ? 'No paybacks yet. They show here after you tap Mark as paid.' : 'No bills yet.'}
              </EmptyState>
            </div>
          ) : (
            <>
              <div className="card flush only-desktop">
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Date</th>
                        <th>Who paid</th>
                        <th>To / shared with</th>
                        <th>Type</th>
                        <th className="r">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.items.map((it) => {
                        const open = () => (it.kind === 'bill' ? navigate(`/expenses/${it.e.id}`) : detail.show(it.s.id));
                        const rowProps = {
                          className: `clickable ${it.kind === 'payback' && it.s.status === 'void' ? 'voided' : ''}`,
                          tabIndex: 0,
                          onClick: open,
                          onKeyDown: (ev: React.KeyboardEvent) => {
                            if (ev.key === 'Enter') open();
                          },
                        };
                        if (it.kind === 'bill') {
                          const e = it.e;
                          return (
                            <tr key={`e${e.id}`} {...rowProps}>
                              <td>
                                <div className="row" style={{ gap: 12, minWidth: 0 }}>
                                  <ExpenseIcon title={e.title} size={36} />
                                  <div style={{ minWidth: 0 }}>
                                    <div className="bold ellipsis title" style={{ maxWidth: 260 }}>
                                      {e.title}
                                    </div>
                                    {e.notes && (
                                      <div className="tiny muted ellipsis" style={{ maxWidth: 260 }}>
                                        {e.notes}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td style={{ whiteSpace: 'nowrap' }}>
                                {formatDate(e.date)}
                                {e.time && <div className="tiny muted">{formatTime(e.time)}</div>}
                              </td>
                              <td>{name(e.payerId)}</td>
                              <td>
                                <div className="row" style={{ gap: 8 }}>
                                  <AvatarStack users={e.participantIds.map((id) => userMap.get(id))} max={4} />
                                  <span className="tiny muted">{e.participantIds.length}</span>
                                </div>
                              </td>
                              <td>
                                <span className="badge">Bill · {METHOD_SHORT[e.splitMethod]}</span>
                              </td>
                              <td className="r bold">{formatINR(e.amount)}</td>
                            </tr>
                          );
                        }
                        const s = it.s;
                        return (
                          <tr key={`s${s.id}`} {...rowProps}>
                            <td>
                              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                                <span className="cat-icon" style={{ width: 36, height: 36, background: 'var(--pos-soft)', color: 'var(--pos)' }}>
                                  <HandCoins size={18} />
                                </span>
                                <div style={{ minWidth: 0 }}>
                                  <div className="bold title">Payback</div>
                                  {s.note && (
                                    <div className="tiny muted ellipsis" style={{ maxWidth: 260 }}>
                                      {s.note}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {formatDate(s.date)}
                              {s.time && <div className="tiny muted">{formatTime(s.time)}</div>}
                            </td>
                            <td>{name(s.fromId)}</td>
                            <td>
                              <div className="row" style={{ gap: 8 }}>
                                <Avatar user={userMap.get(s.toId)} size="xs" />
                                {name(s.toId)}
                              </div>
                            </td>
                            <td>{s.status === 'void' ? <span className="badge">Cancelled</span> : <span className="badge pos">Payback</span>}</td>
                            <td className="r bold amount">{formatINR(s.amount)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pager page={paged.page} pages={paged.pages} onChange={goPage} />
              </div>

              <div className="card flush only-mobile">
                <div className="list list-anim" key={`${view}-${paged.page}`}>
                  {paged.items.map((it) =>
                    it.kind === 'bill' ? (
                      <ExpenseRow key={`e${it.e.id}`} e={it.e} />
                    ) : (
                      <button type="button" key={`s${it.s.id}`} className={`list-item ${it.s.status === 'void' ? 'voided' : ''}`} onClick={() => detail.show(it.s.id)}>
                        <span className="cat-icon" style={{ background: 'var(--pos-soft)', color: 'var(--pos)' }}>
                          <HandCoins size={19} />
                        </span>
                        <div className="grow">
                          <div className="title">
                            {name(it.s.fromId)} gave money to {name(it.s.toId)}
                          </div>
                          <div className="meta">
                            {relativeDay(it.s.date)}
                            {it.s.time && ` · ${formatTime(it.s.time)}`} · {it.s.status === 'void' ? 'Cancelled payback' : 'Payback'}
                            {it.s.note && ` · ${it.s.note}`}
                          </div>
                        </div>
                        <div className="right">
                          <div className={`amount ${it.s.status === 'void' ? '' : 'amt-pos'}`}>{formatINR(it.s.amount)}</div>
                        </div>
                      </button>
                    ),
                  )}
                </div>
                <Pager page={paged.page} pages={paged.pages} onChange={goPage} />
              </div>
            </>
          )}
        </>
      )}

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
