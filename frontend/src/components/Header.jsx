import { Download, FolderPlus, Plus, Settings2 } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle.jsx';
import { api } from '../api/client.js';

export function Header({
  groups,
  activeGroupId,
  onSelectGroup,
  onOpenNewGroup,
  onOpenGroupSettings,
  onOpenAddExpense,
  apiHealthy,
  hasActiveGroup,
}) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
              <rect width="32" height="32" rx="8" fill="currentColor" />
              <path
                d="M9 11h14M9 16h10M9 21h14"
                stroke="#ffffff"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="23" cy="16" r="2.75" fill="#34d399" />
            </svg>
          </div>
          <div>
            <div className="brand-title-row">
              <span className="brand-name">SplitSense</span>
              <span
                className={`status-pill ${apiHealthy ? 'online' : 'offline'}`}
                title={apiHealthy ? 'SQLite Ledger API connected' : 'API unreachable'}
              >
                <span className="status-dot" aria-hidden="true" />
                {apiHealthy ? 'API Live' : 'Offline'}
              </span>
            </div>
            <p className="brand-tagline">
              Ledger-sourced expense splitting &amp; minimum cash flow optimizer
            </p>
          </div>
        </div>

        <nav className="header-controls" aria-label="Workspace controls">
          {groups.length > 0 && (
            <div className="group-picker">
              <label htmlFor="group-switcher" className="visually-hidden">
                Active workspace group
              </label>
              <select
                id="group-switcher"
                value={activeGroupId ?? ''}
                onChange={(e) => onSelectGroup(Number(e.target.value))}
                className="group-select"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.currency})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn-secondary icon-text-btn"
            onClick={onOpenNewGroup}
          >
            <FolderPlus size={16} aria-hidden="true" />
            <span>New Group</span>
          </button>

          {hasActiveGroup && (
            <>
              <button
                type="button"
                className="btn-ghost icon-btn"
                onClick={onOpenGroupSettings}
                aria-label="Group settings"
                title="Group settings"
              >
                <Settings2 size={17} aria-hidden="true" />
              </button>

              <a
                href={api.getExportCsvUrl(activeGroupId)}
                className="btn-ghost icon-text-btn link-btn"
                download
              >
                <Download size={16} aria-hidden="true" />
                <span className="hide-md">Export CSV</span>
              </a>

              <button
                type="button"
                className="btn-primary icon-text-btn"
                onClick={onOpenAddExpense}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Add Expense</span>
              </button>
            </>
          )}

          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
