import { ArrowRightLeft, Receipt, Users, Wallet } from 'lucide-react';
import { formatCents } from '../utils/currency.js';

export function KpiStrip({ dashboard }) {
  const { group, members, expenses, ledger } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;
  const { metrics } = ledger;

  const avgPerMember =
    members.length > 0 ? Math.round(metrics.totalSpendCents / members.length) : 0;

  return (
    <section className="kpi-grid" aria-label="Group summary metrics">
      <article className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-label">Total Group Spend</span>
          <Receipt size={17} className="kpi-icon" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular-nums">
          {formatCents(metrics.totalSpendCents, currency, digits)}
        </div>
        <div className="kpi-meta">
          {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'} · avg{' '}
          <span className="tabular-nums">{formatCents(avgPerMember, currency, digits)}</span>/person
        </div>
      </article>

      <article className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-label">Unsettled Volume</span>
          <Wallet size={17} className="kpi-icon" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular-nums">
          {formatCents(metrics.totalUnsettledCents, currency, digits)}
        </div>
        <div className="kpi-meta">
          {formatCents(metrics.totalSettledCents, currency, digits)} already settled
        </div>
      </article>

      <article className="kpi-card kpi-highlight">
        <div className="kpi-head">
          <span className="kpi-label">Debt Simplification</span>
          <ArrowRightLeft size={17} className="kpi-icon accent" aria-hidden="true" />
        </div>
        <div className="kpi-value-row">
          <span className="kpi-value tabular-nums">
            {metrics.rawTransactionCount} → {metrics.simplifiedTransactionCount}
          </span>
          {metrics.reductionPercent > 0 && (
            <span className="badge-success tabular-nums">
              {metrics.reductionPercent}% fewer transfers
            </span>
          )}
        </div>
        <div className="kpi-meta">
          {metrics.algorithmUsed === 'exact-subset-dp' ? 'Optimal subset DP' : 'Greedy cash-flow'} ·{' '}
          <span className="mono">{metrics.executionTimeMs}ms</span>
        </div>
      </article>

      <article className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-label">Group Members</span>
          <Users size={17} className="kpi-icon" aria-hidden="true" />
        </div>
        <div className="kpi-value tabular-nums">{members.length}</div>
        <div className="kpi-meta">
          {ledger.memberBalances.filter((m) => m.netCents > 0).length} creditors ·{' '}
          {ledger.memberBalances.filter((m) => m.netCents < 0).length} debtors
        </div>
      </article>
    </section>
  );
}
