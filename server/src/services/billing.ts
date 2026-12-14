import mongoose from 'mongoose';
import { getLocalDateString, paiseToRupees } from '../db.js';
import { AppError, InsufficientStockError } from '../errors.js';
import { BillModel } from '../models/Bill.js';
import { ItemModel } from '../models/Item.js';
import type { BillDTO, StockShortageDetail, TodaySummaryDTO } from '../types.js';
import { getLowestStockItems } from './inventory.js';

type LeanBillDoc = {
  _id: mongoose.Types.ObjectId;
  billNumber: string;
  customerName?: string | null;
  subtotalPaise?: number;
  gstRate?: number;
  gstAmountPaise?: number;
  totalPaise: number;
  profitPaise?: number;
  businessDate: string;
  createdAt: Date | string;
  items: Array<{
    itemId: mongoose.Types.ObjectId;
    itemName: string;
    unitCostPaise?: number;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
  }>;
};

function mapBillDoc(doc: LeanBillDoc): BillDTO {
  const gstAmountPaise = doc.gstAmountPaise ?? 0;
  const subtotalPaise = doc.subtotalPaise ?? doc.totalPaise - gstAmountPaise;
  const cgstPaise = Math.floor(gstAmountPaise / 2);
  const sgstPaise = gstAmountPaise - cgstPaise;
  const profitPaise = doc.profitPaise ?? 0;

  return {
    id: doc._id.toString(),
    billNumber: doc.billNumber,
    customerName: doc.customerName ?? null,
    subtotal: paiseToRupees(subtotalPaise),
    subtotalPaise,
    gstRate: doc.gstRate ?? 0,
    gstAmount: paiseToRupees(gstAmountPaise),
    gstAmountPaise,
    cgst: paiseToRupees(cgstPaise),
    sgst: paiseToRupees(sgstPaise),
    total: paiseToRupees(doc.totalPaise),
    totalPaise: doc.totalPaise,
    profit: paiseToRupees(profitPaise),
    profitPaise,
    businessDate: doc.businessDate,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    items: doc.items.map((line) => ({
      itemId: line.itemId.toString(),
      itemName: line.itemName,
      unitCost: paiseToRupees(line.unitCostPaise ?? 0),
      unitCostPaise: line.unitCostPaise ?? 0,
      unitPrice: paiseToRupees(line.unitPricePaise),
      unitPricePaise: line.unitPricePaise,
      quantity: line.quantity,
      lineTotal: paiseToRupees(line.lineTotalPaise),
      lineTotalPaise: line.lineTotalPaise,
    })),
  };
}

export async function listBills(businessDate?: string): Promise<BillDTO[]> {
  const query = businessDate
    ? BillModel.find({ businessDate }).sort({ createdAt: -1 })
    : BillModel.find({}).sort({ createdAt: -1 }).limit(50);

  const docs = await query.lean();
  return docs.map(mapBillDoc);
}

/**
 * Atomically creates a bill and deducts stock inside a MongoDB multi-document
 * ACID transaction (`session.withTransaction`).
 *
 * Guarantees:
 * 1. Duplicate itemIds in the payload are aggregated before validation so
 *    splitting quantities cannot bypass stock limits.
 * 2. Checks all requested items before writing; if any item is missing or
 *    short, throws and aborts the transaction with zero partial updates.
 * 3. Uses a guarded `stock: { $gte: qty }` filter inside the transaction as
 *    defense-in-depth against concurrent counter races.
 */
