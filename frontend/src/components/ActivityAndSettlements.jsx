import { ArrowRight, History, Plus, RotateCcw } from 'lucide-react';
import { formatCents } from '../utils/currency.js';

export function ActivityAndSettlements({
  dashboard,
  user,
  onOpenSettlementModal,
  onDeleteSettlement,
}) {
  const { group, settlements, activity, members, myMembership } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;

  const canCreate = myMembership?.role && myMembership.role !== 'viewer';
  const canRevert = (settlement) => {
    if (!myMembership || myMembership.role === 'viewer') return false;
    if (myMembership.role === 'owner' || myMembership.role === 'admin') return true;
    return (
      settlement.createdByUserId === user?.id ||
      settlement.fromMemberId === myMembership.memberId
    );
  };

  return (
    <div className="two-col-grid">
      <section className="card" aria-labelledby="settlements-heading">
        <div className="card-header">
          <div>
            <h2 id="settlements-heading" className="card-title">
              Recorded Settlements
            </h2>
            <p className="card-subtitle">Payments already made between members</p>
          </div>
          {members.length >= 2 && canCreate && (
            <button
              type="button"
              className="btn-primary btn-sm icon-text-btn"
              onClick={onOpenSettlementModal}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Record Payment</span>
            </button>
          )}
        </div>

        {settlements.length === 0 ? (
          <div className="empty-state">
            <p>No settlements recorded yet. Use &ldquo;Settle Up&rdquo; on any debt to log a payment.</p>
          </div>
        ) : (
          <ul className="settlement-history-list">
            {settlements.map((s) => (
              <li key={s.id} className="settlement-history-row">
                <div>
                  <div className="transfer-parties">
                    <strong>{s.fromName}</strong>
                    <ArrowRight size={14} className="transfer-arrow" aria-hidden="true" />
                    <strong>{s.toName}</strong>
                  </div>
                  <div className="exp-date">
                    {s.method} ·{' '}
                    {new Date(s.settledAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    {s.note ? ` · "${s.note}"` : ''}
                  </div>
                </div>
                <div className="transfer-right">
                  <strong className="tabular-nums creditor-text">
                    {formatCents(s.amountCents, currency, digits)}
                  </strong>
                  {canRevert(s) && (
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      aria-label={`Revert settlement from ${s.fromName} to ${s.toName}`}
                      title="Revert settlement"
                      onClick={() => onDeleteSettlement(s)}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="activity-log-heading">
        <div className="card-header">
          <div>
            <h2 id="activity-log-heading" className="card-title">
              Group Audit Timeline
            </h2>
            <p className="card-subtitle">Immutable chronological ledger history</p>
          </div>
          <History size={17} className="kpi-icon" aria-hidden="true" />
        </div>

        {activity.length === 0 ? (
          <div className="empty-state">
            <p>No activity recorded yet.</p>
          </div>
        ) : (
          <ol className="activity-timeline">
            {activity.map((item) => (
              <li key={item.id} className="activity-row">
                <span className="activity-action-badge">{item.action.replace(/_/g, ' ')}</span>
                <p className="activity-summary">{item.summary}</p>
                <time className="exp-date" dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
