# ShelfSmart Architecture

## Overview

ShelfSmart separates the **React SPA** (`client/`) from the **Express + Mongoose REST API** (`server/`).

- **Local Development:** Runs React (`:5174`) + Express (`:4001`) concurrently, using either your configured `MONGODB_URI` or an automatic in-memory MongoDB ReplicaSet.
- **Cloud Production (Vercel):** Serves `client/dist` as static assets and routes `/api/*` through a single serverless function ([api/index.mjs](../api/index.mjs), configured in [vercel.json](../vercel.json) in region `bom1` near MongoDB Atlas Mumbai).

---

## MongoDB Collections & Indexes

### `items` (`server/src/models/Item.ts`)
| Field | Type | Purpose & Constraints |
| --- | --- | --- |
| `name` | `String` | Required, trimmed, max 120 chars |
| `nameLower` | `String` | `unique: true`, indexed — guarantees case-insensitive uniqueness |
| `costPricePaise` | `Number` | Wholesale buy price in integer paise (`>= 0`, default `0`) |
| `pricePaise` | `Number` | Counter sell price in integer paise (`>= 0`) |
| `stock` | `Number` | Integer shelf quantity (`>= 0`), indexed with `{ stock: 1, nameLower: 1 }` |
| `createdAt`, `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

### `bills` (`server/src/models/Bill.ts`)
| Field | Type | Purpose & Constraints |
| --- | --- | --- |
| `billNumber` | `String` | `unique: true` (`SS-YYYYMMDD-0001`) |
| `customerName` | `String \| null` | Optional for Cash/UPI; required for Udhaar |
| `subtotalPaise` | `Number` | Pre-tax integer paise (`>= 0`) |
| `gstRate` | `Number` | Optional GST percentage (`0`–`28`, default `0`) |
| `gstAmountPaise` | `Number` | Computed GST in integer paise (`>= 0`) |
| `totalPaise` | `Number` | Grand total (`subtotalPaise + gstAmountPaise`) |
| `profitPaise` | `Number` | Retailer net margin (`sum((sell - cost) * qty)`, strictly excluding GST) |
| `paymentMode` | `String` | `'cash' \| 'upi' \| 'udhaar'` (default `'cash'`, indexed) |
| `paymentStatus` | `String` | `'paid' \| 'pending'` (`'pending'` when `'udhaar'`, indexed) |
| `settledAt` | `Date \| null` | Timestamp when an Udhaar bill is marked paid |
| `settledVia` | `String \| null` | `'cash' \| 'upi' \| null` |
| `businessDate` | `String` | `YYYY-MM-DD` local shop date, indexed |
| `items` | `Array` | Embedded line snapshots (`itemId`, `itemName`, `unitCostPaise`, `unitPricePaise`, `quantity`, `lineTotalPaise`) |

---

## Atomic Billing Flow (`POST /api/bills`)

```mermaid
flowchart TD
    A["POST /api/bills"] --> B["Zod schema + ObjectId + Udhaar validation"]
    B --> C["Aggregate duplicate itemId quantities"]
    C --> D["Start MongoDB ClientSession + withTransaction"]
    D --> E["Fetch all items & validate stock"]
    E --> F{"Any missing or stock < qty?"}
    F -- "Yes" --> G["Throw 404 or 409 InsufficientStockError"]
    G --> H["Transaction ABORTED (0 changes)"]
    F -- "No" --> I["findOneAndUpdate stock >= qty ($inc -qty)"]
    I --> J["Compute subtotal, optional GST & profit -> Insert Bill"]
    J --> K["Transaction COMMITTED"]
    K --> L["201 Created with hydrated BillDTO"]
```

- **Replica Set / MongoDB Atlas:** Uses real multi-document ACID transactions (`session.withTransaction`).
- **Standalone Local `mongod` (`code: 20`):** Automatically falls back to guarded updates (`stock: { $gte: qty }`) with compensating rollback (`$inc: { stock: +qty }`) if any step fails.

---

## Analytics, AI Stock Forecast & UI

- **Single-Request Bootstrap (`GET /api/bootstrap`):** Loads items, Today's summary, recent bills, Today's bills, pending Khata bills, and 7-day analytics in one HTTP round-trip so initial Counter render is fast.
- **Analytics (`server/src/services/analytics.ts`):** MongoDB aggregation pipelines compute 7-day daily sales/profit, average bill value, top-selling items, and shelf inventory valuation.
- **Smart Stock Forecast (`server/src/services/forecast.ts`):** Sends real catalog + 7-day sales velocity to Gemini (`@google/genai`), validates strict JSON with Zod and real `itemId`s, and falls back deterministically if unavailable.
- **Frontend (`client/`):** React 19 + TypeScript + Vite (`Slate Atelier` OKLCH design tokens in `tokens.css`), CSS `@keyframes cardFadeUp` entrances (respecting `prefers-reduced-motion: reduce`), `ReceiptModal` with `jsPDF` PDF download, and `@media print` styling.