export async function createBill(
  input: {
    customerName?: string | null;
    gstRate?: number;
    items: Array<{ itemId: string; quantity: number }>;
  },
  now: Date = new Date(),
): Promise<BillDTO> {
  const mergedOrder: string[] = [];
  const requestedQtyByItem = new Map<string, number>();

  for (const line of input.items) {
    if (!mongoose.isValidObjectId(line.itemId)) {
      throw new AppError(400, 'INVALID_ID', `Invalid itemId "${line.itemId}".`);
    }
    if (!requestedQtyByItem.has(line.itemId)) {
      mergedOrder.push(line.itemId);
      requestedQtyByItem.set(line.itemId, line.quantity);
    } else {
      requestedQtyByItem.set(
        line.itemId,
        (requestedQtyByItem.get(line.itemId) ?? 0) + line.quantity,
      );
    }
  }

  const businessDate = getLocalDateString(now);
  const compactDate = businessDate.replaceAll('-', '');
  const cleanCustomer = input.customerName?.trim() || null;

  const session = await mongoose.startSession();
  let createdBill: LeanBillDoc | null = null;

  try {
    await session.withTransaction(async () => {
      const objectIds = mergedOrder.map((id) => new mongoose.Types.ObjectId(id));
      const foundDocs = await ItemModel.find({ _id: { $in: objectIds } })
        .session(session)
        .lean();

      const docById = new Map<string, (typeof foundDocs)[number]>();
      for (const doc of foundDocs) {
        docById.set(doc._id.toString(), doc);
      }

      const missingIds: string[] = [];
      const shortages: StockShortageDetail[] = [];
      const resolvedLines: Array<{
        item: (typeof foundDocs)[number];
        quantity: number;
        lineTotalPaise: number;
      }> = [];

      for (const itemId of mergedOrder) {
        const quantity = requestedQtyByItem.get(itemId)!;
        const item = docById.get(itemId);
        if (!item) {
          missingIds.push(itemId);
          continue;
        }
        if (item.stock < quantity) {
          shortages.push({
            itemId: item._id.toString(),
            itemName: item.name,
            requested: quantity,
            available: item.stock,
          });
        }
        resolvedLines.push({
          item,
          quantity,
          lineTotalPaise: item.pricePaise * quantity,
        });
      }

      if (missingIds.length > 0) {
        throw new AppError(
          404,
          'ITEM_NOT_FOUND',
          `Bill rejected — item(s) not found: ${missingIds.join(', ')}.`,
          { missingItemIds: missingIds },
        );
      }

      if (shortages.length > 0) {
        throw new InsufficientStockError(shortages);
      }

      for (const line of resolvedLines) {
        const updated = await ItemModel.findOneAndUpdate(
          { _id: line.item._id, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          { session, new: true },
        );
        if (!updated) {
          throw new InsufficientStockError([
            {
              itemId: line.item._id.toString(),
              itemName: line.item.name,
              requested: line.quantity,
              available: line.item.stock,
            },
          ]);
        }
      }

      const todayCount = await BillModel.countDocuments({ businessDate }).session(session);
      const sequence = String(todayCount + 1).padStart(4, '0');
      const billNumber = `SS-${compactDate}-${sequence}`;
      const subtotalPaise = resolvedLines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
      const gstRate = input.gstRate ?? 0;
      const gstAmountPaise = gstRate > 0 ? Math.round((subtotalPaise * gstRate) / 100) : 0;
      const totalPaise = subtotalPaise + gstAmountPaise;
      // Retailer margin = (sell - cost) * qty, strictly excluding GST
      const profitPaise = resolvedLines.reduce(
        (sum, l) => sum + (l.item.pricePaise - (l.item.costPricePaise ?? 0)) * l.quantity,
        0,
      );

      const [billDoc] = await BillModel.create(
        [
          {
            billNumber,
            customerName: cleanCustomer,
            subtotalPaise,
            gstRate,
            gstAmountPaise,
            totalPaise,
            profitPaise,
            businessDate,
            items: resolvedLines.map((line) => ({
              itemId: line.item._id,
              itemName: line.item.name,
              unitCostPaise: line.item.costPricePaise ?? 0,
              unitPricePaise: line.item.pricePaise,
              quantity: line.quantity,
              lineTotalPaise: line.lineTotalPaise,
            })),
          },
        ],
        { session },
      );

      createdBill = billDoc.toObject() as LeanBillDoc;
    });
  } finally {
    await session.endSession();
  }

  if (!createdBill) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Failed to persist bill transaction.');
  }

  return mapBillDoc(createdBill);
}

export async function getTodaySummary(now: Date = new Date()): Promise<TodaySummaryDTO> {
  const businessDate = getLocalDateString(now);

  const [aggResult, lowestStockItems] = await Promise.all([
    BillModel.aggregate<{
      totalSalesPaise: number;
      todayProfitPaise: number;
      billCount: number;
      itemsSoldCount: number;
    }>([
      { $match: { businessDate } },
      {
        $project: {
          totalPaise: 1,
          profitPaise: { $ifNull: ['$profitPaise', 0] },
          unitsInBill: { $sum: '$items.quantity' },
        },
      },
      {
        $group: {
          _id: null,
          totalSalesPaise: { $sum: '$totalPaise' },
          todayProfitPaise: { $sum: '$profitPaise' },
          billCount: { $sum: 1 },
          itemsSoldCount: { $sum: '$unitsInBill' },
        },
      },
    ]),
    getLowestStockItems(5),
  ]);

  const metrics = aggResult[0] ?? {
    totalSalesPaise: 0,
    todayProfitPaise: 0,
    billCount: 0,
    itemsSoldCount: 0,
  };

  return {
    date: businessDate,
    totalSales: paiseToRupees(metrics.totalSalesPaise),
    totalSalesPaise: metrics.totalSalesPaise,
    todayProfit: paiseToRupees(metrics.todayProfitPaise),
    todayProfitPaise: metrics.todayProfitPaise,
    billCount: metrics.billCount,
    itemsSoldCount: metrics.itemsSoldCount,
    lowestStockItems,
  };
}
