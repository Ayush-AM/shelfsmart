import { getLocalDateString, paiseToRupees } from '../db.js';
import { BillModel } from '../models/Bill.js';
import { ItemModel } from '../models/Item.js';
import type { AnalyticsDTO, DailySalesPoint, TopSellingItem } from '../types.js';

export async function getShopAnalytics(now: Date = new Date()): Promise<AnalyticsDTO> {
  const periodDays = 7;
  const dates: string[] = [];
  for (let i = periodDays - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    dates.push(getLocalDateString(d));
  }

  const [items, dailyAgg, topAgg] = await Promise.all([
    ItemModel.find({}).lean(),
    BillModel.aggregate<{
      _id: string;
      totalSalesPaise: number;
      subtotalPaise: number;
      profitPaise: number;
      billCount: number;
      unitsSold: number;
    }>([
      { $match: { businessDate: { $in: dates } } },
      {
        $project: {
          businessDate: 1,
          totalPaise: 1,
          subtotalPaise: { $ifNull: ['$subtotalPaise', '$totalPaise'] },
          profitPaise: { $ifNull: ['$profitPaise', 0] },
          unitsInBill: { $sum: '$items.quantity' },
        },
      },
      {
        $group: {
          _id: '$businessDate',
          totalSalesPaise: { $sum: '$totalPaise' },
          subtotalPaise: { $sum: '$subtotalPaise' },
          profitPaise: { $sum: '$profitPaise' },
          billCount: { $sum: 1 },
          unitsSold: { $sum: '$unitsInBill' },
        },
      },
    ]),
    BillModel.aggregate<{
      _id: string;
      itemName: string;
      unitsSold: number;
      revenuePaise: number;
      profitPaise: number;
    }>([
      { $unwind: '$items' },
      {
        $group: {
          _id: { $toString: '$items.itemId' },
          itemName: { $last: '$items.itemName' },
          unitsSold: { $sum: '$items.quantity' },
          revenuePaise: { $sum: '$items.lineTotalPaise' },
          profitPaise: {
            $sum: {
              $multiply: [
                {
                  $subtract: [
                    '$items.unitPricePaise',
                    { $ifNull: ['$items.unitCostPaise', 0] },
                  ],
                },
                '$items.quantity',
              ],
            },
          },
        },
      },
      { $sort: { unitsSold: -1, revenuePaise: -1 } },
      { $limit: 6 },
    ]),
  ]);

  let totalInventoryValuePaise = 0;
  let totalUnitsInStock = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;
  const itemById = new Map<string, { name: string; stock: number }>();

  for (const item of items) {
    totalInventoryValuePaise += item.pricePaise * item.stock;
    totalUnitsInStock += item.stock;
    if (item.stock === 0) outOfStockCount += 1;
    else if (item.stock <= 5) lowStockCount += 1;
    itemById.set(item._id.toString(), { name: item.name, stock: item.stock });
  }

  const dailyByDate = new Map(dailyAgg.map((d) => [d._id, d]));
  let periodSalesPaise = 0;
  let periodSubtotalPaise = 0;
  let periodProfitPaise = 0;
  let periodBillCount = 0;

  const dailySales: DailySalesPoint[] = dates.map((date) => {
    const entry = dailyByDate.get(date);
    const salesPaise = entry?.totalSalesPaise ?? 0;
    const subPaise = entry?.subtotalPaise ?? 0;
    const profPaise = entry?.profitPaise ?? 0;
    const count = entry?.billCount ?? 0;
    periodSalesPaise += salesPaise;
    periodSubtotalPaise += subPaise;
    periodProfitPaise += profPaise;
    periodBillCount += count;
    return {
      date,
      totalSales: paiseToRupees(salesPaise),
      profit: paiseToRupees(profPaise),
      billCount: count,
      unitsSold: entry?.unitsSold ?? 0,
    };
  });

  const topSellingItems: TopSellingItem[] = topAgg.map((row) => {
    const current = itemById.get(row._id);
    return {
      itemId: row._id,
      itemName: current?.name ?? row.itemName,
      unitsSold: row.unitsSold,
      revenue: paiseToRupees(row.revenuePaise),
      profit: paiseToRupees(row.profitPaise),
      currentStock: current?.stock ?? 0,
    };
  });

  const averageBillPaise =
    periodBillCount > 0 ? Math.round(periodSalesPaise / periodBillCount) : 0;
  const averageMarginPercent =
    periodSubtotalPaise > 0
      ? Number(((periodProfitPaise / periodSubtotalPaise) * 100).toFixed(1))
      : 0;

  return {
    periodDays,
    totalInventoryValue: paiseToRupees(totalInventoryValuePaise),
    totalUnitsInStock,
    totalItemsCount: items.length,
    outOfStockCount,
    lowStockCount,
    periodSales: paiseToRupees(periodSalesPaise),
    periodProfit: paiseToRupees(periodProfitPaise),
    averageMarginPercent,
    periodBillCount,
    averageBillValue: paiseToRupees(averageBillPaise),
    dailySales,
    topSellingItems,
  };
}
