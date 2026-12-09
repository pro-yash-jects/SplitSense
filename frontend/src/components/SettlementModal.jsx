import { useEffect, useState } from 'react';
import { ModalDialog } from './ModalDialog.jsx';
import { fromMinorUnits } from '../utils/currency.js';

export function SettlementModal({
  open,
  onClose,
  group,
  members,
  methods,
  prefill,
  onSubmit,
}) {
  const digits = group?.currencyConfig?.minorUnitDigits ?? 2;
  const currency = group?.currency || 'USD';

  const [fromMemberId, setFromMemberId] = useState('');
  const [toMemberId, setToMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Bank Transfer');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setSaving(false);

    if (prefill) {
      setFromMemberId(String(prefill.fromMemberId));
      setToMemberId(String(prefill.toMemberId));
      setAmount(fromMinorUnits(prefill.amountCents, digits).toFixed(digits));
      setNote(`Settling balance with ${prefill.toName}`);
    } else {
      setFromMemberId(members[0] ? String(members[0].id) : '');
      setToMemberId(members[1] ? String(members[1].id) : '');
      setAmount('');
      setNote('');
    }
    setMethod(methods[0] || 'Other');
  }, [open, prefill, members, methods, digits]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const parsed = Number(amount);
    if (!fromMemberId || !toMemberId) {
      setFormError('Select both payer and recipient.');
      return;
    }
    if (fromMemberId === toMemberId) {
      setFormError('Payer and recipient must be different members.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('Settlement amount must be greater than zero.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        fromMemberId: Number(fromMemberId),
        toMemberId: Number(toMemberId),
        amount: parsed,
        method,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Record Settlement Payment"
      subtitle="Logs an actual payment and automatically updates derived group debts."
      maxWidth="480px"
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        {formError && (
          <div role="alert" className="form-alert-error">
            {formError}
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="stl-from">From (Payer)</label>
            <select
              id="stl-from"
              value={fromMemberId}
              onChange={(e) => setFromMemberId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="stl-to">To (Recipient)</label>
            <select
              id="stl-to"
              value={toMemberId}
              onChange={(e) => setToMemberId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="stl-amount">Amount ({currency})</label>
            <input
              id="stl-amount"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className="field">
            <label htmlFor="stl-method">Payment Method</label>
            <select
              id="stl-method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {methods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="stl-note">Note (optional)</label>
          <input
            id="stl-note"
            type="text"
            maxLength={200}
            placeholder="e.g., Paid via Zelle"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Recording…' : 'Record Settlement'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
