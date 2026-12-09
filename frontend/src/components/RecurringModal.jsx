import { useEffect, useState } from 'react';
import { ModalDialog } from './ModalDialog.jsx';

export function RecurringModal({
  open,
  onClose,
  group,
  members,
  categories,
  frequencies,
  onSubmit,
}) {
  const currency = group?.currency || 'USD';
  const digits = group?.currencyConfig?.minorUnitDigits ?? 2;

  const [paidByMemberId, setPaidByMemberId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Utilities & Rent');
  const [frequency, setFrequency] = useState('monthly');
  const [nextDueDate, setNextDueDate] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPaidByMemberId(members[0] ? String(members[0].id) : '');
    setAmount('');
    setDescription('');
    setCategory(categories.includes('Utilities & Rent') ? 'Utilities & Rent' : categories[0] || 'Other');
    setFrequency(frequencies.includes('monthly') ? 'monthly' : frequencies[0] || 'monthly');
    setNextDueDate(new Date().toISOString().slice(0, 10));
    setSelectedIds(members.map((m) => m.id));
    setFormError('');
    setSaving(false);
  }, [open, members, categories, frequencies]);

  const toggleMember = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const parsed = Number(amount);
    if (!paidByMemberId) {
      setFormError('Select who pays this recurring bill.');
      return;
    }
    if (!description.trim()) {
      setFormError('Enter a bill description.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('Enter a valid amount greater than zero.');
      return;
    }
    if (selectedIds.length === 0) {
      setFormError('Select at least one participant.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        paidByMemberId: Number(paidByMemberId),
        amount: parsed,
        description: description.trim(),
        category,
        splitType: 'equal',
        participantIds: selectedIds,
        frequency,
        nextDueAt: nextDueDate ? new Date(`${nextDueDate}T12:00:00Z`).toISOString() : undefined,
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
      title="Schedule Recurring Bill"
      subtitle="Automate repeating group costs like rent, fiber internet, or shared subscriptions."
      maxWidth="540px"
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        {formError && (
          <div role="alert" className="form-alert-error">
            {formError}
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="rec-payer">Paid By</label>
            <select
              id="rec-payer"
              value={paidByMemberId}
              onChange={(e) => setPaidByMemberId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="rec-amount">Amount ({currency})</label>
            <input
              id="rec-amount"
              type="text"
              inputMode="decimal"
              placeholder={digits === 0 ? '1500' : '65.00'}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoFocus
              required
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="rec-desc">Description</label>
          <input
            id="rec-desc"
            type="text"
            placeholder="e.g., Gigabit Fiber Internet"
            maxLength={160}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="rec-freq">Frequency</label>
            <select
              id="rec-freq"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
            >
              {frequencies.map((f) => (
                <option key={f} value={f}>
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="rec-due">Next Due Date</label>
            <input
              id="rec-due"
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="rec-cat">Category</label>
          <select
            id="rec-cat"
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

        <fieldset className="participants-fieldset">
          <legend>Split Equally Among</legend>
          <div className="participant-chips">
            {members.map((m) => (
              <label key={m.id} className="checkbox-label-row">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(m.id)}
                  onChange={() => toggleMember(m.id)}
                />
                <span>{m.name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Scheduling…' : 'Create Schedule'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
