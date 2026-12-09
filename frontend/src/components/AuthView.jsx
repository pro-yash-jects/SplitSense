import { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';

export function AuthView({ demoEnabled, demoAccounts, onLogin, onRegister, onDemoLogin }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && !name.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    if (!password || (mode === 'register' && password.length < 8)) {
      setError(
        mode === 'register'
          ? 'Password must be at least 8 characters.'
          : 'Enter your password.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin({ email: email.trim(), password });
      } else {
        await onRegister({ name: name.trim(), email: email.trim(), password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async (accountKey) => {
    setError('');
    setSubmitting(true);
    try {
      await onDemoLogin(accountKey);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="auth-layout" aria-labelledby="auth-hero-heading">
      <div className="auth-hero card">
        <div className="auth-pill">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>SQLite WAL Ledger · RBAC · Minimum Cash Flow</span>
        </div>
        <h1 id="auth-hero-heading" className="auth-hero-title">
          Split group expenses with exact cent precision and zero payment clutter.
        </h1>
        <p className="auth-hero-copy">
          SplitSense derives every balance from an immutable expense and settlement ledger, prevents
          duplicate entries with idempotency keys, and uses bitmask dynamic programming to minimize
          total repayments.
        </p>

        <ul className="auth-highlights">
          <li>
            <strong>Role-Based Access Control</strong>
            <span>Owner, Admin, Member &amp; Viewer permissions with shareable invite codes.</span>
          </li>
          <li>
            <strong>Optimal Debt Simplification</strong>
            <span>Collapses circular and multi-hop debts into the minimum transfer graph.</span>
          </li>
          <li>
            <strong>Recurring Bills &amp; Idempotent API</strong>
            <span>Automate monthly rent/utilities and guard writes with Idempotency-Key replay.</span>
          </li>
        </ul>
      </div>

      <div className="auth-card card">
        <div className="segmented-control auth-mode-switch" role="group" aria-label="Authentication mode">
          <button
            type="button"
            className={`seg-btn ${mode === 'login' ? 'active' : ''}`}
            aria-pressed={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`seg-btn ${mode === 'register' ? 'active' : ''}`}
            aria-pressed={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Create Account
          </button>
        </div>

        <h2 className="auth-form-title">
          {mode === 'login' ? 'Sign in to SplitSense' : 'Create your SplitSense account'}
        </h2>

        <form onSubmit={handleSubmit} className="modal-form" noValidate>
          {error && (
            <div role="alert" className="form-alert-error">
              {error}
            </div>
          )}

          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-fullname">
                Full name <span aria-hidden="true">*</span>
              </label>
              <input
                id="auth-fullname"
                name="fullname"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                required
                placeholder="Jordan Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">
              Email address <span aria-hidden="true">*</span>
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">
              Password <span aria-hidden="true">*</span>
            </label>
            {mode === 'register' && (
              <span id="pwd-hint" className="hint-text">
                At least 8 characters.
              </span>
            )}
            <div className="password-input-wrap">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                enterKeyHint="done"
                minLength={mode === 'register' ? 8 : undefined}
                aria-describedby={mode === 'register' ? 'pwd-hint' : undefined}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="icon-btn password-toggle"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button type="submit" className="btn-primary auth-submit-btn" disabled={submitting}>
            <KeyRound size={16} aria-hidden="true" />
            <span>
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </span>
          </button>
        </form>

        {demoEnabled && demoAccounts?.length > 0 && (
          <div className="demo-access-box">
            <div className="demo-access-header">
              <Sparkles size={15} aria-hidden="true" />
              <span>Instant Demo Access (Explore RBAC)</span>
            </div>
            <p className="exp-date">
              Try Owner vs Member permissions on the seeded Lake Tahoe Weekend workspace:
            </p>
            <div className="demo-btn-stack">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.key}
                  type="button"
                  className="btn-secondary demo-login-btn"
                  disabled={submitting}
                  onClick={() => handleDemo(acc.key)}
                >
                  <UserCheck size={15} aria-hidden="true" />
                  <span>
                    Continue as <strong>{acc.name}</strong> ({acc.roleLabel})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
