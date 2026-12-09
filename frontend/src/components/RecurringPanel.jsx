import { useEffect, useState } from 'react';
import { CalendarClock, Pause, Play, Plus, RefreshCw, Trash2, Zap } from 'lucide-react';
import { formatCents } from '../utils/currency.js';

export function RecurringPanel({
  dashboard,
  canManage,
  onOpenCreate,
  onTrigger,
  onToggleActive,
  onDelete,
  onProcessDue,
}) {
  const { group, recurring = [] } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const dueCount = recurring.filter(
    (r) => r.active && new Date(r.nextDueAt).getTime() <= nowMs,
  ).length;

  return (
    <section className="card" aria-labelledby="recurring-bills-heading">
      <div className="card-header">
        <div>
          <h2 id="recurring-bills-heading" className="card-title">
            Recurring Bills &amp; Schedules
          </h2>
          <p className="card-subtitle">
            Automate periodic shared expenses ({dueCount} currently due)
          </p>
        </div>

        {canManage && (
          <div className="header-actions-row">
            {dueCount > 0 && (
              <button
                type="button"
                className="btn-secondary btn-sm icon-text-btn"
                onClick={onProcessDue}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Post {dueCount} Due</span>
              </button>
            )}
            <button type="button" className="btn-primary btn-sm icon-text-btn" onClick={onOpenCreate}>
              <Plus size={15} aria-hidden="true" />
              <span>Schedule Bill</span>
            </button>
          </div>
        )}
      </div>

      {recurring.length === 0 ? (
        <div className="empty-state">
          <CalendarClock size={26} aria-hidden="true" style={{ marginBottom: '0.5rem' }} />
          <p>No recurring bills scheduled yet.</p>
        </div>
      ) : (
        <ul className="recurring-list">
          {recurring.map((rec) => {
            const isDue = rec.active && new Date(rec.nextDueAt).getTime() <= nowMs;
            return (
              <li key={rec.id} className={`recurring-row ${rec.active ? '' : 'paused'}`}>
                <div className="recurring-info">
                  <div className="recurring-title-line">
                    <strong>{rec.description}</strong>
                    <span className="tag-pill">{rec.frequency}</span>
                    <span className="tag-pill">{rec.category}</span>
                    {!rec.active && <span className="tag-pill">Paused</span>}
                    {isDue && <span className="badge-warning">Due Now</span>}
                  </div>
                  <div className="exp-date">
                    Paid by <strong>{rec.paidByName}</strong> · Next due{' '}
                    {new Date(rec.nextDueAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    {rec.lastGeneratedAt &&
                      ` · Last posted ${new Date(rec.lastGeneratedAt).toLocaleDateString()}`}
                  </div>
                </div>

                <div className="transfer-right">
                  <strong className="tabular-nums transfer-amount">
                    {formatCents(rec.amountCents, currency, digits)}
                  </strong>

                  {canManage && (
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn-soft btn-sm icon-text-btn"
                        onClick={() => onTrigger(rec)}
                        title="Post an occurrence right now"
                      >
                        <Zap size={14} aria-hidden="true" />
                        <span>Post Now</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={rec.active ? `Pause ${rec.description}` : `Resume ${rec.description}`}
                        title={rec.active ? 'Pause schedule' : 'Resume schedule'}
                        onClick={() => onToggleActive(rec)}
                      >
                        {rec.active ? (
                          <Pause size={15} aria-hidden="true" />
                        ) : (
                          <Play size={15} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger-hover"
                        aria-label={`Delete ${rec.description}`}
                        title="Delete schedule"
                        onClick={() => onDelete(rec)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
