import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getLocalDateString, paiseToRupees } from '../db.js';
import { BillModel } from '../models/Bill.js';
import { ItemModel } from '../models/Item.js';
import type { RestockPredictionItem, StockForecastDTO } from '../types.js';

const forecastResponseSchema = z.object({
  headline: z.string().trim().min(1).max(220),
  priorityRestocks: z
    .array(
      z.object({
        itemId: z.string().trim().min(1),
        urgency: z.enum(['critical', 'soon', 'watch']),
        estimatedDaysLeft: z.number().int().min(0).max(365).nullable(),
        recommendedRestockQty: z.number().int().min(1).max(500),
        reason: z.string().trim().min(1).max(200),
      }),
    )
    .max(8),
  shopTips: z.array(z.string().trim().min(1).max(220)).min(1).max(4),
});

interface ItemSnapshot {
  id: string;
  name: string;
  price: number;
  stock: number;
  unitsSoldLast7Days: number;
}

function buildDeterministicForecast(
  snapshots: ItemSnapshot[],
  now: Date,
): StockForecastDTO {
  const sorted = [...snapshots].sort((a, b) => {
    const aDays = a.unitsSoldLast7Days > 0 ? a.stock / (a.unitsSoldLast7Days / 7) : a.stock + 100;
    const bDays = b.unitsSoldLast7Days > 0 ? b.stock / (b.unitsSoldLast7Days / 7) : b.stock + 100;
    if (a.stock !== b.stock && (a.stock <= 5 || b.stock <= 5)) {
      return a.stock - b.stock;
    }
    return aDays - bDays;
  });

  const candidates = sorted.filter((s) => s.stock <= 8 || s.unitsSoldLast7Days > 0).slice(0, 6);
  const priorityRestocks: RestockPredictionItem[] = candidates.map((item) => {
    const dailyAvg = item.unitsSoldLast7Days / 7;
    const estimatedDaysLeft = dailyAvg > 0 ? Math.max(0, Math.floor(item.stock / dailyAvg)) : null;

    let urgency: 'critical' | 'soon' | 'watch' = 'watch';
    if (item.stock <= 2 || (estimatedDaysLeft !== null && estimatedDaysLeft <= 2)) {
      urgency = 'critical';
    } else if (item.stock <= 5 || (estimatedDaysLeft !== null && estimatedDaysLeft <= 5)) {
      urgency = 'soon';
    }

    const targetStock = Math.max(12, Math.ceil(dailyAvg * 14));
    const recommendedRestockQty = Math.max(5, targetStock - item.stock);

    let reason = `${item.stock} units remaining on shelf.`;
    if (item.stock === 0) {
      reason = 'Out of stock right now — restock immediately to avoid missed sales.';
    } else if (item.unitsSoldLast7Days > 0) {
      reason = `Sold ${item.unitsSoldLast7Days} in the last 7 days with ${item.stock} left on shelf.`;
    } else if (item.stock <= 3) {
      reason = `Only ${item.stock} left on shelf — close to running out.`;
    }

    return {
      itemId: item.id,
      itemName: item.name,
      currentStock: item.stock,
      urgency,
      estimatedDaysLeft,
      recommendedRestockQty,
      reason,
    };
  });

  const criticalCount = priorityRestocks.filter((i) => i.urgency === 'critical').length;
  const soonCount = priorityRestocks.filter((i) => i.urgency === 'soon').length;

  let headline = 'Shelf stock looks steady across your catalog.';
  if (criticalCount > 0) {
    headline = `${criticalCount} item${criticalCount > 1 ? 's need' : ' needs'} urgent restocking, with ${soonCount} more running low.`;
  } else if (soonCount > 0) {
    headline = `${soonCount} shelf item${soonCount > 1 ? 's are' : ' is'} running low and should be reordered soon.`;
  }

  const totalSold = snapshots.reduce((sum, s) => sum + s.unitsSoldLast7Days, 0);
  const topMover = [...snapshots].sort((a, b) => b.unitsSoldLast7Days - a.unitsSoldLast7Days)[0];

  const shopTips: string[] = [];
  if (priorityRestocks[0]) {
    shopTips.push(
      `Prioritize reordering ${priorityRestocks[0].itemName} (+${priorityRestocks[0].recommendedRestockQty} units recommended).`,
    );
  }
  if (topMover && topMover.unitsSoldLast7Days > 0) {
    shopTips.push(
      `${topMover.name} is your fastest mover recently (${topMover.unitsSoldLast7Days} units billed). Keep buffer stock ready.`,
    );
  }
  if (totalSold === 0) {
    shopTips.push(
      'Record a few bills at the Counter to unlock day-by-day velocity and run-out predictions.',
    );
  } else {
    shopTips.push('Review the 5 lowest-stock items before placing your next supplier order.');
  }

  return {
    generatedAt: now.toISOString(),
    headline,
    priorityRestocks,
    shopTips,
  };
}

