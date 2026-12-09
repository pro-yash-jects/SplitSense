import { useId, useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, GitCompareArrows, Sparkles } from 'lucide-react';
import { formatCents } from '../utils/currency.js';

export function DebtGraphCard({
  dashboard,
  focusedMemberId,
  onSelectMember,
  onSettleTransfer,
  onOpenCustomSettlement,
  onCopySummary,
}) {
  const [mode, setMode] = useState('simplified'); // 'simplified' | 'raw'
  const markerId = useId();

  const { group, members, ledger, myMembership } = dashboard;
  const { currency, currencyConfig } = group;
  const digits = currencyConfig?.minorUnitDigits ?? 2;
  const transfers = mode === 'simplified' ? ledger.simplifiedDebts : ledger.rawDebts;
  const balanceById = new Map(ledger.memberBalances.map((b) => [b.memberId, b]));
  const canSettleAny = myMembership?.role === 'owner' || myMembership?.role === 'admin';
  const canSettleSelf = myMembership?.role === 'member';

  const canSettleTransfer = (transfer) => {
    if (canSettleAny) return true;
    if (!canSettleSelf) return false;
    return (
      transfer.fromMemberId === myMembership.memberId ||
      transfer.toMemberId === myMembership.memberId
    );
  };

  // Radial node layout inside 480x280 SVG viewBox
  const width = 480;
  const height = 280;
  const cx = width / 2;
  const cy = height / 2;
  const rx = 175;
  const ry = 95;
  const nodeRadius = 22;

  const positions = new Map();
  members.forEach((m, idx) => {
    const angle = (2 * Math.PI * idx) / Math.max(members.length, 1) - Math.PI / 2;
    positions.set(m.id, {
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
    });
  });

  const buildEdgeGeometry = (fromPos, toPos, edgeIndex, totalEdges) => {
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;

    const sx = fromPos.x + ux * (nodeRadius + 3);
    const sy = fromPos.y + uy * (nodeRadius + 3);
    const ex = toPos.x - ux * (nodeRadius + 8);
    const ey = toPos.y - uy * (nodeRadius + 8);

    const curveSign = edgeIndex % 2 === 0 ? 1 : -1;
    const bend = Math.min(34, dist * (0.14 + (edgeIndex % 3) * 0.04)) * curveSign;
    const mx = (sx + ex) / 2 - uy * bend;
    const my = (sy + ey) / 2 + ux * bend;

    const t = totalEdges > 5 ? [0.36, 0.64, 0.48][edgeIndex % 3] : 0.5;
    const oneMinusT = 1 - t;
    const labelX = oneMinusT * oneMinusT * sx + 2 * oneMinusT * t * mx + t * t * ex;
    const labelY = oneMinusT * oneMinusT * sy + 2 * oneMinusT * t * my + t * t * ey;

    return {
      path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
      labelX,
      labelY,
    };
  };

  return (
    <section className="card graph-card" aria-labelledby="transfer-plan-heading">
      <div className="card-header">
        <div>
          <h2 id="transfer-plan-heading" className="card-title">
            Settlement Transfer Plan
          </h2>
          <p className="card-subtitle">
            {mode === 'simplified'
              ? `Optimal minimum cash flow (${ledger.metrics.simplifiedTransactionCount} transfers)`
              : `Raw direct bilateral debts (${ledger.metrics.rawTransactionCount} transfers)`}
          </p>
        </div>

        <div className="header-actions-row">
          <div className="segmented-control" role="group" aria-label="Debt view mode">
            <button
              type="button"
              className={`seg-btn ${mode === 'simplified' ? 'active' : ''}`}
              aria-pressed={mode === 'simplified'}
              onClick={() => setMode('simplified')}
            >
              <Sparkles size={14} aria-hidden="true" />
              Simplified ({ledger.simplifiedDebts.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === 'raw' ? 'active' : ''}`}
              aria-pressed={mode === 'raw'}
              onClick={() => setMode('raw')}
            >
              <GitCompareArrows size={14} aria-hidden="true" />
              Raw ({ledger.rawDebts.length})
            </button>
          </div>

          {transfers.length > 0 && (
            <button
              type="button"
              className="btn-ghost btn-sm icon-text-btn"
              onClick={() => onCopySummary(transfers, mode)}
              title="Copy payment summary to clipboard"
            >
              <Copy size={14} aria-hidden="true" />
              <span>Copy Plan</span>
            </button>
          )}

          {members.length >= 2 && myMembership?.role !== 'viewer' && (
            <button type="button" className="btn-secondary btn-sm" onClick={onOpenCustomSettlement}>
              Record Payment
            </button>
          )}
        </div>
      </div>

      {members.length === 0 ? (
        <div className="empty-state">
          <p>Add group members to visualize debt relationships and simplified settlement routes.</p>
        </div>
      ) : transfers.length === 0 ? (
        <div className="settled-banner">
          <CheckCircle2 size={24} className="settled-icon" aria-hidden="true" />
          <div>
            <strong>All settled up</strong>
            <p className="muted-sm">Every member in this group has a zero net balance.</p>
          </div>
        </div>
      ) : (
        <div className="graph-split-layout">
          <figure className="graph-figure">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="debt-svg"
              role="img"
              aria-label={`Directed transfer graph showing ${transfers.length} ${mode} payments among ${members.length} members`}
            >
              <defs>
                <marker
                  id={`${markerId}-arrow`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" className="svg-arrow-head" />
                </marker>
                <marker
                  id={`${markerId}-arrow-dim`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" className="svg-arrow-head-dim" />
                </marker>
              </defs>

              {transfers.map((t, idx) => {
                const fromPos = positions.get(t.fromMemberId);
                const toPos = positions.get(t.toMemberId);
                if (!fromPos || !toPos) return null;
                const geom = buildEdgeGeometry(fromPos, toPos, idx, transfers.length);
                const isRelated =
                  !focusedMemberId ||
                  t.fromMemberId === focusedMemberId ||
                  t.toMemberId === focusedMemberId;
                const label = formatCents(t.amountCents, currency, digits);

                return (
                  <g
                    key={`${t.fromMemberId}-${t.toMemberId}`}
                    className={`svg-edge ${isRelated ? 'active' : 'dimmed'}`}
                  >
                    <path
                      d={geom.path}
                      fill="none"
                      markerEnd={`url(#${markerId}-${isRelated ? 'arrow' : 'arrow-dim'})`}
                    />
                    <g transform={`translate(${geom.labelX.toFixed(1)}, ${geom.labelY.toFixed(1)})`}>
                      <rect
                        x={-(label.length * 3.6 + 6)}
                        y="-10"
                        width={label.length * 7.2 + 12}
                        height="20"
                        rx="6"
                        className="svg-edge-pill"
                      />
                      <text textAnchor="middle" dominantBaseline="central" className="svg-edge-label">
                        {label}
                      </text>
                    </g>
                  </g>
                );
              })}

              {members.map((m) => {
                const pos = positions.get(m.id);
                if (!pos) return null;
                const bal = balanceById.get(m.id)?.netCents ?? 0;
                const statusClass = bal > 0 ? 'creditor' : bal < 0 ? 'debtor' : 'even';
                const isFocused = focusedMemberId === m.id;

                return (
                  <g
                    key={m.id}
                    transform={`translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
                    className={`svg-node ${statusClass} ${isFocused ? 'focused' : ''}`}
                    onClick={() => onSelectMember(isFocused ? null : m.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle r={nodeRadius} className="svg-node-circle" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="svg-node-initial"
                    >
                      {m.name.slice(0, 2).toUpperCase()}
                    </text>
                    <text y={nodeRadius + 14} textAnchor="middle" className="svg-node-name">
                      {m.name}
                    </text>
                  </g>
                );
              })}
            </svg>
            <figcaption className="graph-caption">
              Click any member node to isolate their incoming/outgoing edges. Green = owed money; Red = owes money.
            </figcaption>
          </figure>

          <ul className="transfer-list" aria-label="Recommended payments">
            {transfers.map((t) => {
              const isRelated =
                !focusedMemberId ||
                t.fromMemberId === focusedMemberId ||
                t.toMemberId === focusedMemberId;
              return (
                <li
                  key={`${t.fromMemberId}-${t.toMemberId}`}
                  className={`transfer-row ${isRelated ? '' : 'dimmed'}`}
                >
                  <div className="transfer-parties">
                    <span className="party-name debtor-text">{t.fromName}</span>
                    <ArrowRight size={15} className="transfer-arrow" aria-hidden="true" />
                    <span className="party-name creditor-text">{t.toName}</span>
                  </div>
                  <div className="transfer-right">
                    <span className="transfer-amount tabular-nums">
                      {formatCents(t.amountCents, currency, digits)}
                    </span>
                    {canSettleTransfer(t) && (
                      <button
                        type="button"
                        className="btn-soft btn-sm"
                        onClick={() => onSettleTransfer(t)}
                        aria-label={`Settle ${formatCents(t.amountCents, currency, digits)} from ${t.fromName} to ${t.toName}`}
                      >
                        Settle Up
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
