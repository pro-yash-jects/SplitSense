import { useCallback, useEffect, useRef, useState } from 'react';
import { FolderPlus, History, LayoutDashboard, Receipt, Sparkles } from 'lucide-react';
import { api } from './api/client.js';
import { Header } from './components/Header.jsx';
import { KpiStrip } from './components/KpiStrip.jsx';
import { Tabs } from './components/Tabs.jsx';
import { DebtGraphCard } from './components/DebtGraphCard.jsx';
import { MemberBalancesPanel } from './components/MemberBalancesPanel.jsx';
import { ExpenseLedger } from './components/ExpenseLedger.jsx';
import { ActivityAndSettlements } from './components/ActivityAndSettlements.jsx';
import { ExpenseModal } from './components/ExpenseModal.jsx';
import { SettlementModal } from './components/SettlementModal.jsx';
import { GroupModal } from './components/GroupModal.jsx';
import { ToastRegion } from './components/ToastRegion.jsx';
import './App.css';

const DEFAULT_CATEGORIES = [
  'Food & Dining',
  'Travel & Transit',
  'Lodging',
  'Utilities & Rent',
  'Entertainment',
  'Groceries',
  'Shopping',
  'Other',
];

const DEFAULT_METHODS = [
  'Cash',
  'Bank Transfer',
  'UPI',
  'Card',
  'PayPal / Venmo',
  'Other',
];

