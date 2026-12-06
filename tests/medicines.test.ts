import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { Database } from "../src/lib/db";
import { ValidationError } from "../src/lib/domain";
import { registerClinic } from "../src/lib/accounts";
import { createPatient, buildDashboard } from "../src/lib/repo";
import {
  cancelRequest,
  createRequest,
  dispenseRequest,
  listMedicines,
  listRequestsForPatient,
  nextBatch,
  recordPurchase,
} from "../src/lib/medicines";
import { ImportError } from "../src/lib/import";
import { importMedicines, tableToMedicineRows } from "../src/lib/medicine-import";
import { freshDb } from "./helpers";

async function setup(t: TestContext) {
  const db = await freshDb(t);
  const { clinicId, userId } = await registerClinic(db, { clinicName: "A", adminName: "A", email: "a@x.in", password: "a-long-password" });
  const patientId = await createPatient(db, clinicId, { name: "Lakshmi", phone: "9840012345", reachedVia: "Walk-in" });
  return { db, clinicId, userId, patientId };
}

async function stockOf(db: Database, clinicId: number, name: string): Promise<number> {
  const m = (await listMedicines(db, clinicId)).find((x) => x.name === name);
  return m?.stock_qty ?? -1;
}

async function expenseTotal(db: Database, clinicId: number): Promise<number> {
  const rows = await db.query<{ total: number }>(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE clinic_id = @clinicId AND kind = 'expense' AND category = 'Medicines & herbs'",
    { clinicId },
  );
  return rows[0].total;
}

test("a purchase adds stock and books the cost as a Medicines & herbs expense", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Triphala", unit: "tablets", quantity: 120, unitCost: 1.2, purchaseDate: "2026-11-01" });
  assert.equal(await stockOf(db, clinicId, "Triphala"), 120);
  assert.equal(await expenseTotal(db, clinicId), 144);
  const dash = await buildDashboard(db, clinicId, { from: "2026-11-01", to: "2026-11-30" });
  assert.equal(dash.totals.expense, 144);
  assert.deepEqual(dash.expenseByCategory, [{ category: "Medicines & herbs", amount: 144 }]);
});

test("buying more of the same medicine adds to its stock, ignoring case", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Brahmi oil", quantity: 5, unitCost: 100 });
  await recordPurchase(db, clinicId, userId, { name: "brahmi OIL", quantity: 3, unitCost: 100 });
  assert.equal((await listMedicines(db, clinicId)).length, 1);
  assert.equal(await stockOf(db, clinicId, "Brahmi oil"), 8);
  assert.equal(await expenseTotal(db, clinicId), 800);
});

test("a zero-cost purchase adds stock but books no expense", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Donated herb", quantity: 2, unitCost: 0 });
  assert.equal(await stockOf(db, clinicId, "Donated herb"), 2);
  assert.equal(await expenseTotal(db, clinicId), 0);
});

test("a patient request is handed over: stock goes down and the request closes", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Ashwagandha", unit: "g", quantity: 100, unitCost: 4 });
  const medId = (await listMedicines(db, clinicId))[0].id;
  const reqId = await createRequest(db, clinicId, { patientId, medicineId: medId, quantity: 30 });
  await dispenseRequest(db, clinicId, userId, reqId, "100");
  assert.equal(await stockOf(db, clinicId, "Ashwagandha"), 70);
  await assert.rejects(dispenseRequest(db, clinicId, userId, reqId, "100"), /already closed/);
  assert.equal(await stockOf(db, clinicId, "Ashwagandha"), 70, "a second hand-over changes nothing");
});

test("handing over more than the stock fails and changes nothing", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Dashamoola", quantity: 2, unitCost: 140 });
  const medId = (await listMedicines(db, clinicId))[0].id;
  const reqId = await createRequest(db, clinicId, { patientId, medicineId: medId, quantity: 5 });
  await assert.rejects(dispenseRequest(db, clinicId, userId, reqId, "100"), /Only 2 unit of Dashamoola in stock, 5 needed/);
  assert.equal(await stockOf(db, clinicId, "Dashamoola"), 2);
});

