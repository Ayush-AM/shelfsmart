/* Hallmark · macrostructure: cloud-counter-cockpit · theme: slate-atelier · genre: modern-minimal
 * pre-emit critique: P5 H5 E5 S5 R5 V5
 * slop test: pass
 */

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Boxes, ReceiptIndianRupee, RefreshCw, Store, TrendingUp } from 'lucide-react';
import { api, formatRupees } from './api';
import { CounterView } from './components/CounterView';
import { InsightsView } from './components/InsightsView';
import { InventoryView } from './components/InventoryView';
import { TodayLedgerView } from './components/TodayLedgerView';
import type { AnalyticsSummary, Bill, Item, StockForecast, TodaySummary } from './types';

type ActiveTab = 'counter' | 'stock' | 'today' | 'insights';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('counter');
  const [items, setItems] = useState<Item[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [todayBills, setTodayBills] = useState<Bill[]>([]);
  const [pendingBills, setPendingBills] = useState<Bill[]>([]);
  const [summary, setSummary] = useState<TodaySummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [forecast, setForecast] = useState<StockForecast | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshForecast = useCallback(async () => {
    setForecastLoading(true);
    try {
      const nextForecast = await api.getForecast();
      setForecast(nextForecast);
    } catch {
      // keep previous forecast if transient error
    } finally {
      setForecastLoading(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadError(null);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const data = await api.getBootstrap();
        setItems(data.items);
        setSummary(data.summary);
        setBills(data.bills);
        setPendingBills(data.pendingBills);
        setTodayBills(data.todayBills);
        setAnalytics(data.analytics);
        setLoading(false);
        return;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 700));
        }
      }
    }
    setLoadError(
      'Unable to load shop data. Please check your connection and try again.',
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (activeTab === 'insights' && !forecast && !forecastLoading) {
      void refreshForecast();
    }
  }, [activeTab, forecast, forecastLoading, refreshForecast]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">
            <Store size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="brand-title">ShelfSmart</h1>
            <p className="brand-date">{summary?.date ?? 'Shop Counter'}</p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Workspace sections">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'counter' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('counter')}
            aria-current={activeTab === 'counter' ? 'page' : undefined}
          >
            <ReceiptIndianRupee size={15} />
            Counter
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'stock' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('stock')}
            aria-current={activeTab === 'stock' ? 'page' : undefined}
          >
            <Boxes size={15} />
            Stock
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'today' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('today')}
            aria-current={activeTab === 'today' ? 'page' : undefined}
          >
            <BarChart3 size={15} />
            Today
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'insights' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('insights')}
            aria-current={activeTab === 'insights' ? 'page' : undefined}
          >
            <TrendingUp size={15} />
            Insights
          </button>
        </nav>

        <div className="topbar-meta">
          <div className="topbar-sales-pill" aria-label="Today's total sales">
            <span>Today</span>
            <strong>{formatRupees(summary?.totalSales ?? 0)}</strong>
          </div>
        </div>
      </header>

      <main>
        {loadError && (
          <div
            className="alert alert-danger"
            role="alert"
            style={{ justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>{loadError}</span>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setLoading(true);
                void refreshAll();
              }}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="empty-state">Loading counter...</div>
        ) : activeTab === 'counter' ? (
          <CounterView items={items} recentBills={bills} onBillSaved={refreshAll} />
        ) : activeTab === 'stock' ? (
          <InventoryView items={items} onInventoryChanged={refreshAll} />
        ) : activeTab === 'today' ? (
          <TodayLedgerView
            summary={summary}
            todayBills={todayBills}
            pendingBills={pendingBills}
            onRestocked={refreshAll}
          />
        ) : (
          <InsightsView
            items={items}
            analytics={analytics}
            forecast={forecast}
            forecastLoading={forecastLoading}
            onRefreshForecast={refreshForecast}
            onRestocked={refreshAll}
          />
        )}
      </main>
    </div>
  );
}
export default App;
