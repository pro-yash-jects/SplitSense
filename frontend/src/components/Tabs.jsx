import { useRef } from 'react';

export function Tabs({ tabs, activeTab, onChange, ariaLabel = 'Dashboard sections' }) {
  const tabRefs = useRef([]);

  const handleKeyDown = (e, index) => {
    let nextIndex = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      onChange(tabs[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="tablist-scroller">
      <div role="tablist" aria-label={ariaLabel} className="tablist">
        {tabs.map((tab, idx) => {
          const isSelected = tab.id === activeTab;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              className="tab-btn"
              onClick={() => onChange(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
            >
              {Icon && <Icon size={16} aria-hidden="true" />}
              <span>{tab.label}</span>
              {tab.badge !== undefined && <span className="tab-badge tabular-nums">{tab.badge}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
