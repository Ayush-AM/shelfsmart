export type PaymentMode = 'cash' | 'upi' | 'udhaar';
export type PaymentStatus = 'paid' | 'pending';

export interface Item {
  id: string;
  name: string;
  costPrice: number;
  costPricePaise: number;
  price: number;
  pricePaise: number;
  margin: number;
  marginPercent: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

export interface BillLineItem {
  itemId: string;
  itemName: string;
  unitPrice: number;
  unitPricePaise: number;
  quantity: number;
  lineTotal: number;
  lineTotalPaise: number;
}

export interface Bill {
  id: string;
  billNumber: string;
  customerName: string | null;
  subtotal: number;
  subtotalPaise: number;
  gstRate: number;
  gstAmount: number;
  gstAmountPaise: number;
  cgst: number;
  sgst: number;
  total: number;
  totalPaise: number;
  profit: number;
  profitPaise: number;
  paymentMode: PaymentMode;
  paymentStatus: PaymentStatus;
  settledAt: string | null;
  settledVia: 'cash' | 'upi' | null;
  businessDate: string;
  createdAt: string;
  items: BillLineItem[];
}

export interface TodaySummary {
  date: string;
  totalSales: number;
  totalSalesPaise: number;
  todayProfit: number;
  todayProfitPaise: number;
  billCount: number;
  itemsSoldCount: number;
  paymentBreakdown: {
    cash: number;
    upi: number;
    udhaarPending: number;
  };
  totalPendingKhata: number;
  pendingKhataCount: number;
  lowestStockItems: Item[];
}

export interface StockShortageDetail {
  itemId: string;
  itemName: string;
  requested: number;
  available: number;
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  timestamp: string;
  database: {
    connected: boolean;
    readyState: number;
    host: string | null;
    dbName: string | null;
  };
}

export interface DailySalesPoint {
  date: string;
  totalSales: number;
  profit: number;
  billCount: number;
  unitsSold: number;
}

export interface TopSellingItem {
  itemId: string;
  itemName: string;
  unitsSold: number;
  revenue: number;
  profit: number;
  currentStock: number;
}

export interface AnalyticsSummary {
  periodDays: number;
  totalInventoryValue: number;
  totalUnitsInStock: number;
  totalItemsCount: number;
  outOfStockCount: number;
  lowStockCount: number;
  periodSales: number;
  periodProfit: number;
  averageMarginPercent: number;
  periodBillCount: number;
  averageBillValue: number;
  dailySales: DailySalesPoint[];
  topSellingItems: TopSellingItem[];
}

export interface RestockPredictionItem {
  itemId: string;
  itemName: string;
  currentStock: number;
  urgency: 'critical' | 'soon' | 'watch';
  estimatedDaysLeft: number | null;
  recommendedRestockQty: number;
  reason: string;
}

export interface StockForecast {
  generatedAt: string;
  headline: string;
  priorityRestocks: RestockPredictionItem[];
  shopTips: string[];
}

export interface BootstrapPayload {
  items: Item[];
  summary: TodaySummary;
  bills: Bill[];
  todayBills: Bill[];
  pendingBills: Bill[];
  analytics: AnalyticsSummary;
}
