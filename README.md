# ShelfSmart Cloud

A full-stack retail shop billing & stock ledger built with **React + TypeScript** on the frontend and **Node.js + Express + Mongoose (MongoDB Atlas / local MongoDB)** on the backend — featuring atomic stock billing, wholesale buy/sell profit margin tracking, optional GST billing, Cash/UPI/Udhaar Khata, 7-day shop analytics, and Gemini-powered stock restock predictions.

- **Live Demo:** https://shelfsmart-seven.vercel.app
- **Repository:** https://github.com/Ayush-AM/shelfsmart

## Quick Start (4 Commands)

**Prerequisites:** Node.js `>= 20`, `npm`, and (for persistent cloud storage) a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster URI.

1. Copy the environment file (`server/.env` is gitignored):
   ```bash
   cp server/.env.example server/.env
   ```
   *(On Windows PowerShell: `Copy-Item server\.env.example server\.env`)*  
   Paste your `MONGODB_URI` for persistent MongoDB Atlas storage, and optionally `GEMINI_API_KEY` for AI stock forecasts.  
   > **Note:** In local dev, if `MONGODB_URI` is left blank, the server automatically starts a temporary local in-memory MongoDB ReplicaSet so you can test right away (data resets on server restart until `MONGODB_URI` is set).
2. Install dependencies, then start the API (`:4001`) and React app (`:5174`):
   ```bash
   npm install
   npm run dev
   ```
3. Run the automated MongoDB ReplicaSet ACID transaction tests (9 tests, zero external DB needed):
   ```bash
   npm test
   ```

## Core Features

- **Counter Billing, Optional GST & Payment Modes (`/api/bills`)**: Runs inside `mongoose.startSession()` + `session.withTransaction(...)` on Replica Sets (MongoDB Atlas) with automatic compensating rollback fallback on standalone local `mongod`.
  - Aggregates duplicate `itemId` lines before validation and uses guarded stock updates (`{ _id, stock: { $gte: quantity } }`).
  - **All-or-nothing stock rule:** If *any* item lacks stock, the entire bill aborts and **zero stock or bill documents change**, returning `409 INSUFFICIENT_STOCK`.
  - **Optional GST Slot:** Toggleable per bill (off by default) with `5%`, `12%`, `18%`, `28%`, or custom `%`, computing exact integer-paise `subtotal`, `CGST`, `SGST`, and `total`.
  - **Payment Modes & Pending Khata:** Mark bills as **Cash**, **UPI**, or **Udhaar (Credit)** (requires customer name). Settle unpaid Khata bills with one-click **Mark Paid (Cash / UPI)**.
  - **Print Receipt:** One-click printable receipt formatting from Recent Bills.
- **Stock Catalog & Retailer Margin (`/api/items`)**: Add and edit items with wholesale **Buy Price (`costPrice`)** and counter **Sell Price (`price`)** to track per-item margin (`₹` and `%`) alongside stock, with case-insensitive uniqueness (`nameLower`).
- **Today's Summary (`/api/summary/today`)**: Live sales, **Today's Profit** (strictly excluding GST), **Cash vs. UPI vs. Pending Udhaar** breakdown, **Pending Khata** settlement queue, and the **5 lowest-stock items**.
- **Insights & Smart Stock Forecast (`/api/analytics`, `/api/forecast`)**: 7-day sales & net profit metrics, shelf inventory valuation, top-selling items, CSV stock report export (including buy/sell/margin columns), and Gemini-backed restock predictions (with automatic deterministic velocity fallback).

## Project Structure

```text
shelfsmart-cloud/
├── server/                 # Node.js + Express + TypeScript + Mongoose
│   ├── .env.example        # MONGODB_URI, PORT, CORS_ORIGIN, GEMINI_API_KEY template
│   └── src/
│       ├── db.ts           # MongoDB connection & health status helpers
│       ├── errors.ts       # Typed AppError & InsufficientStockError
│       ├── models/         # Item & Bill Mongoose schemas + indexes
│       ├── services/
│       │   ├── inventory.ts
│       │   ├── billing.ts  # MongoDB ACID session.withTransaction + GST + summary
│       │   ├── analytics.ts# 7-day sales & inventory valuation aggregations
│       │   └── forecast.ts # Gemini stock predictions + deterministic fallback
│       ├── app.ts          # Express routes, CORS allowlist & Zod validation
│       ├── app.test.ts     # 9 Vitest + MongoMemoryReplSet integration tests
│       └── seed.ts         # Deterministic starter counter inventory
├── client/                 # React 19 + Vite + TypeScript + GSAP
│   ├── vercel.json         # SPA routing config for Vercel
│   └── src/
│       ├── styles/         # Slate Atelier OKLCH tokens, responsive CSS & print styles
│       ├── api.ts          # Typed API client supporting VITE_API_URL
│       └── components/     # CounterView, InventoryView, TodayLedgerView, InsightsView
├── render.yaml             # Render Web Service blueprint for backend
└── docs/
    ├── ARCHITECTURE.md     # Mongoose models, ACID transaction flow & UI design
    ├── API.md              # REST API contract & error codes
    └── DEPLOYMENT.md       # MongoDB Atlas + Render + Vercel deployment guide
```

## Documentation

- [AI_LOG.md](./AI_LOG.md) — AI tools used, key prompts, catches/fixes, and manual verification
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Schema, MongoDB transaction guarantees, and UI architecture
- [docs/API.md](./docs/API.md) — Full HTTP API reference
- [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) — Cloud deployment guide (MongoDB Atlas + Render + Vercel)
