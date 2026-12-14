# ShelfSmart Cloud

A full-stack retail shop billing & stock ledger built with **React + TypeScript** on the frontend and **Node.js + Express + Mongoose (MongoDB Atlas)** on the backend — using real MongoDB multi-document ACID transactions for stock safety.

## Quick Start (4 Commands)

**Prerequisites:** Node.js `>= 20`, `npm`, and a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster URI (or local MongoDB replica set).

1. Copy the environment file and paste your `MONGODB_URI`:
   ```bash
   cp server/.env.example server/.env
   ```
   *(On Windows PowerShell: `Copy-Item server\.env.example server\.env`)*
2. Install dependencies, then start the API (`:4000`) and React app (`:5174`):
   ```bash
   npm install
   npm run dev
   ```
3. Run the automated MongoDB ReplicaSet ACID transaction tests (zero external DB needed — uses an in-memory MongoDB replica set):
   ```bash
   npm test
   ```

## Core Features

- **Items Management (`/api/items`)**: Add, edit (name, price, stock), filter, and quick-restock items stored in MongoDB with case-insensitive uniqueness (`nameLower`) and integer minor units (`pricePaise`).
- **ACID Billing (`/api/bills`)**: Runs inside `mongoose.startSession()` + `session.withTransaction(...)`.
  - Aggregates duplicate `itemId` lines before validation.
  - Uses guarded updates (`{ _id, stock: { $gte: quantity } }`) and snapshots `itemName` + `unitPricePaise` onto the bill document.
  - **All-or-nothing stock rule:** If *any* item lacks stock, the MongoDB transaction aborts and **zero stock or bill documents change**, returning `409 INSUFFICIENT_STOCK`.
- **Today's Summary (`/api/summary/today`)**: MongoDB aggregation pipeline computing today's total sales, bill count, and units sold by local `businessDate`, plus the **5 lowest-stock items** sorted ascending.
- **Live Cloud Health (`/api/health`)**: Surfaces live MongoDB connection status directly in the React header.

## Project Structure

```text
shelfsmart-cloud/
├── server/                 # Node.js + Express + TypeScript + Mongoose
│   ├── .env.example        # MONGODB_URI, PORT, CORS_ORIGIN template
│   └── src/
│       ├── db.ts           # MongoDB connection & health status helpers
│       ├── errors.ts       # Typed AppError & InsufficientStockError
│       ├── models/         # Item & Bill Mongoose schemas + indexes
│       ├── services/
│       │   ├── inventory.ts
│       │   └── billing.ts  # MongoDB ACID session.withTransaction + summary
│       ├── app.ts          # Express routes, CORS allowlist & Zod validation
│       ├── app.test.ts     # 5 Vitest + MongoMemoryReplSet integration tests
│       └── seed.ts         # Starter counter inventory
├── client/                 # React 19 + Vite + TypeScript + GSAP
│   ├── vercel.json         # SPA routing config for Vercel
│   └── src/
│       ├── styles/         # Slate Atelier OKLCH tokens & responsive CSS
│       ├── api.ts          # Typed API client supporting VITE_API_URL
│       └── components/     # CounterView, InventoryView, TodayLedgerView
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
