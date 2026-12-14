import mongoose from 'mongoose';
import { getLocalDateString, paiseToRupees } from '../db.js';
import { AppError, InsufficientStockError } from '../errors.js';
import { BillModel } from '../models/Bill.js';
import { ItemModel } from '../models/Item.js';
import type {
  BillDTO,
  PaymentMode,
  PaymentStatus,
  StockShortageDetail,
  TodaySummaryDTO,
} from '../types.js';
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
  paymentMode?: PaymentMode;
  paymentStatus?: PaymentStatus;
  settledAt?: Date | string | null;
  settledVia?: 'cash' | 'upi' | null;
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
    paymentMode: doc.paymentMode ?? 'cash',
    paymentStatus: doc.paymentStatus ?? 'paid',
    settledAt:
      doc.settledAt instanceof Date
        ? doc.settledAt.toISOString()
        : doc.settledAt
          ? String(doc.settledAt)
          : null,
    settledVia: doc.settledVia ?? null,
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

export async function listBills(
  businessDate?: string,
  status?: PaymentStatus,
): Promise<BillDTO[]> {
  const filter: Record<string, string> = {};
  if (businessDate) filter.businessDate = businessDate;
  if (status) filter.paymentStatus = status;

  const query = BillModel.find(filter).sort({ createdAt: -1 });
  if (!businessDate && status !== 'pending') {
    query.limit(50);
  }

  const docs = await query.lean();
  return docs.map(mapBillDoc);
}

function isTransactionUnsupportedError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const code = (err as { code?: unknown }).code;
  const message = err instanceof Error ? err.message : String(err);
  return (
    code === 20 ||
    message.includes('Transaction numbers are only allowed on a replica set member or mongos')
  );
}

/**
 * Atomically creates a bill and deducts stock.
 *
 * - Uses MongoDB multi-document ACID transactions (`session.withTransaction`)
 *   on Replica Sets (MongoDB Atlas / MongoMemoryReplSet).
 * - Falls back automatically to guarded updates + compensating rollback when
 *   connected to a standalone local `mongod` instance (e.g. `localhost:27017`).
 */
