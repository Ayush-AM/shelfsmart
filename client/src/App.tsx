/* Hallmark · macrostructure: cloud-counter-cockpit · theme: slate-atelier · genre: modern-minimal
 * pre-emit critique: P5 H5 E5 S5 R5 V5
 * slop test: pass
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { BarChart3, Boxes, ReceiptIndianRupee, Store } from 'lucide-react';
import { api, formatRupees } from './api';
import { CounterView } from './components/CounterView';
import { InventoryView } from './components/InventoryView';
import { TodayLedgerView } from './components/TodayLedgerView';
import type { Bill, Item, TodaySummary } from './types';

type ActiveTab = 'counter' | 'stock' | 'today';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('counter');
  const [items, setItems] = useState<Item[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [todayBills, setTodayBills] = useState<Bill[]>([]);
  const [summary, setSummary] = useState<TodaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const refreshAll = useCallback(async () => {
    try {
      setLoadError(null);
      const [fetchedItems, fetchedSummary, fetchedBills] = await Promise.all([
        api.listItems(),
        api.getTodaySummary(),
        api.listBills(),
      ]);
      const fetchedTodayBills = await api.listBills(fetchedSummary.date);
      setItems(fetchedItems);
      setSummary(fetchedSummary);
      setBills(fetchedBills);
      setTodayBills(fetchedTodayBills);
    } catch {
      setLoadError(
        'Unable to load shop data. Please check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (loading || !mainRef.current) return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-stagger-card',
        { y: 14, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.42,
          stagger: 0.07,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      );
    }, mainRef);

    return () => ctx.revert();
  }, [activeTab, loading]);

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
        </nav>

        <div className="topbar-meta">
          <div className="topbar-sales-pill" aria-label="Today's total sales">
            <span>Today</span>
            <strong>{formatRupees(summary?.totalSales ?? 0)}</strong>
          </div>
        </div>
      </header>

      <main ref={mainRef}>
        {loadError && (
          <div className="alert alert-danger" role="alert">
            <span>{loadError}</span>
          </div>
        )}

        {loading ? (
          <div className="empty-state">Loading counter...</div>
        ) : activeTab === 'counter' ? (
          <CounterView items={items} recentBills={bills} onBillSaved={refreshAll} />
        ) : activeTab === 'stock' ? (
          <InventoryView items={items} onInventoryChanged={refreshAll} />
        ) : (
          <TodayLedgerView
            summary={summary}
            todayBills={todayBills}
            onRestocked={refreshAll}
          />
        )}
      </main>
    </div>
  );
}
export default App;