export async function generateStockForecast(
  now: Date = new Date(),
): Promise<StockForecastDTO> {
  const dates: string[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    dates.push(getLocalDateString(d));
  }

  const [items, velocityAgg] = await Promise.all([
    ItemModel.find({}).sort({ stock: 1, nameLower: 1 }).lean(),
    BillModel.aggregate<{ _id: string; unitsSold: number }>([
      { $match: { businessDate: { $in: dates } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: { $toString: '$items.itemId' },
          unitsSold: { $sum: '$items.quantity' },
        },
      },
    ]),
  ]);

  const velocityMap = new Map(velocityAgg.map((v) => [v._id, v.unitsSold]));
  const snapshots: ItemSnapshot[] = items.map((item) => {
    const id = item._id.toString();
    return {
      id,
      name: item.name,
      price: paiseToRupees(item.pricePaise),
      stock: item.stock,
      unitsSoldLast7Days: velocityMap.get(id) ?? 0,
    };
  });

  if (snapshots.length === 0) {
    return {
      generatedAt: now.toISOString(),
      headline: 'Add items to your stock catalog to generate restock predictions.',
      priorityRestocks: [],
      shopTips: ['Start by adding your everyday shop items on the Stock tab.'],
    };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildDeterministicForecast(snapshots, now);
  }

  const itemById = new Map(snapshots.map((s) => [s.id, s]));
  const ai = new GoogleGenAI({ apiKey });
  const preferredModel = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const modelCandidates = Array.from(
    new Set([preferredModel, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.5-flash']),
  );

  const prompt = [
    'You are a retail inventory analyst advising a small shopkeeper.',
    'Analyze ONLY the real inventory and 7-day sales data below. Never invent item IDs, names, or numbers not grounded in the input.',
    'Return strictly valid JSON with keys:',
    '- headline: string (1 concise sentence summarizing stock health for the shopkeeper)',
    '- priorityRestocks: array of up to 6 items needing attention first, each with { itemId, urgency ("critical"|"soon"|"watch"), estimatedDaysLeft (integer or null if 0 sold), recommendedRestockQty (integer 5..200), reason (concise plain English) }',
    '- shopTips: array of 2-3 practical, non-technical shopkeeper tips.',
    '',
    `Shop Inventory & 7-Day Sales JSON:\n${JSON.stringify(snapshots)}`,
  ].join('\n');

  for (const model of modelCandidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) continue;

      const parsedJson = JSON.parse(rawText) as unknown;
      const validated = forecastResponseSchema.safeParse(parsedJson);
      if (!validated.success) continue;

      const verifiedRestocks: RestockPredictionItem[] = [];
      const seenIds = new Set<string>();
      for (const pred of validated.data.priorityRestocks) {
        const realItem = itemById.get(pred.itemId);
        if (!realItem || seenIds.has(realItem.id)) continue;
        seenIds.add(realItem.id);
        verifiedRestocks.push({
          itemId: realItem.id,
          itemName: realItem.name,
          currentStock: realItem.stock,
          urgency: pred.urgency,
          estimatedDaysLeft: pred.estimatedDaysLeft,
          recommendedRestockQty: pred.recommendedRestockQty,
          reason: pred.reason,
        });
      }

      if (verifiedRestocks.length === 0) continue;

      return {
        generatedAt: now.toISOString(),
        headline: validated.data.headline,
        priorityRestocks: verifiedRestocks,
        shopTips: validated.data.shopTips,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      console.warn(`[Forecast] Model ${model} unavailable, falling back: ${msg}`);
    }
  }

  return buildDeterministicForecast(snapshots, now);
}
