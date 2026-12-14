export interface ItemDTO {
  id: string;
  name: string;
  price: number;
  pricePaise: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

export interface BillLineItemDTO {
  itemId: string;
  itemName: string;
  unitPrice: number;
  unitPricePaise: number;
  quantity: number;
  lineTotal: number;
  lineTotalPaise: number;
}

export interface BillDTO {
  id: string;
  billNumber: string;
  customerName: string | null;
  total: number;
  totalPaise: number;
  businessDate: string;
  createdAt: string;
  items: BillLineItemDTO[];
}

export interface TodaySummaryDTO {
  date: string;
  totalSales: number;
  totalSalesPaise: number;
  billCount: number;
  itemsSoldCount: number;
  lowestStockItems: ItemDTO[];
}

export interface StockShortageDetail {
  itemId: string;
  itemName: string;
  requested: number;
  available: number;
}
