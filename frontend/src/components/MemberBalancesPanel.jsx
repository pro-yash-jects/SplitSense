import { useState } from 'react';
import { Copy, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { formatCents, formatSignedCents } from '../utils/currency.js';

export function MemberBalancesPanel({
  dashboard,
  focusedMemberId,
  onSelectMember,
  onAddMember,
  onUpdateMemberRole,
  onRemoveMember,
  onRotateInvite,
  onCopyInvite,
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const [submitting, setSubmitting] = useState(false);
  const [nameError, setNameError] = useState('');

  const { group, members, ledger, myMembership } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;
  const canManageMembers = myMembership?.role === 'owner' || myMembership?.role === 'admin';
  const isOwner = myMembership?.role === 'owner';

  const memberMetaById = new Map(members.map((m) => [m.id, m]));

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
      await onAddMember({ name: trimmed, email: email.trim() || undefined, role });
      setName('');
      setEmail('');
      setRole('member');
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
            Members, Roles &amp; Balances
          </h2>
          <p className="card-subtitle">Click a member to inspect individual position</p>
        </div>
      </div>

      {group.inviteCode && (
        <div className="invite-box">
          <div>
            <span className="stat-lbl">Group Invite Code</span>
            <div className="invite-code-val mono">{group.inviteCode}</div>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn-soft btn-sm icon-text-btn"
              onClick={() => onCopyInvite(group.inviteCode)}
            >
              <Copy size={13} aria-hidden="true" />
              <span>Copy</span>
            </button>
            {canManageMembers && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Rotate invite code"
                title="Generate new invite code"
                onClick={onRotateInvite}
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {canManageMembers && (
        <form onSubmit={handleSubmit} className="add-member-stack" noValidate>
          <div className="inline-add-form">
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
            </div>
            <button type="submit" className="btn-primary icon-text-btn" disabled={submitting}>
              <UserPlus size={16} aria-hidden="true" />
              <span>{submitting ? 'Adding…' : 'Add'}</span>
            </button>
          </div>
          <div className="member-link-row">
            <label htmlFor="new-member-email" className="visually-hidden">
              Optional user email to link account
            </label>
            <input
              id="new-member-email"
              type="email"
              placeholder="Optional: registered user email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label htmlFor="new-member-role" className="visually-hidden">
              Member role
            </label>
            <select
              id="new-member-role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              disabled={!email.trim()}
              title={email.trim() ? 'Role for linked user' : 'Enter a user email to assign RBAC role'}
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>
          {nameError && (
            <div id="new-member-err" className="field-error">
              {nameError}
            </div>
          )}
        </form>
      )}

      {members.length === 0 ? (
        <div className="empty-state">
          <p>No members in this group yet.</p>
        </div>
      ) : (
        <ul className="member-balance-list">
          {ledger.memberBalances.map((b) => {
            const meta = memberMetaById.get(b.memberId);
            const isSelected = focusedMemberId === b.memberId;
            const isMe = myMembership?.memberId === b.memberId;
            const barWidth = Math.round((Math.abs(b.netCents) / maxAbsNet) * 100);
            const hasActivity =
              b.expensesPaidCount > 0 ||
              b.expensesParticipatedCount > 0 ||
              b.settlementsPaidCents > 0 ||
              b.settlementsReceivedCents > 0;
            const canEditRole =
              canManageMembers &&
              meta?.userId &&
              !isMe &&
              (isOwner || meta.role !== 'owner');
            const canDelete = canManageMembers && !hasActivity && meta?.role !== 'owner';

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
                      <span className="member-name-tags">
                        <span className="member-name">{b.name}</span>
                        {isMe && <span className="you-tag">You</span>}
                        {meta?.userId ? (
                          <span className={`role-badge role-${meta.role}`}>{meta.role}</span>
                        ) : (
                          <span className="role-badge role-guest">guest</span>
                        )}
                      </span>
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

                {canEditRole && (
                  <select
                    aria-label={`Role for ${b.name}`}
                    className="role-inline-select"
                    value={meta.role}
                    onChange={(e) => onUpdateMemberRole(b.memberId, e.target.value)}
                  >
                    {isOwner && <option value="owner">owner</option>}
                    <option value="admin">admin</option>
                    <option value="member">member</option>
                    <option value="viewer">viewer</option>
                  </select>
                )}

                {canDelete && (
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