test("next batch lists what patients asked for beyond stock, plus low-stock items", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Shallaki", quantity: 4, unitCost: 10, reorderLevel: 10 });
  await recordPurchase(db, clinicId, userId, { name: "Triphala", quantity: 50, unitCost: 1, reorderLevel: 20 });
  const shallaki = (await listMedicines(db, clinicId)).find((m) => m.name === "Shallaki")!;
  const triphala = (await listMedicines(db, clinicId)).find((m) => m.name === "Triphala")!;
  await createRequest(db, clinicId, { patientId, medicineId: shallaki.id, quantity: 9 });

  const batch = await nextBatch(db, clinicId);
  const sh = batch.find((b) => b.name === "Shallaki")!;
  const tr = batch.find((b) => b.name === "Triphala");
  // 9 asked, 4 in stock: 5 short for patients. Reorder level 10: 6 short. The larger shortfall wins.
  assert.equal(sh.to_order, 6);
  assert.equal(tr, undefined, "Triphala is above its reorder level and nothing is asked for it");
  assert.deepEqual(sh.patients, ["Lakshmi"]);
  assert.ok(triphala);
});

test("a cancelled request drops off the next batch list", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Brahmi oil", quantity: 1, unitCost: 185 });
  const medId = (await listMedicines(db, clinicId))[0].id;
  const reqId = await createRequest(db, clinicId, { patientId, medicineId: medId, quantity: 3 });
  assert.equal((await nextBatch(db, clinicId)).length, 1);
  await cancelRequest(db, clinicId, userId, reqId);
  assert.equal((await nextBatch(db, clinicId)).length, 0);
});

test("medicine import reports every bad row and saves nothing", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const table = [
    ["name", "quantity", "unit", "unit_cost"],
    ["Triphala", "120", "tablets", "1.2"],
    ["Brahmi oil", "5", "bottles", ""],
    ["", "2", "g", "10"],
  ];
  assert.throws(() => tableToMedicineRows(table), (e: unknown) => e instanceof ImportError && (e as ImportError).errors.map((x) => x.row).join() === "3,4");
  await assert.rejects(importMedicines(db, clinicId, userId, table));
  assert.equal((await listMedicines(db, clinicId)).length, 0);
});

test("medicine import with valid rows adds stock and expenses for rows with a quantity", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const table = [
    ["name", "quantity", "unit", "unit_cost", "reorder_level"],
    ["Triphala", "120", "tablets", "1.2", "100"],
    ["Ashwagandha", "40", "g", "4.5", "500"],
    ["Shallaki capsules", "", "capsules", "", "50"],
  ];
  assert.equal(await importMedicines(db, clinicId, userId, table), 3);
  assert.equal(await stockOf(db, clinicId, "Triphala"), 120);
  assert.equal(await stockOf(db, clinicId, "Shallaki capsules"), 0);
  assert.equal(await expenseTotal(db, clinicId), 144 + 180);
});

test("another clinic cannot see, request, or hand over this clinic's medicines", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  const other = await registerClinic(db, { clinicName: "B", adminName: "B", email: "b@x.in", password: "a-long-password" });
  await recordPurchase(db, clinicId, userId, { name: "Triphala", quantity: 10, unitCost: 1 });
  const medId = (await listMedicines(db, clinicId))[0].id;
  assert.equal((await listMedicines(db, other.clinicId)).length, 0);
  await assert.rejects(createRequest(db, other.clinicId, { patientId, medicineId: medId, quantity: 1 }), /Patient not found/);
  const reqId = await createRequest(db, clinicId, { patientId, medicineId: medId, quantity: 1 });
  await assert.rejects(dispenseRequest(db, other.clinicId, other.userId, reqId, "100"), /Request not found/);
  assert.equal(await stockOf(db, clinicId, "Triphala"), 10);
});

test("quantities must be positive numbers", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await assert.rejects(recordPurchase(db, clinicId, userId, { name: "X", quantity: 0, unitCost: 1 }), ValidationError);
  await assert.rejects(recordPurchase(db, clinicId, userId, { name: "X", quantity: "abc", unitCost: 1 }), ValidationError);
});

