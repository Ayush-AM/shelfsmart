# ShelfSmart Cloud REST API

Base URL (local dev): `http://localhost:4000/api`  
Production: `<VITE_API_URL>/api`

All monetary fields in requests and responses use **INR rupees** (exact to 2 decimals, stored internally in MongoDB as integer `paise`).

---

## Health

### `GET /api/health`
Reports API status and live MongoDB connection state (never exposes connection credentials).

```json
{
  "status": "ok",
  "timestamp": "2026-12-14T10:00:00.000Z",
  "database": {
    "connected": true,
    "readyState": 1,
    "host": "cluster0-shard-00-00.xxxxx.mongodb.net",
    "dbName": "shelfsmart"
  }
}
```

---

## Items

### `GET /api/items`
Lists all items ordered alphabetically (`nameLower ASC`). Supports optional `?q=` substring filter.

### `POST /api/items`
Creates an item (`{ name, costPrice?, price, stock }`). `costPrice` is the wholesale buy price (default `0`), used to compute retailer margin (`price - costPrice`). Returns `201 Created`, `400 VALIDATION_ERROR`, or `409 DUPLICATE_ITEM`.

### `PATCH /api/items/:id`
Updates `name`, `costPrice`, `price`, and/or `stock` for a MongoDB ObjectId. Returns `200 OK`, `400 INVALID_ID` / `VALIDATION_ERROR`, `404 ITEM_NOT_FOUND`, or `409 DUPLICATE_ITEM`.

---

## Bills

### `GET /api/bills`
Lists recent bills (limit 50, newest first). Supports optional `?date=YYYY-MM-DD` and `?status=pending|paid` (e.g. `?status=pending` returns all unpaid Udhaar bills).

### `POST /api/bills`
Creates a bill and deducts stock inside a MongoDB ACID transaction (`session.withTransaction`). Supports optional `gstRate` (`0`–`28`, default `0`) and `paymentMode` (`"cash" | "upi" | "udhaar"`, default `"cash"` — customerName required when `"udhaar"`).

**Request Body:**
```json
{
  "customerName": "Ramesh",
  "gstRate": 18,
  "paymentMode": "cash",
  "items": [
    { "itemId": "660000000000000000000001", "quantity": 2 }
  ]
}
```

### `PATCH /api/bills/:id/settle`
Marks a pending Udhaar bill as paid (`{ "settledVia": "cash" | "upi" }`). Returns `200 OK`, `404 BILL_NOT_FOUND`, or `409 ALREADY_PAID`.

**Response `409 Conflict` (Insufficient Stock — zero changes committed):**
```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Bill rejected — insufficient stock for: Red Label Tea 250 g (requested 5, available 3). No stock was changed.",
    "details": {
      "shortages": [
        {
          "itemId": "675d4a1b9e2c4f0012345679",
          "itemName": "Red Label Tea 250 g",
          "requested": 5,
          "available": 3
        }
      ]
    }
  }
}
```

---

## Today's Summary

### `GET /api/summary/today`
Aggregates `totalSales`, `billCount`, and `itemsSoldCount` for today's local `businessDate`, plus `lowestStockItems` (up to 5 items sorted by `{ stock: 1, nameLower: 1 }`).

---

## Analytics & Smart Stock Forecast

### `GET /api/analytics`
Returns shelf inventory valuation (`totalInventoryValue`, `totalUnitsInStock`, `outOfStockCount`, `lowStockCount`), 7-day sales totals (`periodSales`, `periodBillCount`, `averageBillValue`, `dailySales`), and `topSellingItems`.

### `GET /api/forecast`
Generates a structured stock forecast (`headline`, `priorityRestocks`, `shopTips`) using Gemini when `GEMINI_API_KEY` is configured on the server, falling back deterministically to sales-velocity & stock-threshold analysis if offline or unconfigured.
