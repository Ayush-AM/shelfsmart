import { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Check, Copy, Download, Printer, X } from 'lucide-react';
import { formatRupees } from '../api';
import type { Bill } from '../types';

interface ReceiptModalProps {
  bill: Bill;
  onClose: () => void;
}

function formatPaymentLabel(bill: Bill): string {
  if (bill.paymentMode === 'udhaar') {
    return bill.paymentStatus === 'pending'
      ? 'Udhaar (Pending)'
      : `Udhaar (Paid via ${(bill.settledVia ?? 'cash').toUpperCase()})`;
  }
  return bill.paymentMode.toUpperCase();
}

function formatPdfInr(amount: number): string {
  return `Rs. ${amount.toFixed(2)}`;
}

function buildReceiptPlainText(bill: Bill): string {
  const lines: string[] = [
    'ShelfSmart — Receipt',
    `Bill: ${bill.billNumber}`,
    `Date: ${bill.businessDate}`,
    `Customer: ${bill.customerName || 'Walk-in'}`,
    `Payment: ${formatPaymentLabel(bill)}`,
    '--------------------------------',
  ];

  for (const line of bill.items) {
    lines.push(
      `${line.itemName} x ${line.quantity}  (${formatRupees(line.unitPrice)})  ${formatRupees(line.lineTotal)}`,
    );
  }

  lines.push('--------------------------------');
  if (bill.gstRate > 0) {
    lines.push(`Subtotal: ${formatRupees(bill.subtotal)}`);
    lines.push(`CGST (${bill.gstRate / 2}%): ${formatRupees(bill.cgst)}`);
    lines.push(`SGST (${bill.gstRate / 2}%): ${formatRupees(bill.sgst)}`);
  }
  lines.push(`Total: ${formatRupees(bill.total)}`);
  return lines.join('\n');
}

export function ReceiptModal({ bill, onClose }: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDownloadPdf = () => {
    const estimatedHeight = Math.max(
      115,
      78 + bill.items.length * 12 + (bill.gstRate > 0 ? 18 : 0),
    );
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, estimatedHeight],
    });

    const left = 6;
    const right = 74;
    let y = 10;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('ShelfSmart', 40, y, { align: 'center' });
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(bill.billNumber, 40, y, { align: 'center' });
    y += 4;
    doc.text(bill.businessDate, 40, y, { align: 'center' });
    y += 6;

    doc.text('Customer:', left, y);
    doc.text(bill.customerName || 'Walk-in', right, y, { align: 'right' });
    y += 4.5;

    doc.text('Payment:', left, y);
    doc.text(formatPaymentLabel(bill), right, y, { align: 'right' });
    y += 4.5;

    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(left, y, right, y);
    y += 5;

    for (const line of bill.items) {
      const wrappedName = doc.splitTextToSize(line.itemName, 44) as string[];
      doc.setFont('helvetica', 'bold');
      doc.text(wrappedName, left, y);
      doc.text(formatPdfInr(line.lineTotal), right, y, { align: 'right' });
      y += wrappedName.length * 3.8;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(`${line.quantity} x ${formatPdfInr(line.unitPrice)}`, left, y);
      doc.setFontSize(8.5);
      y += 5;
    }

    doc.line(left, y, right, y);
    y += 5;

    if (bill.gstRate > 0) {
      doc.text('Subtotal', left, y);
      doc.text(formatPdfInr(bill.subtotal), right, y, { align: 'right' });
      y += 4.5;

      doc.text(`CGST (${bill.gstRate / 2}%)`, left, y);
      doc.text(formatPdfInr(bill.cgst), right, y, { align: 'right' });
      y += 4.5;

      doc.text(`SGST (${bill.gstRate / 2}%)`, left, y);
      doc.text(formatPdfInr(bill.sgst), right, y, { align: 'right' });
      y += 5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('TOTAL', left, y);
    doc.text(formatPdfInr(bill.total), right, y, { align: 'right' });
    y += 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text('Thank you for shopping with us!', 40, y, { align: 'center' });

    doc.save(`receipt-${bill.billNumber}.pdf`);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildReceiptPlainText(bill));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div
      className="receipt-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Receipt ${bill.billNumber}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="receipt-modal">
        <div className="receipt-modal-bar">
          <strong>Receipt Preview</strong>
          <button
            type="button"
            className="btn btn-ghost receipt-close"
            onClick={onClose}
            aria-label="Close receipt preview"
          >
            <X size={16} />
          </button>
        </div>

        <article className="receipt-paper">
          <div className="receipt-head">
            <h2>ShelfSmart</h2>
            <p className="mono">{bill.billNumber}</p>
            <p className="mono">{bill.businessDate}</p>
          </div>

          <div className="receipt-meta">
            <div className="receipt-row">
              <span>Customer</span>
              <strong>{bill.customerName || 'Walk-in'}</strong>
            </div>
            <div className="receipt-row">
              <span>Payment</span>
              <strong>{formatPaymentLabel(bill)}</strong>
            </div>
          </div>

          <hr className="bill-divider" />

          <div className="receipt-items">
            {bill.items.map((line, idx) => (
              <div key={`${bill.id}-${line.itemId}-${idx}`} className="receipt-row">
                <div>
                  <div>{line.itemName}</div>
                  <div className="mono receipt-unit-sub">
                    {line.quantity} × {formatRupees(line.unitPrice)}
                  </div>
                </div>
                <span className="mono">{formatRupees(line.lineTotal)}</span>
              </div>
            ))}
          </div>

          <hr className="bill-divider" />

          {bill.gstRate > 0 && (
            <div className="receipt-tax-lines">
              <div className="receipt-row">
                <span>Subtotal</span>
                <span className="mono">{formatRupees(bill.subtotal)}</span>
              </div>
              <div className="receipt-row">
                <span>CGST ({bill.gstRate / 2}%)</span>
                <span className="mono">{formatRupees(bill.cgst)}</span>
              </div>
              <div className="receipt-row">
                <span>SGST ({bill.gstRate / 2}%)</span>
                <span className="mono">{formatRupees(bill.sgst)}</span>
              </div>
            </div>
          )}

          <div className="receipt-row receipt-total">
            <strong>Total</strong>
            <strong className="mono">{formatRupees(bill.total)}</strong>
          </div>
        </article>

        <div className="receipt-actions">
          <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={handleDownloadPdf}>
            <Download size={15} />
            Download PDF
          </button>
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={15} />
            Print
          </button>
        </div>
      </div>
    </div>
  );
}
