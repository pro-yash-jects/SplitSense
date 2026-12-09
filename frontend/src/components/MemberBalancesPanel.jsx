import { useState } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import { formatCents, formatSignedCents } from '../utils/currency.js';

export function MemberBalancesPanel({
  dashboard,
  focusedMemberId,
  onSelectMember,
  onAddMember,
  onRemoveMember,
}) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState('');

  const { group, members, ledger } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;

  const maxAbsNet = Math.max(
    1,
    ...ledger.memberBalances.map((b) => Math.abs(b.netCents)),
  );

  const selectedBalance = focusedMemberId
    ? ledger.memberBalances.find((b) => b.memberId === focusedMemberId)
    : null;

  const selectedOwes = focusedMemberId
    ? ledger.simplifiedDebts.filter((d) => d.fromMemberId === focusedMemberId)
    : [];
  const selectedReceives = focusedMemberId
    ? ledger.simplifiedDebts.filter((d) => d.toMemberId === focusedMemberId)
    : [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Enter a member name.');
      return;
    }
    setSubmitting(true);
    setNameError('');
    try {
      await onAddMember(trimmed);
      setName('');
    } catch (err) {
      setNameError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card members-card" aria-labelledby="members-balances-heading">
      <div className="card-header">
        <div>
          <h2 id="members-balances-heading" className="card-title">
            Member Net Balances
          </h2>
          <p className="card-subtitle">Click a member to inspect individual position</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="inline-add-form" noValidate>
        <div className="inline-input-wrap">
          <label htmlFor="new-member-name" className="visually-hidden">
            New member name
          </label>
          <input
            id="new-member-name"
            type="text"
            placeholder="Add member (e.g., Jordan)"
            value={name}
            maxLength={50}
            aria-invalid={nameError ? 'true' : 'false'}
            aria-describedby={nameError ? 'new-member-err' : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
          />
          {nameError && (
            <div id="new-member-err" className="field-error">
              {nameError}
            </div>
          )}
        </div>
        <button type="submit" className="btn-primary icon-text-btn" disabled={submitting}>
          <UserPlus size={16} aria-hidden="true" />
          <span>{submitting ? 'Adding…' : 'Add'}</span>
        </button>
      </form>

      {members.length === 0 ? (
        <div className="empty-state">
          <p>No members in this group yet.</p>
        </div>
      ) : (
        <ul className="member-balance-list">
          {ledger.memberBalances.map((b) => {
            const isSelected = focusedMemberId === b.memberId;
            const barWidth = Math.round((Math.abs(b.netCents) / maxAbsNet) * 100);
            const hasActivity =
              b.expensesPaidCount > 0 ||
              b.expensesParticipatedCount > 0 ||
              b.settlementsPaidCents > 0 ||
              b.settlementsReceivedCents > 0;

            return (
              <li
                key={b.memberId}
                className={`member-balance-row ${isSelected ? 'selected' : ''}`}
              >
                <button
                  type="button"
                  className="member-select-btn"
                  aria-pressed={isSelected}
                  onClick={() => onSelectMember(isSelected ? null : b.memberId)}
                >
                  <span
                    className="avatar-badge"
                    style={{ backgroundColor: b.avatarColor || '#4f46e5' }}
                    aria-hidden="true"
                  >
                    {b.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="member-info-col">
                    <div className="member-name-row">
                      <span className="member-name">{b.name}</span>
                      <span
                        className={`net-pill tabular-nums ${
                          b.netCents > 0 ? 'pos' : b.netCents < 0 ? 'neg' : 'zero'
                        }`}
                      >
                        {formatSignedCents(b.netCents, currency, digits)}
                      </span>
                    </div>
                    <div className="balance-bar-track" aria-hidden="true">
                      <div
                        className={`balance-bar-fill ${
                          b.netCents > 0 ? 'pos' : b.netCents < 0 ? 'neg' : 'zero'
                        }`}
                        style={{ width: `${b.netCents === 0 ? 0 : Math.max(6, barWidth)}%` }}
                      />
                    </div>
                  </div>
                </button>

                {!hasActivity && (
                  <button
                    type="button"
                    className="icon-btn danger-hover"
                    aria-label={`Remove ${b.name}`}
                    title={`Remove ${b.name}`}
                    onClick={() => onRemoveMember(b)}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {selectedBalance && (
        <div className="member-inspector" aria-live="polite">
          <div className="inspector-header">
            <h3>{selectedBalance.name}&rsquo;s Ledger Breakdown</h3>
            <button
              type="button"
              className="btn-link"
              onClick={() => onSelectMember(null)}
            >
              Clear filter
            </button>
          </div>
          <div className="inspector-stats">
            <div>
              <span className="stat-lbl">Paid Out</span>
              <strong className="tabular-nums">
                {formatCents(selectedBalance.totalPaidCents, currency, digits)}
              </strong>
            </div>
            <div>
              <span className="stat-lbl">Fair Share</span>
              <strong className="tabular-nums">
                {formatCents(selectedBalance.totalShareCents, currency, digits)}
              </strong>
            </div>
            <div>
              <span className="stat-lbl">Settled</span>
              <strong className="tabular-nums">
                {formatCents(
                  selectedBalance.settlementsPaidCents - selectedBalance.settlementsReceivedCents,
                  currency,
                  digits,
                )}
              </strong>
            </div>
          </div>

          <div className="inspector-lists">
            {selectedOwes.length > 0 && (
              <div className="inspector-sublist">
                <span className="sublist-title debtor-text">Owes (Simplified)</span>
                {selectedOwes.map((d) => (
                  <div key={d.toMemberId} className="sublist-row">
                    <span>To {d.toName}</span>
                    <strong className="tabular-nums">
                      {formatCents(d.amountCents, currency, digits)}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {selectedReceives.length > 0 && (
              <div className="inspector-sublist">
                <span className="sublist-title creditor-text">Receives (Simplified)</span>
                {selectedReceives.map((d) => (
                  <div key={d.fromMemberId} className="sublist-row">
                    <span>From {d.fromName}</span>
                    <strong className="tabular-nums">
                      {formatCents(d.amountCents, currency, digits)}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            {selectedOwes.length === 0 && selectedReceives.length === 0 && (
              <p className="muted-sm">All balanced — no pending transfers.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
