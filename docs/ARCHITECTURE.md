# ShelfSmart Cloud Architecture

## Overview

ShelfSmart Cloud separates the **React SPA** (`client/`) from the **Express + Mongoose REST API** (`server/`) so each tier runs seamlessly in local development (`:5174` / `:4001`) and deploys independently to cloud platforms (**Vercel** + **Render** + **MongoDB Atlas**).

## MongoDB Collections & Indexes

### `items` (`server/src/models/Item.ts`)
| Field | Type | Constraints / Index |
| --- | --- | --- |
| `name` | `String` | Required, trimmed, max 120 chars |
| `nameLower` | `String` | `unique: true`, indexed — guarantees case-insensitive uniqueness |
| `costPricePaise` | `Number` | Wholesale buy price in integer minor units (`>= 0`, default `0`) |
| `pricePaise` | `Number` | Counter sell price in integer minor units (`>= 0`) |
| `stock` | `Number` | Integer (`>= 0`), indexed with `{ stock: 1, nameLower: 1 }` |
| `createdAt`, `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

### `bills` (`server/src/models/Bill.ts`)
| Field | Type | Constraints / Index |
| --- | --- | --- |
| `billNumber` | `String` | `unique: true` (`SS-YYYYMMDD-0001`) |
| `customerName` | `String \| null` | Optional trimmed string |
| `subtotalPaise` | `Number` | Pre-tax integer minor units (`>= 0`) |
| `gstRate` | `Number` | Optional GST percentage (`0`–`28`, default `0`) |
| `gstAmountPaise` | `Number` | Computed GST in integer minor units (`>= 0`) |
| `totalPaise` | `Number` | Grand total (`subtotalPaise + gstAmountPaise`) |
| `profitPaise` | `Number` | Retailer net margin (`sum((sell - cost) * qty)`, strictly excluding GST) |
| `businessDate` | `String` | `YYYY-MM-DD` local shop date, indexed |
| `items` | `Array` | Embedded snapshots (`itemId`, `itemName`, `unitPricePaise`, `quantity`, `lineTotalPaise`) |

## ACID Billing Flow (`session.withTransaction`)

```mermaid
flowchart TD
    A["POST /api/bills"] --> B["Zod schema + ObjectId validation"]
    B --> C["Aggregate duplicate itemId quantities"]
    C --> D["Start MongoDB ClientSession + withTransaction"]
    D --> E["Fetch all items in session"]
    E --> F{"Any missing or stock < qty?"}
    F -- "Yes" --> G["Throw AppError / InsufficientStockError"]
    G --> H["Transaction ABORTED (0 changes)"]
    H --> I["404 or 409 with shortages list"]
    F -- "No" --> J["findOneAndUpdate stock >= qty ($inc -qty)"]
    J --> K["Compute subtotal + optional GST -> Insert Bill"]
    K --> L["Transaction COMMITTED"]
    L --> M["201 Created with hydrated BillDTO"]
```

## Analytics, AI Stock Forecast & Storage Mode

- **Storage Mode:** Every item, stock edit, bill, and GST record is persisted in MongoDB (`items` and `bills` collections). In local dev without `MONGODB_URI`, `server/src/index.ts` boots an in-memory `MongoMemoryReplSet` automatically; setting `MONGODB_URI` in `server/.env` switches immediately to persistent **MongoDB Atlas**.
- **Analytics (`server/src/services/analytics.ts`):** Runs MongoDB aggregation pipelines for 7-day daily sales, average bill value, top-selling items, and shelf valuation.
- **Smart Stock Forecast (`server/src/services/forecast.ts`):** Sends real catalog + 7-day sales velocity to Gemini (`@google/genai`), validates strict JSON against Zod and authoritative `itemId`s, and falls back deterministically if the model is unavailable.

## Frontend Architecture (`client/`)

- **Macrostructure:** `cloud-counter-cockpit` — sticky bar with shop title, local date, single-line tabs (`Counter`, `Stock`, `Today`, `Insights`), and live Today's sales pill.
- **Theme (`client/src/styles/tokens.css`):** `slate-atelier` OKLCH palette (`Newsreader` + `Inter` + `JetBrains Mono`), glassmorphic surfaces, `@media print` receipt layout, and GSAP staggered card entrances guarded by `prefers-reduced-motion: reduce`.
