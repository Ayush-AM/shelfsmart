import type { StockShortageDetail } from './types.js';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class InsufficientStockError extends AppError {
  constructor(shortages: StockShortageDetail[]) {
    const summary = shortages
      .map((s) => `${s.itemName} (requested ${s.requested}, available ${s.available})`)
      .join(', ');
    super(
      409,
      'INSUFFICIENT_STOCK',
      `Bill rejected — insufficient stock for: ${summary}. No stock was changed.`,
      { shortages },
    );
    this.name = 'InsufficientStockError';
  }
}
