import { useEffect, useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog.jsx';

export function GroupModal({
  open,
  mode, // 'create' | 'edit' | 'delete'
  onClose,
  activeGroup,
  canDelete = true,
  currencies,
  presets,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [selectedPreset, setSelectedPreset] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setSaving(false);

    if (mode === 'edit' && activeGroup) {
      setName(activeGroup.name);
      setDescription(activeGroup.description || '');
      setCurrency(activeGroup.currency || 'USD');
    } else {
      setName('');
      setDescription('');
      setCurrency('USD');
      setSelectedPreset('');
    }
  }, [open, mode, activeGroup]);

  const handleSelectPreset = (preset) => {
    setSelectedPreset(preset.key);
    setName(preset.name);
    setDescription(preset.description);
    setCurrency(preset.currency);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (mode === 'delete') {
      setSaving(true);
      try {
        await onDeleteGroup(activeGroup.id);
        onClose();
      } catch (err) {
        setFormError(err.message);
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!name.trim()) {
      setFormError('Group name is required.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'create') {
        await onCreateGroup({
          name: name.trim(),
          description: description.trim(),
          currency,
          ...(selectedPreset ? { preset: selectedPreset } : {}),
        });
      } else if (mode === 'edit') {
        await onUpdateGroup(activeGroup.id, {
          name: name.trim(),
          description: description.trim(),
          currency,
        });
      }
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (mode === 'delete') {
    return (
      <ModalDialog
        open={open}
        onClose={onClose}
        title={`Delete "${activeGroup?.name}"?`}
        subtitle="This permanently removes all members, expenses, and settlements in this workspace."
        maxWidth="440px"
      >
        <form onSubmit={handleSubmit} className="modal-form">
          {formError && (
            <div role="alert" className="form-alert-error">
              {formError}
            </div>
          )}
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose} autoFocus>
              Cancel
            </button>
            <button type="submit" className="btn-danger icon-text-btn" disabled={saving}>
              <Trash2 size={15} aria-hidden="true" />
              <span>{saving ? 'Deleting…' : 'Delete Group'}</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    );
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'Create Expense Group' : 'Workspace Settings'}
      subtitle={
        mode === 'create'
          ? 'Start from scratch or load a realistic multi-split demo scenario.'
          : 'Update workspace name, description, or display currency.'
      }
      maxWidth="540px"
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        {formError && (
          <div role="alert" className="form-alert-error">
            {formError}
          </div>
        )}

        {mode === 'create' && presets.length > 0 && (
          <div className="preset-picker">
            <div className="preset-label">
              <Sparkles size={14} aria-hidden="true" />
              <span>Quick-load demo dataset (optional)</span>
            </div>
            <div className="preset-grid">
              {presets.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`preset-card ${selectedPreset === p.key ? 'active' : ''}`}
                  aria-pressed={selectedPreset === p.key}
                  onClick={() =>
                    selectedPreset === p.key
                      ? setSelectedPreset('')
                      : handleSelectPreset(p)
                  }
                >
                  <strong>{p.name}</strong>
                  <span className="exp-date">
                    {p.memberCount} members · {p.expenseCount} expenses · {p.currency}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="grp-name">
              Group Name <span aria-hidden="true">*</span>
            </label>
            <input
              id="grp-name"
              type="text"
              placeholder="e.g., Tokyo Trip 2026"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div className="field">
            <label htmlFor="grp-currency">Currency</label>
            <select
              id="grp-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol}) — {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="grp-desc">Description</label>
          <input
            id="grp-desc"
            type="text"
            placeholder="Shared trip, apartment bills, or team event"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="modal-actions">
          {mode === 'edit' && activeGroup && canDelete && (
            <button
              type="button"
              className="btn-danger-ghost"
              style={{ marginInlineEnd: 'auto' }}
              onClick={() => onDeleteGroup('TRIGGER_DELETE_CONFIRM')}
            >
              Delete Group
            </button>
          )}
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : mode === 'create' ? 'Create Group' : 'Save Settings'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
