import type {
  AnalyticsSummary,
  Bill,
  BootstrapPayload,
  HealthStatus,
  Item,
  PaymentMode,
  PaymentStatus,
  StockForecast,
  StockShortageDetail,
  TodaySummary,
} from './types';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly shortages?: StockShortageDetail[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      signal: controller.signal,
      ...init,
    });
  } finally {
    window.clearTimeout(timer);
  }

  const payload = await res.json().catch(() => null);

  if (!res.ok) {
    const err = payload?.error;
    if (!err?.message) {
      throw new ApiError(
        res.status,
        'SERVER_UNAVAILABLE',
        'Server is starting up — please wait a moment and try again.',
      );
    }
    throw new ApiError(
      res.status,
      err.code ?? 'REQUEST_FAILED',
      err.message,
      err.details?.shortages,
    );
  }

  return payload as T;
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export const api = {
  async getHealth(): Promise<HealthStatus> {
    return requestJson<HealthStatus>('/api/health');
  },

  async listItems(query?: string): Promise<Item[]> {
    const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const data = await requestJson<{ items: Item[] }>(`/api/items${qs}`);
    return data.items;
  },

  async createItem(input: {
    name: string;
    costPrice?: number;
    price: number;
    stock: number;
  }): Promise<Item> {
    const data = await requestJson<{ item: Item }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.item;
  },

  async updateItem(
    id: string,
    input: { name?: string; costPrice?: number; price?: number; stock?: number },
  ): Promise<Item> {
    const data = await requestJson<{ item: Item }>(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.item;
  },

  async listBills(date?: string, status?: PaymentStatus): Promise<Bill[]> {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (status) params.set('status', status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const data = await requestJson<{ bills: Bill[] }>(`/api/bills${qs}`);
    return data.bills;
  },

  async createBill(input: {
    customerName?: string;
    gstRate?: number;
    paymentMode?: PaymentMode;
    items: Array<{ itemId: string; quantity: number }>;
  }): Promise<Bill> {
    const data = await requestJson<{ bill: Bill }>('/api/bills', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.bill;
  },

  async settleBill(id: string, settledVia: 'cash' | 'upi' = 'cash'): Promise<Bill> {
    const data = await requestJson<{ bill: Bill }>(`/api/bills/${id}/settle`, {
      method: 'PATCH',
      body: JSON.stringify({ settledVia }),
    });
    return data.bill;
  },

  async getTodaySummary(): Promise<TodaySummary> {
    return requestJson<TodaySummary>('/api/summary/today');
  },

  async getAnalytics(): Promise<AnalyticsSummary> {
    return requestJson<AnalyticsSummary>('/api/analytics');
  },

  async getForecast(): Promise<StockForecast> {
    return requestJson<StockForecast>('/api/forecast');
  },

  async getBootstrap(): Promise<BootstrapPayload> {
    return requestJson<BootstrapPayload>('/api/bootstrap');
  },
};