test("a large medicine import saves every row in batches, sums repeated names, and logs each purchase", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const table = [["name", "quantity", "unit", "unit_cost", "reorder_level", "supplier", "purchase_date"]];
  for (let i = 1; i <= 120; i++) {
    table.push([`Herb ${i}`, "10", "bottles", String(100 + i), "3", "Arya Vaidya Sala", "2026-12-06"]);
  }
  table.push(["herb 1", "5", "bottles", "100", "7", "", ""]); // same medicine again (case-insensitive)
  table.push(["Free sample", "", "packs", "", "2", "", ""]); // catalogue only, no purchase
  table.push(["Zero cost", "4", "packs", "0", "1", "", ""]); // stock without an expense
  assert.equal(await importMedicines(db, clinicId, userId, table), 123);

  assert.equal((await listMedicines(db, clinicId)).length, 122); // 120 herbs + 2 catalogue-only names
  assert.equal(await stockOf(db, clinicId, "Herb 1"), 15);
  assert.equal(await stockOf(db, clinicId, "Free sample"), 0);
  assert.equal(await stockOf(db, clinicId, "Zero cost"), 4);
  // 120 purchases of 10 units at 100+i, plus one repeat of 5 units at 100 for Herb 1.
  const expected = [...Array(120)].reduce((s, _, i) => s + 10 * (101 + i), 0) + 5 * 100;
  assert.equal(await expenseTotal(db, clinicId), expected);
  const purchases = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM medicine_purchases WHERE clinic_id = @clinicId", { clinicId });
  assert.equal(purchases!.n, 122);
  const audits = await db.one<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE clinic_id = @clinicId AND action = 'medicine.purchase'", { clinicId });
  assert.equal(audits!.n, 122);
});

test("MRP is optional and saved next to the purchase price, and the purchase price still drives the expense", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Triphala", quantity: 10, unitCost: 80, mrp: 120 });
  const med = (await listMedicines(db, clinicId)).find((m) => m.name === "Triphala")!;
  assert.equal(med.mrp, 120);
  assert.equal(await expenseTotal(db, clinicId), 800);
  await recordPurchase(db, clinicId, userId, { name: "Triphala", quantity: 5, unitCost: 85 });
  assert.equal((await listMedicines(db, clinicId)).find((m) => m.name === "Triphala")!.mrp, 120);
  await assert.rejects(recordPurchase(db, clinicId, userId, { name: "X", quantity: 1, unitCost: 1, mrp: "abc" }), ValidationError);
});

test("medicine import reads the mrp column and purchase_price as the purchase price", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const table = [
    ["name", "quantity", "purchase_price", "mrp"],
    ["Brahmi ghritam", "4", "150", "210"],
    ["Brahmi ghritam", "2", "140", ""],
    ["Plain item", "", "", ""],
  ];
  assert.equal(await importMedicines(db, clinicId, userId, table), 3);
  const med = (await listMedicines(db, clinicId)).find((m) => m.name === "Brahmi ghritam")!;
  assert.equal(med.mrp, 210);
  assert.equal(await expenseTotal(db, clinicId), 4 * 150 + 2 * 140);
  assert.throws(() => tableToMedicineRows([["name", "mrp", "quantity", "unit_cost"], ["A", "x", "1", "2"]]), ImportError);
});

test("handing over a medicine books the sold price (after discount) as ledger income for the patient", async (t: TestContext) => {
  const { db, clinicId, userId, patientId } = await setup(t);
  await recordPurchase(db, clinicId, userId, { name: "Aswagandha Choornam", quantity: 10, unitCost: 80, mrp: 120 });
  const medId = (await listMedicines(db, clinicId))[0].id;
  const reqId = await createRequest(db, clinicId, { patientId, medicineId: medId, quantity: 2 });
  await assert.rejects(dispenseRequest(db, clinicId, userId, reqId, ""), /Sold price per unit/);
  await dispenseRequest(db, clinicId, userId, reqId, "100");
  const income = await db.query<{ amount: number; category: string; patient_id: number }>(
    "SELECT amount, category, patient_id FROM transactions WHERE clinic_id = @clinicId AND kind = 'income' AND category = 'Products'",
    { clinicId },
  );
  assert.deepEqual(income, [{ amount: 200, category: "Products", patient_id: patientId }]);
  const rows = await listRequestsForPatient(db, clinicId, patientId);
  assert.equal(rows[0].mrp, 120);
  assert.equal(rows[0].bought_price, 80);
  assert.equal(rows[0].sold_price, 100);
  assert.equal(await stockOf(db, clinicId, "Aswagandha Choornam"), 8);
});
