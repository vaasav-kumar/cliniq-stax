import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { Database } from "../src/lib/db";
import { ValidationError } from "../src/lib/domain";
import { registerClinic } from "../src/lib/accounts";
import { buildDashboard, createTransaction, defaultPeriod } from "../src/lib/repo";
import { todayIso } from "../src/lib/domain";
import {
  disburseMedicines,
  listDisburseStock,
  listMedicines,
  listNextBatchItems,
  recordPurchase,
  removeNextBatchItem,
} from "../src/lib/medicines";
import { freshDb } from "./helpers";

async function setup(t: TestContext) {
  const db = await freshDb(t);
  const { clinicId, userId } = await registerClinic(db, { clinicName: "A", adminName: "A", email: "a@x.in", password: "a-long-password" });
  await recordPurchase(db, clinicId, userId, { name: "Triphala", unit: "tablets", quantity: 100, unitCost: 1.2, mrp: 2, purchaseDate: "2026-11-01" });
  await recordPurchase(db, clinicId, userId, { name: "Ashwagandha", unit: "capsules", quantity: 10, unitCost: 5, purchaseDate: "2026-11-01" });
  return { db, clinicId, userId };
}

async function stock(db: Database, clinicId: number, name: string): Promise<number> {
  return (await listMedicines(db, clinicId)).find((m) => m.name === name)?.stock_qty ?? -1;
}

// Sales are dated today, so the dashboard period covers today.
async function income(db: Database, clinicId: number): Promise<number> {
  return (await buildDashboard(db, clinicId, defaultPeriod(todayIso()))).totals.income;
}

test("disbursing without a patient lowers stock and adds the sale to income", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const triphala = (await listDisburseStock(db, clinicId)).find((m) => m.name === "Triphala")!;
  assert.equal(triphala.mrp, 2);
  assert.equal(triphala.bought_price, 1.2);

  await disburseMedicines(db, clinicId, userId, {
    medicineIds: [String(triphala.id)],
    quantities: ["30"],
    soldPrices: ["1.5"],
    backorderNames: [],
    backorderQuantities: [],
    note: "Courier: Sharma",
  });

  assert.equal(await stock(db, clinicId, "Triphala"), 70);
  const sales = await db.query<{ amount: number; category: string; patient_id: number | null; description: string }>(
    "SELECT amount, category, patient_id, description FROM transactions WHERE clinic_id = @clinicId AND kind = 'income'",
    { clinicId },
  );
  assert.equal(sales.length, 1);
  assert.equal(sales[0].amount, 45);
  assert.equal(sales[0].category, "Products");
  assert.equal(sales[0].patient_id, null);
  assert.match(sales[0].description, /Courier: Sharma/);
  assert.equal(await income(db, clinicId), 45);
});

test("a disbursement is all or nothing: a short row changes no stock and no income", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const stockRows = await listDisburseStock(db, clinicId);
  const triphala = stockRows.find((m) => m.name === "Triphala")!;
  const ashwagandha = stockRows.find((m) => m.name === "Ashwagandha")!;

  await assert.rejects(
    disburseMedicines(db, clinicId, userId, {
      medicineIds: [String(triphala.id), String(ashwagandha.id)],
      quantities: ["20", "11"],
      soldPrices: ["2", "6"],
      backorderNames: [],
      backorderQuantities: [],
    }),
    ValidationError,
  );
  assert.equal(await stock(db, clinicId, "Triphala"), 100);
  assert.equal(await stock(db, clinicId, "Ashwagandha"), 10);
  assert.equal(await income(db, clinicId), 0);
});

test("the same medicine in two rows is checked against the total", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  const id = String((await listDisburseStock(db, clinicId)).find((m) => m.name === "Ashwagandha")!.id);
  await assert.rejects(
    disburseMedicines(db, clinicId, userId, {
      medicineIds: [id, id],
      quantities: ["6", "6"],
      soldPrices: ["5", "5"],
      backorderNames: [],
      backorderQuantities: [],
    }),
    /Only 10 capsules/,
  );
  assert.equal(await stock(db, clinicId, "Ashwagandha"), 10);
});

test("medicines not in stock go to the next batch list and can be removed", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await disburseMedicines(db, clinicId, userId, {
    medicineIds: [],
    quantities: [],
    soldPrices: [],
    backorderNames: ["Brahmi oil"],
    backorderQuantities: ["2"],
  });
  const items = await listNextBatchItems(db, clinicId);
  assert.deepEqual(items.map((i) => [i.name, i.quantity]), [["Brahmi oil", 2]]);
  await removeNextBatchItem(db, clinicId, userId, items[0].id);
  assert.equal((await listNextBatchItems(db, clinicId)).length, 0);
});

test("an empty disbursement is rejected", async (t: TestContext) => {
  const { db, clinicId, userId } = await setup(t);
  await assert.rejects(
    disburseMedicines(db, clinicId, userId, { medicineIds: [""], quantities: [""], soldPrices: [""], backorderNames: [], backorderQuantities: [] }),
    /Add at least one medicine/,
  );
});

test("Other needs a custom category, which is saved as the category; Stall is a normal expense", async (t: TestContext) => {
  const { db, clinicId } = await setup(t);
  // Without custom text, "Other" stays "Other".
  await createTransaction(db, clinicId, { kind: "expense", amount: 10, category: "Other", entryDate: "2026-11-05" });
  await createTransaction(db, clinicId, { kind: "expense", amount: 100, category: "Other", customCategory: "Cleaning", entryDate: "2026-11-05" });
  await createTransaction(db, clinicId, { kind: "expense", amount: 50, category: "Stall", entryDate: "2026-11-05" });
  const rows = await db.query<{ category: string }>(
    "SELECT category FROM transactions WHERE clinic_id = @clinicId AND kind = 'expense' AND entry_date = '2026-11-05' ORDER BY id",
    { clinicId },
  );
  assert.deepEqual(rows.map((r) => r.category), ["Other", "Cleaning", "Stall"]);
});
