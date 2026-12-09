import { useEffect, useMemo, useState } from 'react';
import { ModalDialog } from './ModalDialog.jsx';
import { computeSplitPreview, formatCents, fromMinorUnits } from '../utils/currency.js';

const SPLIT_OPTIONS = [
  { id: 'equal', label: 'Equal' },
  { id: 'exact', label: 'Exact' },
  { id: 'percentage', label: 'Percent %' },
  { id: 'shares', label: 'Shares' },
];

export function ExpenseModal({
  open,
  onClose,
  group,
  members,
  categories,
  editingExpense,
  onSubmit,
}) {
  const digits = group?.currencyConfig?.minorUnitDigits ?? 2;
  const currency = group?.currency || 'USD';

  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('Other');
  const [incurredDate, setIncurredDate] = useState('');
  const [splitType, setSplitType] = useState('equal');
  const [selectedIds, setSelectedIds] = useState([]);
  const [customValues, setCustomValues] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setSaving(false);

    if (editingExpense) {
      setPaidByMemberId(String(editingExpense.paidByMemberId));
      setAmount(fromMinorUnits(editingExpense.amountCents, digits).toFixed(digits));
      setDescription(editingExpense.description);
      setNotes(editingExpense.notes || '');
      setCategory(editingExpense.category || 'Other');
      setIncurredDate(editingExpense.incurredAt.slice(0, 10));
      setSplitType(editingExpense.splitType || 'equal');
      const ids = editingExpense.splits.map((s) => s.memberId);
      setSelectedIds(ids);
      const vals = {};
      for (const s of editingExpense.splits) {
        if (editingExpense.splitType === 'exact') {
          vals[s.memberId] = fromMinorUnits(s.shareCents, digits).toFixed(digits);
        } else {
          vals[s.memberId] = String(s.shareValue);
        }
      }
      setCustomValues(vals);
    } else {
      setPaidByMemberId(members[0] ? String(members[0].id) : '');
      setAmount('');
      setDescription('');
      setNotes('');
      setCategory(categories[0] || 'Other');
      setIncurredDate(new Date().toISOString().slice(0, 10));
      setSplitType('equal');
      setSelectedIds(members.map((m) => m.id));
      const initialVals = {};
      members.forEach((m) => {
        initialVals[m.id] = '1';
      });
      setCustomValues(initialVals);
    }
  }, [open, editingExpense, members, categories, digits]);

  const handleSplitTypeChange = (nextType) => {
    setSplitType(nextType);
    const active = members.filter((m) => selectedIds.includes(m.id));
    const vals = { ...customValues };

    if (nextType === 'percentage' && active.length > 0) {
      const even = (100 / active.length).toFixed(2);
      const sumBeforeLast = Number(even) * (active.length - 1);
      active.forEach((m, i) => {
        vals[m.id] =
          i === active.length - 1 ? (100 - sumBeforeLast).toFixed(2) : even;
      });
    } else if (nextType === 'shares') {
      active.forEach((m) => {
        if (!vals[m.id] || Number(vals[m.id]) <= 0) vals[m.id] = '1';
      });
    } else if (nextType === 'exact') {
      const previewEq = computeSplitPreview({
        amount,
        splitType: 'equal',
        members,
        selectedIds,
        customValues: {},
        minorUnitDigits: digits,
      });
      active.forEach((m) => {
        const c = previewEq.sharesByMember.get(m.id) || 0;
        vals[m.id] = fromMinorUnits(c, digits).toFixed(digits);
      });
    }
    setCustomValues(vals);
  };

  const toggleParticipant = (memberId) => {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    );
  };

  const preview = useMemo(
    () =>
      computeSplitPreview({
        amount,
        splitType,
        members,
        selectedIds,
        customValues,
        minorUnitDigits: digits,
      }),
    [amount, splitType, members, selectedIds, customValues, digits],
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const parsedAmount = Number(amount);
    if (!paidByMemberId) {
      setFormError('Select who paid for this expense.');
      return;
    }
    if (!description.trim()) {
      setFormError('Enter an expense description.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter an amount greater than zero.');
      return;
    }
    if (!preview.valid) {
      setFormError(preview.message || 'Check your split breakdown values.');
      return;
    }

    const payload = {
      paidByMemberId: Number(paidByMemberId),
      amount: parsedAmount,
      description: description.trim(),
      notes: notes.trim(),
      category,
      splitType,
      incurredAt: incurredDate ? new Date(`${incurredDate}T12:00:00Z`).toISOString() : undefined,
    };

    if (splitType === 'equal') {
      payload.participantIds = selectedIds;
    } else if (splitType === 'exact') {
      payload.splits = selectedIds.map((id) => ({
        memberId: id,
        amount: Number(customValues[id] || 0),
      }));
    } else {
      payload.splits = selectedIds.map((id) => ({
        memberId: id,
        value: Number(customValues[id] || 0),
      }));
    }

    setSaving(true);
    try {
      await onSubmit(payload);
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
      title={editingExpense ? 'Edit Expense' : 'Add Shared Expense'}
      subtitle="All splits allocate to exact integer minor units with zero penny drift."
      maxWidth="620px"
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        {formError && (
          <div role="alert" className="form-alert-error">
            {formError}
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="exp-payer">
              Paid By <span aria-hidden="true">*</span>
            </label>
            <select
              id="exp-payer"
              value={paidByMemberId}
              onChange={(e) => setPaidByMemberId(e.target.value)}
              required
            >
              <option value="">-- Select payer --</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="exp-amount">
              Amount ({currency}) <span aria-hidden="true">*</span>
            </label>
            <input
              id="exp-amount"
              type="text"
              inputMode="decimal"
              placeholder={digits === 0 ? '1500' : '45.00'}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              autoFocus
            />
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="exp-description">
              Description <span aria-hidden="true">*</span>
            </label>
            <input
              id="exp-description"
              type="text"
              placeholder="e.g., Lakefront cabin groceries"
              maxLength={160}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="exp-notes">Notes / Receipt Ref (optional)</label>
            <input
              id="exp-notes"
              type="text"
              placeholder="e.g., Invoice #204"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="exp-category">Category</label>
            <select
              id="exp-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="exp-date">Date</label>
            <input
              id="exp-date"
              type="date"
              value={incurredDate}
              onChange={(e) => setIncurredDate(e.target.value)}
            />
          </div>
        </div>

        <fieldset className="split-fieldset">
          <legend>Split Method</legend>
          <div className="radio-pill-row">
            {SPLIT_OPTIONS.map((opt) => (
              <label
                key={opt.id}
                className={`radio-pill ${splitType === opt.id ? 'checked' : ''}`}
              >
                <input
                  type="radio"
                  name="splitType"
                  value={opt.id}
                  checked={splitType === opt.id}
                  onChange={() => handleSplitTypeChange(opt.id)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="participants-fieldset">
          <div className="participants-legend-row">
            <legend>Participants &amp; Share Preview</legend>
            <div className="quick-toggle-links">
              <button
                type="button"
                className="btn-link"
                onClick={() => setSelectedIds(members.map((m) => m.id))}
              >
                All
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" className="btn-link" onClick={() => setSelectedIds([])}>
                None
              </button>
            </div>
          </div>

          <div className="participant-split-list">
            {members.map((m) => {
              const checked = selectedIds.includes(m.id);
              const shareCents = preview.sharesByMember.get(m.id) ?? 0;

              return (
                <div key={m.id} className={`participant-split-row ${checked ? '' : 'excluded'}`}>
                  <label className="checkbox-label-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.id)}
                    />
                    <span>{m.name}</span>
                  </label>

                  {checked && splitType !== 'equal' && (
                    <div className="custom-split-input-wrap">
                      <label htmlFor={`split-val-${m.id}`} className="visually-hidden">
                        {m.name} {splitType} value
                      </label>
                      <input
                        id={`split-val-${m.id}`}
                        type="number"
                        step={splitType === 'shares' ? '0.5' : '0.01'}
                        min="0"
                        value={customValues[m.id] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        className="custom-split-input"
                      />
                      <span className="unit-suffix">
                        {splitType === 'percentage' ? '%' : splitType === 'shares' ? 'x' : currency}
                      </span>
                    </div>
                  )}

                  <span className="preview-share tabular-nums">
                    {checked ? formatCents(shareCents, currency, digits) : '—'}
                  </span>
                </div>
              );
            })}
          </div>

          {!preview.valid && preview.totalCents > 0 && (
            <p className="split-validation-hint">{preview.message}</p>
          )}
        </fieldset>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editingExpense ? 'Save Changes' : 'Save Expense'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