export async function createBill(
  input: {
    customerName?: string | null;
    gstRate?: number;
    paymentMode?: PaymentMode;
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

  const executeBillCreation = async (
    session: mongoose.ClientSession | null,
  ): Promise<LeanBillDoc> => {
    const objectIds = mergedOrder.map((id) => new mongoose.Types.ObjectId(id));
    const findQuery = ItemModel.find({ _id: { $in: objectIds } });
    if (session) findQuery.session(session);
    const foundDocs = await findQuery.lean();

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

    const deducted: Array<{ itemId: mongoose.Types.ObjectId; quantity: number }> = [];

    try {
      for (const line of resolvedLines) {
        const updated = await ItemModel.findOneAndUpdate(
          { _id: line.item._id, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          session ? { session, new: true } : { new: true },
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
        deducted.push({ itemId: line.item._id, quantity: line.quantity });
      }

      const countQuery = BillModel.countDocuments({ businessDate });
      if (session) countQuery.session(session);
      const todayCount = await countQuery;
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

      const paymentMode: PaymentMode = input.paymentMode ?? 'cash';
      const paymentStatus: PaymentStatus = paymentMode === 'udhaar' ? 'pending' : 'paid';

      const billPayload = {
        billNumber,
        customerName: cleanCustomer,
        subtotalPaise,
        gstRate,
        gstAmountPaise,
        totalPaise,
        profitPaise,
        paymentMode,
        paymentStatus,
        settledAt: null,
        settledVia: null,
        businessDate,
        items: resolvedLines.map((line) => ({
          itemId: line.item._id,
          itemName: line.item.name,
          unitCostPaise: line.item.costPricePaise ?? 0,
          unitPricePaise: line.item.pricePaise,
          quantity: line.quantity,
          lineTotalPaise: line.lineTotalPaise,
        })),
      };

      const [billDoc] = session
        ? await BillModel.create([billPayload], { session })
        : await BillModel.create([billPayload]);

      return billDoc.toObject() as LeanBillDoc;
    } catch (err) {
      if (!session && deducted.length > 0) {
        for (const entry of deducted) {
          await ItemModel.updateOne(
            { _id: entry.itemId },
            { $inc: { stock: entry.quantity } },
          ).catch(() => {});
        }
      }
      throw err;
    }
  };

  const session = await mongoose.startSession();
  let createdBill: LeanBillDoc | null = null;

  try {
    await session.withTransaction(async () => {
      createdBill = await executeBillCreation(session);
    });
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      createdBill = await executeBillCreation(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  if (!createdBill) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Failed to persist bill transaction.');
  }

  return mapBillDoc(createdBill);
}

export async function settleBill(
  id: string,
  settledVia: 'cash' | 'upi' = 'cash',
  now: Date = new Date(),
): Promise<BillDTO> {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', 'Bill ID must be a valid MongoDB ObjectId.');
  }

  const bill = await BillModel.findById(id);
  if (!bill) {
    throw new AppError(404, 'BILL_NOT_FOUND', `Bill #${id} not found.`);
  }

  if (bill.paymentStatus === 'paid') {
    throw new AppError(409, 'ALREADY_PAID', 'This bill is already marked as paid.');
  }

  bill.paymentStatus = 'paid';
  bill.settledAt = now;
  bill.settledVia = settledVia;
  const saved = await bill.save();
  return mapBillDoc(saved.toObject() as LeanBillDoc);
}

export async function getTodaySummary(now: Date = new Date()): Promise<TodaySummaryDTO> {
  const businessDate = getLocalDateString(now);

  const [aggResult, khataAgg, lowestStockItems] = await Promise.all([
    BillModel.aggregate<{
      totalSalesPaise: number;
      todayProfitPaise: number;
      billCount: number;
      itemsSoldCount: number;
      cashPaise: number;
      upiPaise: number;
      udhaarPendingPaise: number;
    }>([
      { $match: { businessDate } },
      {
        $project: {
          totalPaise: 1,
          profitPaise: { $ifNull: ['$profitPaise', 0] },
          unitsInBill: { $sum: '$items.quantity' },
          mode: { $ifNull: ['$paymentMode', 'cash'] },
          status: { $ifNull: ['$paymentStatus', 'paid'] },
          settledVia: { $ifNull: ['$settledVia', null] },
        },
      },
      {
        $group: {
          _id: null,
          totalSalesPaise: { $sum: '$totalPaise' },
          todayProfitPaise: { $sum: '$profitPaise' },
          billCount: { $sum: 1 },
          itemsSoldCount: { $sum: '$unitsInBill' },
          cashPaise: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $and: [{ $eq: ['$mode', 'cash'] }, { $eq: ['$status', 'paid'] }] },
                    {
                      $and: [
                        { $eq: ['$mode', 'udhaar'] },
                        { $eq: ['$status', 'paid'] },
                        { $eq: ['$settledVia', 'cash'] },
                      ],
                    },
                  ],
                },
                '$totalPaise',
                0,
              ],
            },
          },
          upiPaise: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $and: [{ $eq: ['$mode', 'upi'] }, { $eq: ['$status', 'paid'] }] },
                    {
                      $and: [
                        { $eq: ['$mode', 'udhaar'] },
                        { $eq: ['$status', 'paid'] },
                        { $eq: ['$settledVia', 'upi'] },
                      ],
                    },
                  ],
                },
                '$totalPaise',
                0,
              ],
            },
          },
          udhaarPendingPaise: {
            $sum: {
              $cond: [{ $eq: ['$status', 'pending'] }, '$totalPaise', 0],
            },
          },
        },
      },
    ]),
    BillModel.aggregate<{
      totalPendingKhataPaise: number;
      pendingKhataCount: number;
    }>([
      { $match: { paymentStatus: 'pending' } },
      {
        $group: {
          _id: null,
          totalPendingKhataPaise: { $sum: '$totalPaise' },
          pendingKhataCount: { $sum: 1 },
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
    cashPaise: 0,
    upiPaise: 0,
    udhaarPendingPaise: 0,
  };
  const khata = khataAgg[0] ?? {
    totalPendingKhataPaise: 0,
    pendingKhataCount: 0,
  };

  return {
    date: businessDate,
    totalSales: paiseToRupees(metrics.totalSalesPaise),
    totalSalesPaise: metrics.totalSalesPaise,
    todayProfit: paiseToRupees(metrics.todayProfitPaise),
    todayProfitPaise: metrics.todayProfitPaise,
    billCount: metrics.billCount,
    itemsSoldCount: metrics.itemsSoldCount,
    paymentBreakdown: {
      cash: paiseToRupees(metrics.cashPaise),
      upi: paiseToRupees(metrics.upiPaise),
      udhaarPending: paiseToRupees(metrics.udhaarPendingPaise),
    },
    totalPendingKhata: paiseToRupees(khata.totalPendingKhataPaise),
    pendingKhataCount: khata.pendingKhataCount,
    lowestStockItems,
  };
}
