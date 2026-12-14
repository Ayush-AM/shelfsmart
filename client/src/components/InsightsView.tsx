import { useState } from 'react';
import {
  AlertTriangle,
  Download,
  PackagePlus,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { ApiError, api, formatRupees } from '../api';
import type { AnalyticsSummary, Item, StockForecast } from '../types';

interface InsightsViewProps {
  items: Item[];
  analytics: AnalyticsSummary | null;
  forecast: StockForecast | null;
  forecastLoading: boolean;
  onRefreshForecast: () => Promise<void>;
  onRestocked: () => Promise<void>;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function InsightsView({
  items,
  analytics,
  forecast,
  forecastLoading,
  onRefreshForecast,
  onRestocked,
}: InsightsViewProps) {
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleRestock = async (itemId: string, currentStock: number, qty: number) => {
    setActionError(null);
    setRestockingId(itemId);
    try {
      await api.updateItem(itemId, { stock: currentStock + qty });
      await onRestocked();
      await onRefreshForecast();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Could not update stock.');
    } finally {
      setRestockingId(null);
    }
  };

  const handleExportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'Item Name',
      'Buy Price (INR)',
      'Sell Price (INR)',
      'Margin (INR)',
      'Margin (%)',
      'Stock Qty',
      'Stock Value (INR)',
      'Status',
    ];
    const rows = items.map((item) => {
      const status =
        item.stock === 0 ? 'Out of stock' : item.stock <= 5 ? 'Low stock' : 'In stock';
      const stockValue = ((item.pricePaise * item.stock) / 100).toFixed(2);
      return [
        escapeCsvCell(item.name),
        escapeCsvCell(item.costPrice.toFixed(2)),
        escapeCsvCell(item.price.toFixed(2)),
        escapeCsvCell(item.margin.toFixed(2)),
        escapeCsvCell(item.marginPercent.toFixed(1)),
        escapeCsvCell(item.stock),
        escapeCsvCell(stockValue),
        escapeCsvCell(status),
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `shelfsmart-stock-report-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const maxDailySales = Math.max(
    1,
    ...(analytics?.dailySales.map((d) => d.totalSales) ?? [1]),
  );

  const urgencyBadge = (urgency: 'critical' | 'soon' | 'watch') => {
    if (urgency === 'critical') return { className: 'badge badge-out', label: 'Urgent' };
    if (urgency === 'soon') return { className: 'badge badge-low', label: 'Restock Soon' };
    return { className: 'badge badge-ok', label: 'Watch' };
  };

  const formatShortDate = (isoDate: string) => {
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
  };

  return (
    <div>
      <header className="section-head">
        <div className="insights-head-row">
          <div>
            <h2 className="section-title">Shop Insights &amp; Stock Report</h2>
            <p className="section-subtitle">
              Track shelf value, weekly sales trends, top-moving goods, and smart restock
              predictions.
            </p>
          </div>
          <div className="inventory-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExportCsv}
              disabled={items.length === 0}
            >
              <Download size={15} />
              Export Stock CSV
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onRefreshForecast()}
              disabled={forecastLoading}
            >
              <RefreshCw size={15} className={forecastLoading ? 'spin-icon' : ''} />
              {forecastLoading ? 'Refreshing...' : 'Refresh Forecast'}
            </button>
          </div>
        </div>
      </header>

      {/* 4-Card Shop KPI Strip */}
      <div className="kpi-grid-4">
        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Shelf Inventory Value</div>
          <div className="kpi-value">
            {formatRupees(analytics?.totalInventoryValue ?? 0)}
          </div>
          <div className="kpi-sub">
            {analytics?.totalUnitsInStock ?? 0} units across {analytics?.totalItemsCount ?? 0} items
          </div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">7-Day Sales</div>
          <div className="kpi-value">{formatRupees(analytics?.periodSales ?? 0)}</div>
          <div className="kpi-sub">
            Net profit {formatRupees(analytics?.periodProfit ?? 0)} (
            {analytics?.averageMarginPercent ?? 0}% margin)
          </div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Average Bill</div>
          <div className="kpi-value">{formatRupees(analytics?.averageBillValue ?? 0)}</div>
          <div className="kpi-sub">Per customer checkout</div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Needs Restock</div>
          <div className="kpi-value">
            {(analytics?.outOfStockCount ?? 0) + (analytics?.lowStockCount ?? 0)}
          </div>
          <div className="kpi-sub">
            {analytics?.outOfStockCount ?? 0} out of stock · {analytics?.lowStockCount ?? 0} low
          </div>
        </div>
      </div>

      {/* Smart Stock Forecast */}
      <section
        className="panel-glass js-stagger-card"
        style={{ marginBottom: 22 }}
        aria-label="Smart stock forecast"
      >
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} style={{ color: 'var(--color-accent)' }} aria-hidden="true" />
            <h3 className="panel-title">Smart Stock Forecast</h3>
          </div>
          {forecast && (
            <span className="mono" style={{ fontSize: '0.78rem' }}>
              Updated {new Date(forecast.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>

        {actionError && (
          <div className="alert alert-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{actionError}</span>
          </div>
        )}

        {forecastLoading && !forecast ? (
          <div className="empty-state">Preparing stock forecast...</div>
        ) : !forecast ? (
          <div className="empty-state">Click Refresh Forecast to view restock recommendations.</div>
        ) : (
          <div>
            <p className="forecast-headline">{forecast.headline}</p>

            {forecast.priorityRestocks.length === 0 ? (
              <div className="empty-state">All shelf items have comfortable stock levels.</div>
            ) : (
              <div className="forecast-list">
                {forecast.priorityRestocks.map((pred) => {
                  const badge = urgencyBadge(pred.urgency);
                  return (
                    <div key={pred.itemId} className="forecast-card">
                      <div className="forecast-card-main">
                        <div className="forecast-card-top">
                          <span className="catalog-name">{pred.itemName}</span>
                          <span className={badge.className}>{badge.label}</span>
                          <span className="mono" style={{ fontSize: '0.8rem' }}>
                            {pred.currentStock} left
                          </span>
                          {pred.estimatedDaysLeft !== null && (
                            <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)' }}>
                              ~{pred.estimatedDaysLeft}d cover
                            </span>
                          )}
                        </div>
                        <p className="forecast-reason">{pred.reason}</p>
                      </div>

                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          void handleRestock(
                            pred.itemId,
                            pred.currentStock,
                            pred.recommendedRestockQty,
                          )
                        }
                        disabled={restockingId === pred.itemId}
                      >
                        <PackagePlus size={14} />
                        {restockingId === pred.itemId
                          ? 'Updating...'
                          : `Restock +${pred.recommendedRestockQty}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {forecast.shopTips.length > 0 && (
              <div className="tips-box">
                <div className="tips-title">Counter Notes</div>
                <ul className="tips-list">
                  {forecast.shopTips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Lower Split: 7-Day Sales Trend + Top Selling Items */}
      <div className="workbench-grid">
        <section className="panel js-stagger-card" aria-label="Seven day sales trend">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingUp size={17} style={{ color: 'var(--color-accent)' }} aria-hidden="true" />
              <h3 className="panel-title">7-Day Sales Trend</h3>
            </div>
            <span className="mono">Daily total</span>
          </div>

          {!analytics || analytics.dailySales.every((d) => d.totalSales === 0) ? (
            <div className="empty-state">
              Save bills at the Counter to see daily sales bars appear here.
            </div>
          ) : (
            <div className="sales-chart">
              {analytics.dailySales.map((day) => {
                const widthPct =
                  day.totalSales > 0
                    ? Math.max(8, Math.round((day.totalSales / maxDailySales) * 100))
                    : 0;
                return (
                  <div key={day.date} className="sales-bar-row">
                    <span className="mono sales-bar-date">{formatShortDate(day.date)}</span>
                    <div className="sales-bar-track" aria-hidden="true">
                      <div className="sales-bar-fill" style={{ width: `${widthPct}%` }} />
                    </div>
                    <span className="mono sales-bar-value">
                      {formatRupees(day.totalSales)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel js-stagger-card" aria-label="Top selling items">
          <div className="panel-header">
            <h3 className="panel-title">Top Selling Items</h3>
            <span className="mono">By units sold</span>
          </div>

          {!analytics || analytics.topSellingItems.length === 0 ? (
            <div className="empty-state">No items billed yet.</div>
          ) : (
            <div className="low-stock-list">
              {analytics.topSellingItems.map((item, idx) => (
                <div key={item.itemId} className="low-stock-item">
                  <div className="low-stock-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="catalog-name">
                        <span className="mono" style={{ color: 'var(--color-ink-muted)', marginRight: 6 }}>
                          #{idx + 1}
                        </span>
                        {item.itemName}
                      </div>
                      <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--color-ink-secondary)' }}>
                        {item.unitsSold} sold · {formatRupees(item.revenue)} · Profit{' '}
                        {formatRupees(item.profit)}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        item.currentStock === 0
                          ? 'badge-out'
                          : item.currentStock <= 5
                            ? 'badge-low'
                            : 'badge-ok'
                      }`}
                    >
                      {item.currentStock} left
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
