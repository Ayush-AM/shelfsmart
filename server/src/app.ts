import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { getDatabaseHealth } from './db.js';
import { AppError } from './errors.js';
import { createItem, listItems, updateItem } from './services/inventory.js';
import { createBill, getTodaySummary, listBills, settleBill } from './services/billing.js';
import { getShopAnalytics } from './services/analytics.js';
import { generateStockForecast } from './services/forecast.js';

const createItemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(120, 'Item name is too long'),
  costPrice: z
    .number({ invalid_type_error: 'Buy price must be a number' })
    .finite()
    .min(0, 'Buy price cannot be negative')
    .max(10_000_000, 'Buy price exceeds allowed maximum')
    .optional()
    .default(0),
  price: z
    .number({ invalid_type_error: 'Price must be a number' })
    .finite()
    .min(0, 'Price cannot be negative')
    .max(10_000_000, 'Price exceeds allowed maximum'),
  stock: z
    .number({ invalid_type_error: 'Stock must be an integer' })
    .int('Stock must be a whole number')
    .min(0, 'Stock cannot be negative')
    .max(1_000_000, 'Stock exceeds allowed maximum'),
});

const updateItemSchema = z
  .object({
    name: z.string().trim().min(1, 'Item name cannot be empty').max(120).optional(),
    costPrice: z.number().finite().min(0, 'Buy price cannot be negative').max(10_000_000).optional(),
    price: z.number().finite().min(0, 'Price cannot be negative').max(10_000_000).optional(),
    stock: z
      .number()
      .int('Stock must be a whole number')
      .min(0, 'Stock cannot be negative')
      .max(1_000_000)
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.costPrice !== undefined ||
      data.price !== undefined ||
      data.stock !== undefined,
    { message: 'At least one field (name, costPrice, price, or stock) must be provided' },
  );

const createBillSchema = z
  .object({
    customerName: z.string().trim().max(120).optional().nullable(),
    gstRate: z
      .number({ invalid_type_error: 'GST rate must be a number' })
      .finite()
      .min(0, 'GST cannot be negative')
      .max(28, 'GST cannot exceed 28%')
      .optional()
      .default(0),
    paymentMode: z.enum(['cash', 'upi', 'udhaar']).optional().default('cash'),
    items: z
      .array(
        z.object({
          itemId: z.string().trim().min(1, 'Item ID is required'),
          quantity: z
            .number()
            .int('Quantity must be a whole number')
            .positive('Quantity must be at least 1'),
        }),
      )
      .min(1, 'A bill must include at least one item'),
  })
  .refine(
    (data) =>
      data.paymentMode !== 'udhaar' ||
      Boolean(data.customerName && data.customerName.trim().length > 0),
    { message: 'Customer name is required for Udhaar (credit) bills.' },
  );

const settleBillSchema = z.object({
  settledVia: z.enum(['cash', 'upi']).optional().default('cash'),
});

export interface CreateAppOptions {
  now?: () => Date;
  serveStatic?: boolean;
}

export function createApp({ now = () => new Date(), serveStatic = false }: CreateAppOptions = {}) {
  const app = express();

  const rawOrigin = process.env.CORS_ORIGIN?.trim();
  const allowedOrigins = rawOrigin
    ? rawOrigin.split(',').map((s) => s.trim()).filter(Boolean)
    : null;

  app.use(
    cors({
      origin: allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : true,
    }),
  );
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    const database = getDatabaseHealth();
    res.json({
      status: database.connected ? 'ok' : 'degraded',
      timestamp: now().toISOString(),
      database,
    });
  });

  // Items
  app.get('/api/items', async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const items = await listItems(q);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/items', async (req, res, next) => {
    try {
      const parsed = createItemSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid item payload',
          { issues: parsed.error.issues },
        );
      }
      const item = await createItem(parsed.data);
      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/items/:id', async (req, res, next) => {
    try {
      const parsed = updateItemSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid update payload',
          { issues: parsed.error.issues },
        );
      }
      const item = await updateItem(req.params.id, parsed.data);
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // Bills
  app.get('/api/bills', async (req, res, next) => {
    try {
      const date =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : undefined;
      const status =
        req.query.status === 'pending' || req.query.status === 'paid'
          ? req.query.status
          : undefined;
      const bills = await listBills(date, status);
      res.json({ bills });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/bills', async (req, res, next) => {
    try {
      const parsed = createBillSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid bill payload',
          { issues: parsed.error.issues },
        );
      }
      const bill = await createBill(parsed.data, now());
      res.status(201).json({ bill });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/bills/:id/settle', async (req, res, next) => {
    try {
      const parsed = settleBillSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Invalid settle payload',
        );
      }
      const bill = await settleBill(req.params.id, parsed.data.settledVia, now());
      res.json({ bill });
    } catch (err) {
      next(err);
    }
  });

  // Today's summary
  app.get('/api/summary/today', async (_req, res, next) => {
    try {
      const summary = await getTodaySummary(now());
      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  // Analytics & smart stock forecast
  app.get('/api/analytics', async (_req, res, next) => {
    try {
      const analytics = await getShopAnalytics(now());
      res.json(analytics);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/forecast', async (_req, res, next) => {
    try {
      const forecast = await generateStockForecast(now());
      res.json(forecast);
    } catch (err) {
      next(err);
    }
  });

  // Single-request bootstrap for instant initial counter load
  app.get('/api/bootstrap', async (_req, res, next) => {
    try {
      const currentNow = now();
      const [items, summary, bills, pendingBills, analytics] = await Promise.all([
        listItems(),
        getTodaySummary(currentNow),
        listBills(),
        listBills(undefined, 'pending'),
        getShopAnalytics(currentNow),
      ]);
      const todayBills = await listBills(summary.date);
      res.json({
        items,
        summary,
        bills,
        todayBills,
        pendingBills,
        analytics,
      });
    } catch (err) {
      next(err);
    }
  });

  // Optional static serving for unified Node deployment
  if (serveStatic) {
    const clientDist = path.resolve(process.cwd(), '../client/dist');
    if (fs.existsSync(clientDist)) {
      app.use(express.static(clientDist));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(path.join(clientDist, 'index.html'));
      });
    }
  }

  // Centralized error handler
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof AppError) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details ? { details: err.details } : {}),
          },
        });
        return;
      }

      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({
          error: {
            code: 'INVALID_JSON',
            message: 'Request body must be valid JSON.',
          },
        });
        return;
      }

      console.error('[ShelfSmart Cloud API Error]', err);
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        },
      });
    },
  );

  return app;
}
