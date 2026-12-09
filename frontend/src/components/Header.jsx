import {
  ArrowLeftRight,
  Download,
  FolderPlus,
  LogOut,
  Plus,
  Settings2,
  Ticket,
} from 'lucide-react';
import { ThemeToggle } from './ThemeToggle.jsx';
import { api } from '../api/client.js';

export function Header({
  user,
  myRole,
  demoEnabled,
  groups,
  activeGroupId,
  onSelectGroup,
  onOpenNewGroup,
  onOpenJoinGroup,
  onOpenGroupSettings,
  onOpenAddExpense,
  onSwitchDemo,
  onLogout,
  apiHealthy,
  hasActiveGroup,
}) {
  const canManageGroup = myRole === 'owner' || myRole === 'admin';
  const canWriteLedger = myRole && myRole !== 'viewer';
  const nextDemoTarget = user?.email === 'aarav@splitsense.dev' ? 'maya' : 'aarav';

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
          {user && (
            <>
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
                <span className="hide-sm">New Group</span>
              </button>

              <button
                type="button"
                className="btn-ghost icon-text-btn"
                onClick={onOpenJoinGroup}
                title="Join group with invite code"
              >
                <Ticket size={16} aria-hidden="true" />
                <span className="hide-md">Join Code</span>
              </button>

              {hasActiveGroup && (
                <>
                  {canManageGroup && (
                    <button
                      type="button"
                      className="btn-ghost icon-btn"
                      onClick={onOpenGroupSettings}
                      aria-label="Group settings"
                      title="Group settings"
                    >
                      <Settings2 size={17} aria-hidden="true" />
                    </button>
                  )}

                  <a
                    href={api.getExportCsvUrl(activeGroupId)}
                    className="btn-ghost icon-text-btn link-btn"
                    download
                  >
                    <Download size={16} aria-hidden="true" />
                    <span className="hide-md">CSV</span>
                  </a>

                  {canWriteLedger && (
                    <button
                      type="button"
                      className="btn-primary icon-text-btn"
                      onClick={onOpenAddExpense}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Add Expense</span>
                    </button>
                  )}
                </>
              )}

              <div className="user-menu-pill">
                <span className="user-name-txt">{user.name}</span>
                {myRole && <span className={`role-badge role-${myRole}`}>{myRole}</span>}
              </div>

              {user.isDemo && demoEnabled && (
                <button
                  type="button"
                  className="btn-soft btn-sm icon-text-btn"
                  onClick={() => onSwitchDemo(nextDemoTarget)}
                  title={`Switch demo user to ${nextDemoTarget === 'maya' ? 'Maya (Member)' : 'Aarav (Owner)'}`}
                >
                  <ArrowLeftRight size={14} aria-hidden="true" />
                  <span className="hide-md">
                    Switch to {nextDemoTarget === 'maya' ? 'Maya' : 'Aarav'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="btn-ghost icon-btn"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={16} aria-hidden="true" />
              </button>
            </>
          )}

          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
