import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  Printer,
  ReceiptText,
  Search,
  Trash2,
} from 'lucide-react';
import { ApiError, api, formatRupees } from '../api';
import type { Bill, Item, PaymentMode, StockShortageDetail } from '../types';

interface CounterViewProps {
  items: Item[];
  recentBills: Bill[];
  onBillSaved: () => Promise<void>;
}

interface DraftLine {
  itemId: string;
  quantity: number;
}

export function CounterView({ items, recentBills, onBillSaved }: CounterViewProps) {
  const [search, setSearch] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shortages, setShortages] = useState<StockShortageDetail[]>([]);
  const [lastSavedBill, setLastSavedBill] = useState<Bill | null>(null);
  const [printingBill, setPrintingBill] = useState<Bill | null>(null);
  const [applyGst, setApplyGst] = useState(false);
  const [gstRate, setGstRate] = useState(18);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');

  const handlePrintBill = (bill: Bill) => {
    setPrintingBill(bill);
    requestAnimationFrame(() => {
      window.print();
    });
  };

  const itemById = useMemo(() => {
    const map = new Map<string, Item>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.name.toLowerCase().includes(q));
  }, [items, search]);

  const draftQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of draftLines) map.set(line.itemId, line.quantity);
    return map;
  }, [draftLines]);

  const addItemToBill = (itemId: string) => {
    setErrorMessage(null);
    setShortages([]);
    setLastSavedBill(null);
    setDraftLines((prev) => {
      const existing = prev.find((l) => l.itemId === itemId);
      if (existing) {
        return prev.map((l) =>
          l.itemId === itemId ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [...prev, { itemId, quantity: 1 }];
    });
  };

  const setLineQuantity = (itemId: string, nextQty: number) => {
    setErrorMessage(null);
    setShortages([]);
    if (nextQty <= 0) {
      setDraftLines((prev) => prev.filter((l) => l.itemId !== itemId));
      return;
    }
    setDraftLines((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, quantity: nextQty } : l)),
    );
  };

  const clearBill = () => {
    setDraftLines([]);
    setCustomerName('');
    setApplyGst(false);
    setPaymentMode('cash');
    setErrorMessage(null);
    setShortages([]);
  };

  const subtotalPaise = useMemo(() => {
    return draftLines.reduce((sum, line) => {
      const item = itemById.get(line.itemId);
      const qty = line.quantity <= 0 ? 1 : line.quantity;
      return sum + (item ? item.pricePaise * qty : 0);
    }, 0);
  }, [draftLines, itemById]);

  const effectiveGstRate = applyGst && Number.isFinite(gstRate) ? Math.min(28, Math.max(0, gstRate)) : 0;
  const gstAmountPaise = effectiveGstRate > 0 ? Math.round((subtotalPaise * effectiveGstRate) / 100) : 0;
  const cgstPaise = Math.floor(gstAmountPaise / 2);
  const sgstPaise = gstAmountPaise - cgstPaise;
  const billTotalPaise = subtotalPaise + gstAmountPaise;

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftLines.length === 0) return;

    if (paymentMode === 'udhaar' && !customerName.trim()) {
      setErrorMessage('Customer name is required for Udhaar (credit) bills.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setShortages([]);
    setLastSavedBill(null);

    try {
      const normalizedItems = draftLines.map((line) => ({
        itemId: line.itemId,
        quantity: line.quantity <= 0 ? 1 : line.quantity,
      }));
      const saved = await api.createBill({
        customerName: customerName.trim() || undefined,
        gstRate: effectiveGstRate,
        paymentMode,
        items: normalizedItems,
      });
      setLastSavedBill(saved);
      setDraftLines([]);
      setCustomerName('');
      setApplyGst(false);
      setPaymentMode('cash');
      await onBillSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ITEM_NOT_FOUND') {
          setDraftLines([]);
          await onBillSaved();
          setErrorMessage(
            'Shelf items were updated. Please re-select your items and save again.',
          );
          return;
        }
        setErrorMessage(err.message);
        setShortages(err.shortages ?? []);
        if (err.code === 'INSUFFICIENT_STOCK') {
          void onBillSaved();
        }
      } else {
        setErrorMessage('Could not save bill. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stockBadgeClass = (stock: number) => {
    if (stock === 0) return 'badge badge-out';
    if (stock <= 5) return 'badge badge-low';
    return 'badge badge-ok';
  };

  return (
    <div>
      <header className="section-head">
        <h2 className="section-title">Counter Billing</h2>
        <p className="section-subtitle">
          Tap items on the shelf to build a customer bill. Saving updates shelf stock
          automatically.
        </p>
      </header>

      <div className="cockpit-grid">
        {/* Left: Active Bill Slip */}
        <section className="panel-glass js-stagger-card" aria-label="Active bill slip">
          <div className="panel-header">
            <h3 className="panel-title">Current Bill</h3>
            {draftLines.length > 0 && (
              <button type="button" className="btn btn-ghost" onClick={clearBill}>
                Clear
              </button>
            )}
          </div>

          {lastSavedBill && (
            <div className="alert alert-success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Bill {lastSavedBill.billNumber} saved.</strong> Total{' '}
                <span className="mono">{formatRupees(lastSavedBill.total)}</span> deducted from
                stock.
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="alert alert-danger" role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>{errorMessage}</strong>
                {shortages.length > 0 && (
                  <ul className="alert-list">
                    {shortages.map((s) => (
                      <li key={s.itemId}>
                        {s.itemName}: requested <span className="mono">{s.requested}</span>, only{' '}
                        <span className="mono">{s.available}</span> in stock
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSaveBill}>
            <div style={{ marginBottom: 12 }}>
              <label className="field-label" htmlFor="customer-name">
                {paymentMode === 'udhaar'
                  ? 'Customer Name (required for Udhaar)'
                  : 'Customer Name (optional)'}
              </label>
              <input
                id="customer-name"
                type="text"
                className="field-input"
                placeholder={
                  paymentMode === 'udhaar' ? 'Enter customer name' : 'Walk-in customer'
                }
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                maxLength={120}
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <span className="field-label">Payment Mode</span>
              <div className="payment-mode-row" role="group" aria-label="Payment mode">
                {(
                  [
                    { id: 'cash', label: 'Cash' },
                    { id: 'upi', label: 'UPI' },
                    { id: 'udhaar', label: 'Udhaar' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={`payment-mode-btn ${paymentMode === mode.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      setPaymentMode(mode.id);
                      setErrorMessage(null);
                    }}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {draftLines.length === 0 ? (
              <div className="empty-state">
                Tap items on the shelf to add them to this bill.
              </div>
            ) : (
              <div className="bill-lines">
                {draftLines.map((line) => {
                  const item = itemById.get(line.itemId);
                  if (!item) return null;
                  const effectiveQty = line.quantity <= 0 ? 1 : line.quantity;
                  const isShort = effectiveQty > item.stock;
                  const lineTotal = (item.pricePaise * effectiveQty) / 100;

                  return (
                    <div
                      key={line.itemId}
                      className={`bill-line ${isShort ? 'is-short' : ''}`}
                    >
                      <div className="bill-line-top">
                        <div>
                          <div className="bill-line-name">{item.name}</div>
                          <div className="mono bill-line-sub">
                            {formatRupees(item.price)} each · {item.stock} available
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          onClick={() => setLineQuantity(line.itemId, 0)}
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>

                      <div className="bill-line-controls">
                        <div className="qty-stepper">
                          <button
                            type="button"
                            className="qty-btn"
                            onClick={() => setLineQuantity(line.itemId, effectiveQty - 1)}
                            aria-label={`Decrease quantity for ${item.name}`}
                          >
                            <Minus size={14} />
                          </button>
                          <input
                            type="number"
                            min={1}
                            className="qty-input"
                            value={line.quantity === 0 ? '' : line.quantity}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                setDraftLines((prev) =>
                                  prev.map((l) =>
                                    l.itemId === line.itemId ? { ...l, quantity: 0 } : l,
                                  ),
                                );
                                return;
                              }
                              const parsed = parseInt(raw, 10);
                              if (!Number.isNaN(parsed) && parsed > 0) {
                                setLineQuantity(line.itemId, parsed);
                              }
                            }}
                            onBlur={() => {
                              if (line.quantity <= 0) {
                                setLineQuantity(line.itemId, 1);
                              }
                            }}
                            aria-label={`Quantity for ${item.name}`}
                          />
                          <button
                            type="button"
                            className="qty-btn"
                            onClick={() => setLineQuantity(line.itemId, effectiveQty + 1)}
                            aria-label={`Increase quantity for ${item.name}`}
                          >
                            <Plus size={14} />
                          </button>
                        </div>

                        <strong className="mono">{formatRupees(lineTotal)}</strong>
                      </div>

                      {isShort && (
                        <div className="shortage-note">
                          <AlertTriangle size={13} />
                          Only {item.stock} left in stock
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="gst-box">
              <label className="gst-toggle-row">
                <input
                  type="checkbox"
                  checked={applyGst}
                  onChange={(e) => setApplyGst(e.target.checked)}
                />
                <span>Add GST (optional)</span>
              </label>

              {applyGst && (
                <div className="gst-slab-row">
                  {[5, 12, 18, 28].map((slab) => (
                    <button
                      key={slab}
                      type="button"
                      className={`gst-slab-pill ${gstRate === slab ? 'is-selected' : ''}`}
                      onClick={() => setGstRate(slab)}
                    >
                      {slab}%
                    </button>
                  ))}
                  <label className="gst-custom-wrap">
                    <input
                      type="number"
                      min={0}
                      max={28}
                      step="0.5"
                      className="gst-custom-input mono"
                      value={gstRate}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          setGstRate(Math.min(28, Math.max(0, val)));
                        }
                      }}
                      aria-label="Custom GST percentage"
                    />
                    <span className="mono">%</span>
                  </label>
                </div>
              )}
            </div>

            <hr className="bill-divider" />

            {applyGst && effectiveGstRate > 0 && (
              <div className="gst-breakdown">
                <div className="gst-summary-row">
                  <span>Subtotal</span>
                  <span className="mono">{formatRupees(subtotalPaise / 100)}</span>
                </div>
                <div className="gst-summary-row">
                  <span>
                    GST ({effectiveGstRate}% · CGST {formatRupees(cgstPaise / 100)} + SGST{' '}
                    {formatRupees(sgstPaise / 100)})
                  </span>
                  <span className="mono">{formatRupees(gstAmountPaise / 100)}</span>
                </div>
              </div>
            )}

            <div className="bill-total-row">
              <span className="bill-total-label">Total Payable</span>
              <span className="bill-total-amount">{formatRupees(billTotalPaise / 100)}</span>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={draftLines.length === 0 || submitting}
            >
              <ReceiptText size={17} />
              {submitting ? 'Saving Bill...' : 'Save Bill'}
            </button>
          </form>
        </section>

        {/* Right: Shelf Catalog */}
        <section className="panel js-stagger-card" aria-label="Item catalog">
          <div className="panel-header">
            <h3 className="panel-title">Shop Shelf</h3>
            <span className="mono">{items.length} items</span>
          </div>

          <div className="input-wrap">
            <Search size={16} className="input-icon" aria-hidden="true" />
            <input
              type="search"
              className="field-input has-icon"
              placeholder="Search items by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search shelf items"
            />
          </div>

          {filteredItems.length === 0 ? (
            <div className="empty-state" style={{ marginTop: 14 }}>
              No matching items on the shelf.
            </div>
          ) : (
            <div className="catalog-grid">
              {filteredItems.map((item) => {
                const inBillQty = draftQtyMap.get(item.id) ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`catalog-card ${inBillQty > 0 ? 'is-in-bill' : ''}`}
                    onClick={() => addItemToBill(item.id)}
                  >
                    <div className="catalog-card-top">
                      <span className="catalog-name">{item.name}</span>
                      <span className={stockBadgeClass(item.stock)}>
                        {item.stock === 0 ? '0 left' : `${item.stock} left`}
                      </span>
                    </div>
                    <div className="catalog-card-bottom">
                      <span className="catalog-price">{formatRupees(item.price)}</span>
                      <span className="mono">
                        {inBillQty > 0 ? `×${inBillQty} in bill` : '+ Add'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Recent Bills */}
      <section
        className="panel js-stagger-card"
        style={{ marginTop: 22 }}
        aria-label="Recent bills"
      >
        <div className="panel-header">
          <h3 className="panel-title">Recent Bills</h3>
          <span className="mono">{recentBills.length} shown</span>
        </div>

        {recentBills.length === 0 ? (
          <div className="empty-state">No bills recorded yet.</div>
        ) : (
          <div className="bills-list">
            {recentBills.slice(0, 5).map((bill) => (
              <article key={bill.id} className="bill-history-card">
                <div className="bill-history-head">
                  <div>
                    <strong className="mono">{bill.billNumber}</strong>
                    {bill.customerName ? ` · ${bill.customerName}` : ' · Walk-in'}
                    <span
                      className={`badge ${
                        bill.paymentStatus === 'pending'
                          ? 'badge-low'
                          : 'badge-ok'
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
                      onClick={() => handlePrintBill(bill)}
                      title="Print receipt"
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

      {printingBill && (
        <aside className="print-receipt" aria-label="Printable receipt">
          <h2>ShelfSmart</h2>
          <p className="mono">
            {printingBill.billNumber} · {printingBill.businessDate}
          </p>
          <p>Customer: {printingBill.customerName || 'Walk-in'}</p>
          <p>
            Payment:{' '}
            {printingBill.paymentMode === 'udhaar'
              ? printingBill.paymentStatus === 'pending'
                ? 'Udhaar (Pending)'
                : `Udhaar (Paid via ${(printingBill.settledVia ?? 'cash').toUpperCase()})`
              : printingBill.paymentMode.toUpperCase()}
          </p>
          <hr />
          {printingBill.items.map((line, idx) => (
            <div key={idx} className="print-receipt-row">
              <span>
                {line.itemName} × {line.quantity}
              </span>
              <span className="mono">{formatRupees(line.lineTotal)}</span>
            </div>
          ))}
          <hr />
          {printingBill.gstRate > 0 && (
            <>
              <div className="print-receipt-row">
                <span>Subtotal</span>
                <span className="mono">{formatRupees(printingBill.subtotal)}</span>
              </div>
              <div className="print-receipt-row">
                <span>CGST ({printingBill.gstRate / 2}%)</span>
                <span className="mono">{formatRupees(printingBill.cgst)}</span>
              </div>
              <div className="print-receipt-row">
                <span>SGST ({printingBill.gstRate / 2}%)</span>
                <span className="mono">{formatRupees(printingBill.sgst)}</span>
              </div>
            </>
          )}
          <div className="print-receipt-row">
            <strong>Total</strong>
            <strong className="mono">{formatRupees(printingBill.total)}</strong>
          </div>
        </aside>
      )}
    </div>
  );
}