export function App() {
  const [apiHealthy, setApiHealthy] = useState(true);
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [metadata, setMetadata] = useState({
    currencies: [{ code: 'USD', symbol: '$', name: 'US Dollar', minorUnitDigits: 2 }],
    categories: DEFAULT_CATEGORIES,
    settlementMethods: DEFAULT_METHODS,
    presets: [],
  });

  const [activeTab, setActiveTab] = useState('overview');
  const [focusedMemberId, setFocusedMemberId] = useState(null);

  const [expenseModalState, setExpenseModalState] = useState({ open: false, editing: null });
  const [settlementModalState, setSettlementModalState] = useState({ open: false, prefill: null });
  const [groupModalState, setGroupModalState] = useState({ open: false, mode: 'create' });

  const [toasts, setToasts] = useState([]);
  const toastIdRef = useRef(0);

  const pushToast = useCallback((message, type = 'success') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadGroupDashboard = useCallback(async (groupId) => {
    const data = await api.getGroupDashboard(groupId);
    setDashboard(data);
    setActiveGroupId(groupId);
    setFocusedMemberId(null);
    try {
      localStorage.setItem('splitsense:activeGroupId', String(groupId));
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshBootstrap = useCallback(
    async (preferredGroupId = null) => {
      try {
        setLoading(true);
        const [, metaRes, groupsRes] = await Promise.all([
          api.getHealth(),
          api.getMetadata(),
          api.listGroups(),
        ]);

        setApiHealthy(true);
        setMetadata(metaRes);
        const groupList = groupsRes.groups || [];
        setGroups(groupList);

        if (groupList.length === 0) {
          setDashboard(null);
          setActiveGroupId(null);
          return;
        }

        let storedId = null;
        try {
          storedId = Number(localStorage.getItem('splitsense:activeGroupId'));
        } catch {
          storedId = null;
        }

        const target =
          groupList.find((g) => g.id === preferredGroupId) ||
          groupList.find((g) => g.id === storedId) ||
          groupList[0];

        await loadGroupDashboard(target.id);
      } catch (err) {
        setApiHealthy(false);
        pushToast(err.message || 'Unable to connect to SplitSense API', 'error');
      } finally {
        setLoading(false);
      }
    },
    [loadGroupDashboard, pushToast],
  );

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  const syncGroupsList = async () => {
    const res = await api.listGroups();
    setGroups(res.groups || []);
  };

  const handleSelectGroup = async (groupId) => {
    try {
      await loadGroupDashboard(groupId);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const handleCreateGroup = async (payload) => {
    const created = await api.createGroup(payload);
    await syncGroupsList();
    setDashboard(created);
    setActiveGroupId(created.group.id);
    setFocusedMemberId(null);
    setActiveTab('overview');
    pushToast(`Created workspace "${created.group.name}"`);
  };

  const handleUpdateGroup = async (groupId, payload) => {
    const updated = await api.updateGroup(groupId, payload);
    setDashboard(updated);
    await syncGroupsList();
    pushToast(`Updated "${updated.group.name}" settings`);
  };

  const handleDeleteGroup = async (arg) => {
    if (arg === 'TRIGGER_DELETE_CONFIRM') {
      setGroupModalState({ open: true, mode: 'delete' });
      return;
    }
    const deletedName = dashboard?.group?.name || 'group';
    await api.deleteGroup(arg);
    pushToast(`Deleted "${deletedName}"`);
    await refreshBootstrap();
  };

  const handleAddMember = async (name) => {
    const res = await api.addMember(activeGroupId, { name });
    setDashboard(res.dashboard);
    await syncGroupsList();
    pushToast(`Added ${res.member.name} to the group`);
  };

  const handleRemoveMember = async (memberBalance) => {
    try {
      const res = await api.removeMember(activeGroupId, memberBalance.memberId);
      setDashboard(res.dashboard);
      if (focusedMemberId === memberBalance.memberId) setFocusedMemberId(null);
      await syncGroupsList();
      pushToast(`Removed ${memberBalance.name}`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const handleSaveExpense = async (payload) => {
    if (expenseModalState.editing) {
      const res = await api.updateExpense(activeGroupId, expenseModalState.editing.id, payload);
      setDashboard(res.dashboard);
      await syncGroupsList();
      pushToast(`Updated "${res.expense.description}"`);
    } else {
      const res = await api.createExpense(activeGroupId, payload);
      setDashboard(res.dashboard);
      await syncGroupsList();
      pushToast(`Added "${res.expense.description}"`);
    }
  };

  const handleDeleteExpense = async (expense) => {
    try {
      const res = await api.deleteExpense(activeGroupId, expense.id);
      setDashboard(res.dashboard);
      await syncGroupsList();
      pushToast(`Deleted "${expense.description}"`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const handleCreateSettlement = async (payload) => {
    const res = await api.createSettlement(activeGroupId, payload);
    setDashboard(res.dashboard);
    await syncGroupsList();
    pushToast(
      `Recorded settlement from ${res.settlement.fromName} to ${res.settlement.toName}`,
    );
  };

  const handleDeleteSettlement = async (settlement) => {
    try {
      const res = await api.deleteSettlement(activeGroupId, settlement.id);
      setDashboard(res.dashboard);
      await syncGroupsList();
      pushToast(`Reverted settlement from ${settlement.fromName} to ${settlement.toName}`);
    } catch (err) {
      pushToast(err.message, 'error');
    }
  };

  const openAddExpense = () => {
    if (!dashboard || dashboard.members.length === 0) {
      pushToast('Add at least one member before logging an expense.', 'error');
      return;
    }
    setExpenseModalState({ open: true, editing: null });
  };

  const tabs = dashboard
    ? [
        { id: 'overview', label: 'Overview & Debt Graph', icon: LayoutDashboard },
        {
          id: 'expenses',
          label: 'Expenses Ledger',
          icon: Receipt,
          badge: dashboard.expenses.length,
        },
        {
          id: 'activity',
          label: 'Settlements & Activity',
          icon: History,
          badge: dashboard.settlements.length,
        },
      ]
    : [];

  const anyDialogOpen =
    expenseModalState.open || settlementModalState.open || groupModalState.open;

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Header
        groups={groups}
        activeGroupId={activeGroupId}
        onSelectGroup={handleSelectGroup}
        onOpenNewGroup={() => setGroupModalState({ open: true, mode: 'create' })}
        onOpenGroupSettings={() => setGroupModalState({ open: true, mode: 'edit' })}
        onOpenAddExpense={openAddExpense}
        apiHealthy={apiHealthy}
        hasActiveGroup={Boolean(dashboard)}
      />

      <main id="main-content" className="app-main" tabIndex={-1}>
        {loading && !dashboard ? (
          <div className="loading-card" role="status">
            <p>Loading SplitSense ledger…</p>
          </div>
        ) : !dashboard ? (
          <section className="card hero-empty" aria-labelledby="empty-workspace-title">
            <h1 id="empty-workspace-title">No Expense Groups Yet</h1>
            <p className="card-subtitle">
              Create a new group or load a realistic multi-split demo trip to inspect the minimum
              cash flow debt simplification engine.
            </p>
            <div className="hero-empty-actions">
              <button
                type="button"
                className="btn-primary icon-text-btn"
                onClick={() => setGroupModalState({ open: true, mode: 'create' })}
              >
                <FolderPlus size={16} aria-hidden="true" />
                <span>Create Group</span>
              </button>
              <button
                type="button"
                className="btn-secondary icon-text-btn"
                onClick={() =>
                  handleCreateGroup({
                    name: 'Lake Tahoe Weekend',
                    preset: 'tahoe-trip',
                  })
                }
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>Load Tahoe Demo</span>
              </button>
            </div>
          </section>
        ) : (
          <div className="workspace-content">
            <div className="workspace-title-bar">
              <div>
                <h1 className="workspace-title">{dashboard.group.name}</h1>
                {dashboard.group.description && (
                  <p className="workspace-desc">{dashboard.group.description}</p>
                )}
              </div>
              <span className="currency-badge mono">
                {dashboard.group.currency} ({dashboard.group.currencyConfig.symbol})
              </span>
            </div>

            <KpiStrip dashboard={dashboard} />

            <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

            <div
              role="tabpanel"
              aria-labelledby="tab-overview"
              hidden={activeTab !== 'overview'}
              className="tab-panel"
            >
              {activeTab === 'overview' && (
                <div className="overview-grid">
                  <DebtGraphCard
                    dashboard={dashboard}
                    focusedMemberId={focusedMemberId}
                    onSelectMember={setFocusedMemberId}
                    onSettleTransfer={(transfer) =>
                      setSettlementModalState({ open: true, prefill: transfer })
                    }
                    onOpenCustomSettlement={() =>
                      setSettlementModalState({ open: true, prefill: null })
                    }
                  />
                  <MemberBalancesPanel
                    dashboard={dashboard}
                    focusedMemberId={focusedMemberId}
                    onSelectMember={setFocusedMemberId}
                    onAddMember={handleAddMember}
                    onRemoveMember={handleRemoveMember}
                  />
                </div>
              )}
            </div>

            <div
              role="tabpanel"
              aria-labelledby="tab-expenses"
              hidden={activeTab !== 'expenses'}
              className="tab-panel"
            >
              {activeTab === 'expenses' && (
                <ExpenseLedger
                  dashboard={dashboard}
                  categories={metadata.categories}
                  onAddExpense={openAddExpense}
                  onEditExpense={(exp) => setExpenseModalState({ open: true, editing: exp })}
                  onDeleteExpense={handleDeleteExpense}
                />
              )}
            </div>

            <div
              role="tabpanel"
              aria-labelledby="tab-activity"
              hidden={activeTab !== 'activity'}
              className="tab-panel"
            >
              {activeTab === 'activity' && (
                <ActivityAndSettlements
                  dashboard={dashboard}
                  onOpenSettlementModal={() =>
                    setSettlementModalState({ open: true, prefill: null })
                  }
                  onDeleteSettlement={handleDeleteSettlement}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="app-footer">
        <div className="footer-inner">
          <span>
            SplitSense v2.0 · Integer Minor-Unit Ledger &amp; Optimal Minimum Cash Flow Graph
          </span>
          <a href={api.getOpenApiUrl()} target="_blank" rel="noreferrer" className="footer-link">
            OpenAPI 3.1 Spec
          </a>
        </div>
      </footer>

      {!anyDialogOpen && <ToastRegion toasts={toasts} onDismiss={dismissToast} />}

      <ExpenseModal
        open={expenseModalState.open}
        onClose={() => setExpenseModalState({ open: false, editing: null })}
        group={dashboard?.group}
        members={dashboard?.members || []}
        categories={metadata.categories}
        editingExpense={expenseModalState.editing}
        onSubmit={handleSaveExpense}
      />

      <SettlementModal
        open={settlementModalState.open}
        onClose={() => setSettlementModalState({ open: false, prefill: null })}
        group={dashboard?.group}
        members={dashboard?.members || []}
        methods={metadata.settlementMethods}
        prefill={settlementModalState.prefill}
        onSubmit={handleCreateSettlement}
      />

      <GroupModal
        open={groupModalState.open}
        mode={groupModalState.mode}
        onClose={() => setGroupModalState({ open: false, mode: 'create' })}
        activeGroup={dashboard?.group}
        currencies={metadata.currencies}
        presets={metadata.presets}
        onCreateGroup={handleCreateGroup}
        onUpdateGroup={handleUpdateGroup}
        onDeleteGroup={handleDeleteGroup}
      />
    </div>
  );
}

export default App;
