import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from './app.js';
import { BillModel } from './models/Bill.js';
import { ItemModel } from './models/Item.js';

describe('ShelfSmart Cloud API (MongoDB ReplicaSet ACID Transactions)', () => {
  let replSet: MongoMemoryReplSet;
  let currentNow: Date;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    await mongoose.connect(replSet.getUri());
    await Promise.all([ItemModel.syncIndexes(), BillModel.syncIndexes()]);
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  }, 30_000);

  beforeEach(async () => {
    await Promise.all([ItemModel.deleteMany({}), BillModel.deleteMany({})]);
    currentNow = new Date(2026, 11, 14, 15, 30, 0);
    app = createApp({ now: () => currentNow });
  });

  it('adds, edits, and lists items with validation and health check', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.database.connected).toBe(true);

    const createRes = await request(app)
      .post('/api/items')
      .send({ name: 'Tata Salt 1 kg', price: 28.5, stock: 12 });

    expect(createRes.status).toBe(201);
    expect(createRes.body.item).toMatchObject({
      name: 'Tata Salt 1 kg',
      price: 28.5,
      stock: 12,
    });

    const itemId = createRes.body.item.id;

    // Duplicate item name (case-insensitive) should be rejected
    const dupRes = await request(app)
      .post('/api/items')
      .send({ name: 'tata salt 1 kg', price: 30, stock: 5 });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_ITEM');

    // Edit price and stock
    const patchRes = await request(app)
      .patch(`/api/items/${itemId}`)
      .send({ price: 29, stock: 20 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.item).toMatchObject({
      id: itemId,
      name: 'Tata Salt 1 kg',
      price: 29,
      stock: 20,
    });

    // Reject negative stock
    const badRes = await request(app)
      .patch(`/api/items/${itemId}`)
      .send({ stock: -1 });
    expect(badRes.status).toBe(400);

    // List items
    const listRes = await request(app).get('/api/items');
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].stock).toBe(20);
  });

  it('creates a multi-item bill, deducts stock, and snapshots prices', async () => {
    const milk = (
      await request(app).post('/api/items').send({ name: 'Amul Milk', price: 27.5, stock: 10 })
    ).body.item;
    const bread = (
      await request(app).post('/api/items').send({ name: 'Brown Bread', price: 45.25, stock: 8 })
    ).body.item;

    const billRes = await request(app)
      .post('/api/bills')
      .send({
        customerName: 'Ramesh',
        items: [
          { itemId: milk.id, quantity: 3 },
          { itemId: bread.id, quantity: 2 },
        ],
      });

    expect(billRes.status).toBe(201);
    expect(billRes.body.bill.total).toBe(173);
    expect(billRes.body.bill.customerName).toBe('Ramesh');
    expect(billRes.body.bill.items).toHaveLength(2);

    const itemsAfter = (await request(app).get('/api/items')).body.items;
    expect(itemsAfter.find((i: { id: string }) => i.id === milk.id).stock).toBe(7);
    expect(itemsAfter.find((i: { id: string }) => i.id === bread.id).stock).toBe(6);

    // Price edit must not mutate historical bill
    await request(app).patch(`/api/items/${milk.id}`).send({ price: 99 });
    const billsRes = await request(app).get('/api/bills');
    expect(billsRes.body.bills[0].total).toBe(173);
    expect(billsRes.body.bills[0].items[0].unitPrice).toBe(27.5);
  });

  it('rejects the whole bill and rolls back everything when any item lacks stock', async () => {
    const itemA = (
      await request(app).post('/api/items').send({ name: 'Parle-G', price: 20, stock: 10 })
    ).body.item;
    const itemB = (
      await request(app).post('/api/items').send({ name: 'Red Label Tea', price: 140, stock: 2 })
    ).body.item;

    const billRes = await request(app)
      .post('/api/bills')
      .send({
        items: [
          { itemId: itemA.id, quantity: 4 },
          { itemId: itemB.id, quantity: 5 },
        ],
      });

    expect(billRes.status).toBe(409);
    expect(billRes.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(billRes.body.error.details.shortages).toEqual([
      {
        itemId: itemB.id,
        itemName: 'Red Label Tea',
        requested: 5,
        available: 2,
      },
    ]);

    // Neither item's stock changed
    const itemsAfter = (await request(app).get('/api/items')).body.items;
    expect(itemsAfter.find((i: { id: string }) => i.id === itemA.id).stock).toBe(10);
    expect(itemsAfter.find((i: { id: string }) => i.id === itemB.id).stock).toBe(2);

    // Zero bills saved and today's sales remain 0
    expect((await request(app).get('/api/bills')).body.bills).toHaveLength(0);
    const summary = (await request(app).get('/api/summary/today')).body;
    expect(summary.totalSales).toBe(0);
    expect(summary.billCount).toBe(0);
  });

  it('prevents bypassing stock limits via duplicate itemIds in the same bill', async () => {
    const oil = (
      await request(app).post('/api/items').send({ name: 'Sunflower Oil', price: 150, stock: 5 })
    ).body.item;

    const billRes = await request(app)
      .post('/api/bills')
      .send({
        items: [
          { itemId: oil.id, quantity: 3 },
          { itemId: oil.id, quantity: 3 },
        ],
      });

    expect(billRes.status).toBe(409);
    expect(billRes.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(billRes.body.error.details.shortages[0]).toMatchObject({
      itemId: oil.id,
      requested: 6,
      available: 5,
    });

    const itemsAfter = (await request(app).get('/api/items')).body.items;
    expect(itemsAfter[0].stock).toBe(5);
  });

  it('computes today summary sales accurately and returns the 5 lowest-stock items', async () => {
    const seed = [
      { name: 'Item A', price: 10, stock: 12 },
      { name: 'Item B', price: 20, stock: 1 },
      { name: 'Item C', price: 30, stock: 4 },
      { name: 'Item D', price: 40, stock: 0 },
      { name: 'Item E', price: 50, stock: 7 },
      { name: 'Item F', price: 60, stock: 3 },
      { name: 'Item G', price: 70, stock: 2 },
    ];
    const created: Array<{ id: string; name: string }> = [];
    for (const entry of seed) {
      const res = await request(app).post('/api/items').send(entry);
      created.push(res.body.item);
    }

    // Yesterday's bill — excluded from today's total
    currentNow = new Date(2026, 11, 13, 22, 0, 0);
    await request(app)
      .post('/api/bills')
      .send({ items: [{ itemId: created[0].id, quantity: 2 }] });

    // Today's bills
    currentNow = new Date(2026, 11, 14, 10, 15, 0);
    await request(app)
      .post('/api/bills')
      .send({ items: [{ itemId: created[0].id, quantity: 3 }] }); // 30
    await request(app)
      .post('/api/bills')
      .send({ items: [{ itemId: created[4].id, quantity: 2 }] }); // 100

    const summaryRes = await request(app).get('/api/summary/today');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.date).toBe('2026-12-14');
    expect(summaryRes.body.totalSales).toBe(130);
    expect(summaryRes.body.billCount).toBe(2);
    expect(summaryRes.body.itemsSoldCount).toBe(5);

    expect(summaryRes.body.lowestStockItems).toHaveLength(5);
    expect(summaryRes.body.lowestStockItems.map((i: { name: string }) => i.name)).toEqual([
      'Item D',
      'Item B',
      'Item G',
      'Item F',
      'Item C',
    ]);
  });

  it('computes 7-day shop analytics and deterministic stock forecast', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const salt = (
        await request(app).post('/api/items').send({ name: 'Tata Salt', price: 28, stock: 10 })
      ).body.item;
      const tea = (
        await request(app).post('/api/items').send({ name: 'Red Label Tea', price: 140, stock: 2 })
      ).body.item;
      const soap = (
        await request(app).post('/api/items').send({ name: 'Dettol Soap', price: 40, stock: 0 })
      ).body.item;

      // Record a bill today
      await request(app)
        .post('/api/bills')
        .send({
          items: [
            { itemId: salt.id, quantity: 3 }, // 84, stock -> 7
            { itemId: tea.id, quantity: 1 }, // 140, stock -> 1
          ],
        });

      const analyticsRes = await request(app).get('/api/analytics');
      expect(analyticsRes.status).toBe(200);
      expect(analyticsRes.body.totalItemsCount).toBe(3);
      expect(analyticsRes.body.outOfStockCount).toBe(1);
      expect(analyticsRes.body.lowStockCount).toBe(1); // tea has 1 left
      expect(analyticsRes.body.totalUnitsInStock).toBe(8); // 7 + 1 + 0
      // Inventory value: 7*28 + 1*140 + 0*40 = 196 + 140 = 336
      expect(analyticsRes.body.totalInventoryValue).toBe(336);
      expect(analyticsRes.body.periodSales).toBe(224);
      expect(analyticsRes.body.periodBillCount).toBe(1);
      expect(analyticsRes.body.averageBillValue).toBe(224);
      expect(analyticsRes.body.dailySales).toHaveLength(7);
      expect(analyticsRes.body.topSellingItems[0]).toMatchObject({
        itemId: salt.id,
        unitsSold: 3,
      });

      const forecastRes = await request(app).get('/api/forecast');
      expect(forecastRes.status).toBe(200);
      expect(forecastRes.body.headline).toBeTruthy();
      expect(forecastRes.body.priorityRestocks.length).toBeGreaterThanOrEqual(2);
      expect(forecastRes.body.priorityRestocks[0].itemId).toBe(soap.id);
      expect(forecastRes.body.priorityRestocks[0].urgency).toBe('critical');
      expect(forecastRes.body.shopTips.length).toBeGreaterThan(0);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  it('supports optional GST rate with CGST/SGST split and defaults to 0 when omitted', async () => {
    const tea = (
      await request(app).post('/api/items').send({ name: 'Assam Tea', price: 100, stock: 10 })
    ).body.item;

    // 1. Bill with optional 18% GST
    const gstBillRes = await request(app)
      .post('/api/bills')
      .send({
        customerName: 'Vikram',
        gstRate: 18,
        items: [{ itemId: tea.id, quantity: 1 }],
      });

    expect(gstBillRes.status).toBe(201);
    expect(gstBillRes.body.bill).toMatchObject({
      subtotal: 100,
      gstRate: 18,
      gstAmount: 18,
      cgst: 9,
      sgst: 9,
      total: 118,
    });

    // 2. Bill without GST (omitted -> 0%)
    const noGstBillRes = await request(app)
      .post('/api/bills')
      .send({
        items: [{ itemId: tea.id, quantity: 1 }],
      });

    expect(noGstBillRes.status).toBe(201);
    expect(noGstBillRes.body.bill).toMatchObject({
      subtotal: 100,
      gstRate: 0,
      gstAmount: 0,
      cgst: 0,
      sgst: 0,
      total: 100,
    });
  });

  it('tracks item cost price, margin, and net retailer profit excluding GST', async () => {
    const coffee = (
      await request(app)
        .post('/api/items')
        .send({ name: 'Filter Coffee', costPrice: 80, price: 100, stock: 10 })
    ).body.item;

    expect(coffee).toMatchObject({
      costPrice: 80,
      price: 100,
      margin: 20,
      marginPercent: 20,
    });

    // Sell 2 units with 18% GST: subtotal 200, GST 36, total 236, net profit = (100 - 80)*2 = 40
    const billRes = await request(app)
      .post('/api/bills')
      .send({
        gstRate: 18,
        items: [{ itemId: coffee.id, quantity: 2 }],
      });

    expect(billRes.status).toBe(201);
    expect(billRes.body.bill).toMatchObject({
      subtotal: 200,
      gstAmount: 36,
      total: 236,
      profit: 40,
    });

    const summary = (await request(app).get('/api/summary/today')).body;
    expect(summary.totalSales).toBe(236);
    expect(summary.todayProfit).toBe(40);

    const analytics = (await request(app).get('/api/analytics')).body;
    expect(analytics.periodSales).toBe(236);
    expect(analytics.periodProfit).toBe(40);
    expect(analytics.averageMarginPercent).toBe(20);
    expect(analytics.topSellingItems[0].profit).toBe(40);
  });

  it('tracks Cash / UPI / Udhaar payment modes and settles Pending Khata bills', async () => {
    const item = (
      await request(app)
        .post('/api/items')
        .send({ name: 'Sugar 1 kg', costPrice: 40, price: 50, stock: 20 })
    ).body.item;

    // Udhaar without customer name must be rejected
    const missingCustomerRes = await request(app)
      .post('/api/bills')
      .send({
        paymentMode: 'udhaar',
        items: [{ itemId: item.id, quantity: 1 }],
      });
    expect(missingCustomerRes.status).toBe(400);

    // Cash (₹100), UPI (₹200), Udhaar (₹150 for Suresh)
    await request(app)
      .post('/api/bills')
      .send({ paymentMode: 'cash', items: [{ itemId: item.id, quantity: 2 }] });
    await request(app)
      .post('/api/bills')
      .send({ paymentMode: 'upi', items: [{ itemId: item.id, quantity: 4 }] });
    const udhaarRes = await request(app)
      .post('/api/bills')
      .send({
        customerName: 'Suresh',
        paymentMode: 'udhaar',
        items: [{ itemId: item.id, quantity: 3 }],
      });

    expect(udhaarRes.status).toBe(201);
    expect(udhaarRes.body.bill.paymentMode).toBe('udhaar');
    expect(udhaarRes.body.bill.paymentStatus).toBe('pending');

    const summaryBefore = (await request(app).get('/api/summary/today')).body;
    expect(summaryBefore.paymentBreakdown).toEqual({
      cash: 100,
      upi: 200,
      udhaarPending: 150,
    });
    expect(summaryBefore.totalPendingKhata).toBe(150);
    expect(summaryBefore.pendingKhataCount).toBe(1);

    const pendingList = (await request(app).get('/api/bills?status=pending')).body.bills;
    expect(pendingList).toHaveLength(1);
    expect(pendingList[0].customerName).toBe('Suresh');

    // Settle Udhaar via UPI
    const settleRes = await request(app)
      .patch(`/api/bills/${udhaarRes.body.bill.id}/settle`)
      .send({ settledVia: 'upi' });
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.bill.paymentStatus).toBe('paid');
    expect(settleRes.body.bill.settledVia).toBe('upi');

    const summaryAfter = (await request(app).get('/api/summary/today')).body;
    expect(summaryAfter.paymentBreakdown).toEqual({
      cash: 100,
      upi: 350,
      udhaarPending: 0,
    });
    expect(summaryAfter.totalPendingKhata).toBe(0);
    expect(summaryAfter.pendingKhataCount).toBe(0);

    const bootstrapRes = await request(app).get('/api/bootstrap');
    expect(bootstrapRes.status).toBe(200);
    expect(bootstrapRes.body).toHaveProperty('items');
    expect(bootstrapRes.body).toHaveProperty('summary');
    expect(bootstrapRes.body).toHaveProperty('bills');
    expect(bootstrapRes.body).toHaveProperty('todayBills');
    expect(bootstrapRes.body).toHaveProperty('pendingBills');
    expect(bootstrapRes.body).toHaveProperty('analytics');
  });
});
