import { useEffect, useState } from 'react';
import { ModalDialog } from './ModalDialog.jsx';

export function JoinGroupModal({ open, onClose, onJoin }) {
  const [inviteCode, setInviteCode] = useState('');
  const [formError, setFormError] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!open) return;
    setInviteCode('');
    setFormError('');
    setJoining(false);
  }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const code = inviteCode.trim().toUpperCase();
    if (!code) {
      setFormError('Enter a group invite code (e.g., SS-ABCD-EFGH).');
      return;
    }

    setJoining(true);
    try {
      await onJoin(code);
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Join Group via Invite Code"
      subtitle="Enter a shareable invite code from a group owner or admin."
      maxWidth="440px"
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        {formError && (
          <div role="alert" className="form-alert-error">
            {formError}
          </div>
        )}
        <div className="field">
          <label htmlFor="join-invite-code">Invite Code</label>
          <input
            id="join-invite-code"
            type="text"
            className="mono"
            placeholder="SS-XXXX-XXXX"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            autoFocus
            required
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={joining}>
            {joining ? 'Joining…' : 'Join Workspace'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
