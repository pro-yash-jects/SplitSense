import { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { formatCents } from '../utils/currency.js';

const CATEGORY_COLORS = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#db2777',
  '#7c3aed',
  '#0d9488',
  '#64748b',
];

export function ExpenseLedger({
  dashboard,
  user,
  categories,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [payerFilter, setPayerFilter] = useState('ALL');

  const { group, members, expenses, categoryBreakdown, myMembership } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;

  const canCreate = myMembership?.role && myMembership.role !== 'viewer';
  const canModifyExpense = (exp) => {
    if (!myMembership || myMembership.role === 'viewer') return false;
    if (myMembership.role === 'owner' || myMembership.role === 'admin') return true;
    return exp.createdByUserId === user?.id || exp.paidByMemberId === myMembership.memberId;
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (payerFilter !== 'ALL' && e.paidByMemberId !== Number(payerFilter)) return false;
      if (q) {
        const hay = `${e.description} ${e.notes || ''} ${e.paidByName} ${e.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, query, categoryFilter, payerFilter]);

  return (
    <div className="ledger-stack">
      {categoryBreakdown.length > 0 && (
        <section className="card" aria-labelledby="category-spend-heading">
          <div className="card-header">
            <h2 id="category-spend-heading" className="card-title">
              Spending by Category
            </h2>
          </div>
          <div className="stacked-bar" role="img" aria-label="Proportional spending bar by category">
            {categoryBreakdown.map((cat, idx) => (
              <div
                key={cat.category}
                className="stacked-segment"
                style={{
                  width: `${Math.max(2, cat.percent)}%`,
                  backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                }}
                title={`${cat.category}: ${formatCents(cat.amountCents, currency, digits)} (${cat.percent}%)`}
              />
            ))}
          </div>
          <ul className="category-legend">
            {categoryBreakdown.map((cat, idx) => (
              <li key={cat.category} className="legend-item">
                <span
                  className="legend-dot"
                  style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                  aria-hidden="true"
                />
                <span>{cat.category}</span>
                <strong className="tabular-nums">
                  {formatCents(cat.amountCents, currency, digits)} ({cat.percent}%)
                </strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="expenses-ledger-heading">
        <div className="card-header">
          <div>
            <h2 id="expenses-ledger-heading" className="card-title">
              Expenses Ledger
            </h2>
            <p className="card-subtitle">
              Showing {filtered.length} of {expenses.length} recorded expenses
            </p>
          </div>
          {canCreate && (
            <button type="button" className="btn-primary icon-text-btn" onClick={onAddExpense}>
              <Plus size={16} aria-hidden="true" />
              <span>Add Expense</span>
            </button>
          )}
        </div>

        <div role="search" aria-label="Filter expenses" className="filter-bar">
          <div className="search-input-wrap">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <label htmlFor="expense-search" className="visually-hidden">
              Search expenses
            </label>
            <input
              id="expense-search"
              type="search"
              placeholder="Search description, payer, category…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="filter-selects">
            <label htmlFor="category-filter" className="visually-hidden">
              Filter by category
            </label>
            <select
              id="category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <label htmlFor="payer-filter" className="visually-hidden">
              Filter by payer
            </label>
            <select
              id="payer-filter"
              value={payerFilter}
              onChange={(e) => setPayerFilter(e.target.value)}
            >
              <option value="ALL">All Payers</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  Paid by {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>
              {expenses.length === 0
                ? 'No expenses recorded yet. Click "Add Expense" to log your first shared cost.'
                : 'No expenses match the active search/filter criteria.'}
            </p>
          </div>
        ) : (
          <div className="table-wrapper">
            <table className="ledger-table">
              <caption className="visually-hidden">
                Shared expenses ledger with payer, split strategy, and actions
              </caption>
              <thead>
                <tr>
                  <th scope="col">Expense</th>
                  <th scope="col">Category</th>
                  <th scope="col">Paid By</th>
                  <th scope="col">Split</th>
                  <th scope="col" className="num-col">
                    Amount
                  </th>
                  <th scope="col" className="actions-col">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => {
                  const editable = canModifyExpense(exp);
                  return (
                    <tr key={exp.id}>
                      <th scope="row" className="exp-title-cell">
                        <div className="exp-desc">{exp.description}</div>
                        <div className="exp-date">
                          {new Date(exp.incurredAt).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </div>
                      </th>
                      <td>
                        <span className="tag-pill">{exp.category}</span>
                      </td>
                      <td>{exp.paidByName}</td>
                      <td>
                        <span className="split-pill">
                          {exp.splitType} · {exp.splits.length}
                        </span>
                        <div className="split-summary">
                          {exp.splits
                            .map(
                              (s) =>
                                `${s.memberName} (${formatCents(s.shareCents, currency, digits)})`,
                            )
                            .join(', ')}
                        </div>
                      </td>
                      <td className="num-col tabular-nums amount-cell">
                        {formatCents(exp.amountCents, currency, digits)}
                      </td>
                      <td className="actions-col">
                        {editable ? (
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Edit ${exp.description}`}
                              title="Edit expense"
                              onClick={() => onEditExpense(exp)}
                            >
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger-hover"
                              aria-label={`Delete ${exp.description}`}
                              title="Delete expense"
                              onClick={() => onDeleteExpense(exp)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <span
                            className="readonly-lock"
                            title="Only group admins or the expense owner can modify this entry"
                          >
                            <Lock size={14} aria-hidden="true" />
                            <span>Locked</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
