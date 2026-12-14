import { useState } from 'react';
import { AlertTriangle, CheckCircle2, PackagePlus, Printer, Wallet } from 'lucide-react';
import { ApiError, api, formatRupees } from '../api';
import { ReceiptModal } from './ReceiptModal';
import type { Bill, Item, TodaySummary } from '../types';

interface TodayLedgerViewProps {
  summary: TodaySummary | null;
  todayBills: Bill[];
  pendingBills: Bill[];
  onRestocked: () => Promise<void>;
}

export function TodayLedgerView({
  summary,
  todayBills,
  pendingBills,
  onRestocked,
}: TodayLedgerViewProps) {
  const [restockError, setRestockError] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [khataError, setKhataError] = useState<string | null>(null);
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);

  const handleQuickRestock = async (item: Item) => {
    setRestockError(null);
    try {
      await api.updateItem(item.id, { stock: item.stock + 10 });
      await onRestocked();
    } catch (err) {
      setRestockError(err instanceof ApiError ? err.message : 'Failed to restock item.');
    }
  };

  const handleSettleBill = async (billId: string, via: 'cash' | 'upi') => {
    setKhataError(null);
    setSettlingId(billId);
    try {
      await api.settleBill(billId, via);
      await onRestocked();
    } catch (err) {
      setKhataError(err instanceof ApiError ? err.message : 'Could not settle bill.');
    } finally {
      setSettlingId(null);
    }
  };

  const maxStockRef = Math.max(
    10,
    ...(summary?.lowestStockItems.map((i) => i.stock) ?? [10]),
  );

  return (
    <div>
      <header className="section-head">
        <h2 className="section-title">Today&apos;s Ledger</h2>
        <p className="section-subtitle">
          Daily sales for {summary?.date ?? 'today'} and the 5 lowest-stock items to restock
          first.
        </p>
      </header>

      <div className="kpi-grid-4">
        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Today&apos;s Sales</div>
          <div className="kpi-value">{formatRupees(summary?.totalSales ?? 0)}</div>
          <div className="kpi-sub">Recorded on {summary?.date ?? '—'}</div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Today&apos;s Profit</div>
          <div className="kpi-value">{formatRupees(summary?.todayProfit ?? 0)}</div>
          <div className="kpi-sub">Net margin (excl. GST)</div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Bills Saved Today</div>
          <div className="kpi-value">{summary?.billCount ?? 0}</div>
          <div className="kpi-sub">Completed receipts</div>
        </div>

        <div className="kpi-card js-stagger-card">
          <div className="kpi-label">Units Sold Today</div>
          <div className="kpi-value">{summary?.itemsSoldCount ?? 0}</div>
          <div className="kpi-sub">Items billed today</div>
        </div>
      </div>

      {/* Payment Breakdown Strip */}
      <div className="payment-strip js-stagger-card" aria-label="Today's payment breakdown">
        <div className="payment-chip">
          <span className="payment-chip-label">Cash Collected</span>
          <strong className="mono">{formatRupees(summary?.paymentBreakdown?.cash ?? 0)}</strong>
        </div>
        <div className="payment-chip">
          <span className="payment-chip-label">UPI Received</span>
          <strong className="mono">{formatRupees(summary?.paymentBreakdown?.upi ?? 0)}</strong>
        </div>
        <div className="payment-chip is-pending">
          <span className="payment-chip-label">Pending Udhaar (Today)</span>
          <strong className="mono">
            {formatRupees(summary?.paymentBreakdown?.udhaarPending ?? 0)}
          </strong>
        </div>
      </div>

      {/* Pending Khata (Udhaar) Panel */}
      <section
        className="panel-glass js-stagger-card"
        style={{ marginBottom: 22 }}
        aria-label="Pending Khata"
      >
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wallet size={18} style={{ color: 'var(--color-accent)' }} aria-hidden="true" />
            <h3 className="panel-title">Pending Khata (Udhaar)</h3>
          </div>
          <span className="mono">
            {summary?.pendingKhataCount ?? pendingBills.length} pending ·{' '}
            {formatRupees(summary?.totalPendingKhata ?? 0)}
          </span>
        </div>

        {khataError && (
          <div className="alert alert-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{khataError}</span>
          </div>
        )}

        {pendingBills.length === 0 ? (
          <div className="empty-state">No pending Udhaar bills right now.</div>
        ) : (
          <div className="khata-list">
            {pendingBills.map((bill) => (
              <div key={bill.id} className="khata-card">
                <div className="khata-main">
                  <div className="khata-customer">{bill.customerName || 'Customer'}</div>
                  <div className="mono khata-meta">
                    {bill.billNumber} · {bill.businessDate} · {bill.items.length} item
                    {bill.items.length > 1 ? 's' : ''}
                  </div>
                </div>

                <div className="inventory-actions">
                  <strong className="mono" style={{ marginRight: 6 }}>
                    {formatRupees(bill.total)}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void handleSettleBill(bill.id, 'cash')}
                    disabled={settlingId === bill.id}
                  >
                    <CheckCircle2 size={14} />
                    Mark Paid (Cash)
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleSettleBill(bill.id, 'upi')}
                    disabled={settlingId === bill.id}
                  >
                    <CheckCircle2 size={14} />
                    Mark Paid (UPI)
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="workbench-grid">
        <section className="panel js-stagger-card" aria-label="Five lowest-stock items">
          <div className="panel-header">
            <h3 className="panel-title">5 Lowest-Stock Items</h3>
            <span className="mono">Reorder queue</span>
          </div>

          {restockError && (
            <div className="alert alert-danger" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{restockError}</span>
            </div>
          )}

          {!summary || summary.lowestStockItems.length === 0 ? (
            <div className="empty-state">No items in inventory yet.</div>
          ) : (
            <div className="low-stock-list">
              {summary.lowestStockItems.map((item) => {
                const pct = Math.min(100, Math.round((item.stock / maxStockRef) * 100));
                const barClass =
                  item.stock === 0
                    ? 'stock-bar-fill is-out'
                    : item.stock <= 5
                      ? 'stock-bar-fill is-low'
                      : 'stock-bar-fill';
                const badgeClass =
                  item.stock === 0
                    ? 'badge badge-out'
                    : item.stock <= 5
                      ? 'badge badge-low'
                      : 'badge badge-ok';

                return (
                  <div key={item.id} className="low-stock-item">
                    <div className="low-stock-top">
                      <div style={{ minWidth: 0 }}>
                        <div className="catalog-name">{item.name}</div>
                        <div className="mono" style={{ fontSize: '0.78rem' }}>
                          {formatRupees(item.price)}
                        </div>
                      </div>

                      <div className="inventory-actions">
                        <span className={badgeClass}>{item.stock} left</span>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => handleQuickRestock(item)}
                        >
                          <PackagePlus size={14} />
                          +10
                        </button>
                      </div>
                    </div>

                    <div className="stock-bar-track" aria-hidden="true">
                      <div className={barClass} style={{ width: `${Math.max(pct, 4)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="panel-glass js-stagger-card" aria-label="Today's bills">
          <div className="panel-header">
            <h3 className="panel-title">Today&apos;s Bills</h3>
            <span className="mono">{todayBills.length} total</span>
          </div>

          {todayBills.length === 0 ? (
            <div className="empty-state">No sales recorded yet today.</div>
          ) : (
            <div className="bills-list">
              {todayBills.map((bill) => (
                <article key={bill.id} className="bill-history-card">
                  <div className="bill-history-head">
                    <div>
                      <strong className="mono">{bill.billNumber}</strong>
                      {bill.customerName ? ` · ${bill.customerName}` : ' · Walk-in'}
                      <span
                        className={`badge ${
                          bill.paymentStatus === 'pending' ? 'badge-low' : 'badge-ok'
                        }`}
                        style={{ marginLeft: 8 }}
                      >
                        {bill.paymentMode === 'udhaar'
                          ? bill.paymentStatus === 'pending'
                            ? 'Udhaar · Pending'
                            : `Udhaar · Paid (${(bill.settledVia ?? 'cash').toUpperCase()})`
                          : bill.paymentMode === 'upi'
                            ? 'UPI'
                            : 'Cash'}
                      </span>
                    </div>
                    <div className="inventory-actions">
                      <strong className="mono">{formatRupees(bill.total)}</strong>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setPreviewBill(bill)}
                        title="Preview receipt"
                      >
                        <Printer size={14} />
                        Print
                      </button>
                    </div>
                  </div>
                  <div className="bill-history-items">
                    {bill.items.map((line, idx) => (
                      <div key={`${bill.id}-${line.itemId}-${idx}`} className="bill-history-line">
                        <span>
                          {line.itemName} × {line.quantity}
                        </span>
                        <span className="mono">{formatRupees(line.lineTotal)}</span>
                      </div>
                    ))}
                    {bill.gstRate > 0 && (
                      <div className="bill-history-line bill-history-gst">
                        <span>
                          GST {bill.gstRate}% (CGST {formatRupees(bill.cgst)} + SGST{' '}
                          {formatRupees(bill.sgst)})
                        </span>
                        <span className="mono">{formatRupees(bill.gstAmount)}</span>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {previewBill && (
        <ReceiptModal bill={previewBill} onClose={() => setPreviewBill(null)} />
      )}
    </div>
  );
}
