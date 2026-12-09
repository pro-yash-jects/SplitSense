import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

function getSystemScheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getStoredScheme() {
  try {
    const val = localStorage.getItem('color-scheme');
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyMetaScheme(stored) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = stored ?? 'light dark';
  }
}

/**
 * Two-state color-scheme toggle:
 * Switches between the opposite of the currently rendered scheme and reverts
 * to System default when toggled back to match OS preference.
 */
export function ThemeToggle() {
  const [stored, setStored] = useState(getStoredScheme);
  const [systemScheme, setSystemScheme] = useState(getSystemScheme);

  const renderedScheme = stored ?? systemScheme;

  useEffect(() => {
    applyMetaScheme(stored);
  }, [stored]);

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e) => setSystemScheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onSystemChange);

    const onStorage = (e) => {
      if (e.key === 'color-scheme') {
        setStored(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null);
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      mq.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const handleToggle = () => {
    const target = renderedScheme === 'dark' ? 'light' : 'dark';
    const nextStored = target === systemScheme ? null : target;

    try {
      if (nextStored) {
        localStorage.setItem('color-scheme', nextStored);
      } else {
        localStorage.removeItem('color-scheme');
      }
    } catch {
      // Proceed even if storage is blocked
    }
    setStored(nextStored);
    applyMetaScheme(nextStored);
  };

  const nextLabel =
    renderedScheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <button
      type="button"
      className="btn-ghost icon-text-btn"
      onClick={handleToggle}
      aria-label={nextLabel}
      aria-pressed={stored !== null}
      title={stored ? `Theme pinned to ${stored} (click to toggle)` : `Following system (${systemScheme})`}
    >
      {renderedScheme === 'dark' ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
      <span className="hide-sm">{renderedScheme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  );
}
