import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export function ToastRegion({ toasts, onDismiss }) {
  const latestMessage = toasts.length > 0 ? toasts[toasts.length - 1].message : '';

  return (
    <>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {latestMessage}
      </div>

      {toasts.length > 0 && (
        <div className="toast-stack" role="region" aria-label="Notifications">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`toast-card ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}
            >
              {toast.type === 'error' ? (
                <AlertCircle size={18} aria-hidden="true" className="toast-icon" />
              ) : (
                <CheckCircle2 size={18} aria-hidden="true" className="toast-icon" />
              )}
              <div className="toast-text">{toast.message}</div>
              <button
                type="button"
                className="icon-btn toast-close"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
