# ShelfSmart Cloud Architecture

## Overview

ShelfSmart Cloud separates the **React SPA** (`client/`) from the **Express + Mongoose REST API** (`server/`) so each tier can be developed together locally and deployed independently to cloud platforms (**Vercel** + **Render** + **MongoDB Atlas**).

## MongoDB Collections & Indexes

### `items` (`server/src/models/Item.ts`)
| Field | Type | Constraints / Index |
| --- | --- | --- |
| `name` | `String` | Required, trimmed, max 120 chars |
| `nameLower` | `String` | `unique: true`, indexed — guarantees case-insensitive uniqueness |
| `pricePaise` | `Number` | Integer minor units (`>= 0`) |
| `stock` | `Number` | Integer (`>= 0`), indexed with `{ stock: 1, nameLower: 1 }` |
| `createdAt`, `updatedAt` | `Date` | Managed by Mongoose `timestamps: true` |

### `bills` (`server/src/models/Bill.ts`)
| Field | Type | Constraints / Index |
| --- | --- | --- |
| `billNumber` | `String` | `unique: true` (`SS-YYYYMMDD-0001`) |
| `customerName` | `String \| null` | Optional trimmed string |
| `totalPaise` | `Number` | Integer minor units (`>= 0`) |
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
    J --> K["Insert Bill document in session"]
    K --> L["Transaction COMMITTED"]
    L --> M["201 Created with hydrated BillDTO"]
```

## Frontend Architecture (`client/`)

- **Macrostructure:** `cloud-counter-cockpit` — sticky cockpit bar with live `/api/health` MongoDB status pill, date display, and single-line tabs (`Counter`, `Stock`, `Today`).
- **Theme (`client/src/styles/tokens.css`):** `slate-atelier` OKLCH palette (`Newsreader` + `Inter` + `JetBrains Mono`), glassmorphic bill slip, and GSAP staggered card entrances guarded by `prefers-reduced-motion: reduce`.
