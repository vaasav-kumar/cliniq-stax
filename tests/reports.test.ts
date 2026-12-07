import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { registerClinic } from "../src/lib/accounts";
import { createPatient, createTransaction, createVisit } from "../src/lib/repo";
import {
  csvCell,
  expenseByCategory,
  expenseTransactions,
  expensesCsv,
  listApartmentNames,
  parseReportParams,
  patientsCsv,
  patientsReport,
  profitByMonth,
  revenueByCategory,
  revenueTransactions,
  toCsv,
} from "../src/lib/reports";
import { freshDb } from "./helpers";

async function setup(t: TestContext) {
  const db = await freshDb(t);
  const { clinicId } = await registerClinic(db, { clinicName: "R", adminName: "R", email: "r@x.in", password: "a-long-password" });
  const flat = await createPatient(db, clinicId, { name: "Asha", phone: "9840000001", reachedVia: "Walk-in", registeredOn: "2026-03-10" });
  const apt = await createPatient(db, clinicId, {
    name: "Bala", phone: "9840000002", reachedVia: "Patient referral", isApartment: true, apartmentName: "Sai Towers", doorNumber: "4B", registeredOn: "2026-03-12",
  });
  const income = async (category: string, amount: number, entryDate: string) =>
    createTransaction(db, clinicId, { kind: "income", amount, category, entryDate });
  await income("Consultation", 500, "2026-03-05");
  await income("Panchakarma", 3000, "2026-03-20");
  await income("Products", 240, "2026-04-02");
  await createTransaction(db, clinicId, { kind: "expense", amount: 1000, category: "Rent", entryDate: "2026-03-31" });
  return { db, clinicId, flat, apt };
}

const params = (raw: Record<string, string>) => parseReportParams(raw, "2026-04-30");

test("report parameters fall back to safe defaults and reject unknown values", () => {
  const p = params({ type: "nope", sort: "drop table", dir: "sideways", group: "everything", apartment: "x" });
  assert.equal(p.type, "patients");
  assert.equal(p.sort, "registered");
  assert.equal(p.dir, "desc");
  assert.equal(p.group, "all");
  assert.equal(p.apartment, "all");
  const swapped = params({ type: "revenue", from: "2026-05-01", to: "2026-03-01" });
  assert.ok(swapped.period.from <= swapped.period.to);
  assert.equal(params({ type: "new_old" }).type, "patients", "the old New & old tab is now part of Patients");
});

test("patients report filters by apartment and by new or old, and sorts", async (t: TestContext) => {
  const { db, clinicId } = await setup(t);
  const base = { type: "patients", from: "2026-03-01", to: "2026-03-31" };
  const all = await patientsReport(db, clinicId, params(base));
  assert.equal(all.rows.length, 2);
  assert.equal(all.summary.newCount, 2);
  const apartments = await patientsReport(db, clinicId, params({ ...base, apartment: "apartment" }));
  assert.deepEqual(apartments.rows.map((r) => r.name), ["Bala"]);
  const notApartment = await patientsReport(db, clinicId, params({ ...base, apartment: "not_apartment" }));
  assert.deepEqual(notApartment.rows.map((r) => r.name), ["Asha"]);
  const byName = await patientsReport(db, clinicId, params({ ...base, sort: "name", dir: "asc" }));
  assert.deepEqual(byName.rows.map((r) => r.name), ["Asha", "Bala"]);
  const outside = await patientsReport(db, clinicId, params({ type: "patients", from: "2025-01-01", to: "2025-12-31" }));
  assert.equal(outside.rows.length, 0);
});

test("revenue report filters by income group and sums by category", async (t: TestContext) => {
  const { db, clinicId } = await setup(t);
  const base = { type: "revenue", from: "2026-03-01", to: "2026-04-30" };
  const treatments = await revenueTransactions(db, clinicId, params({ ...base, group: "treatments" }));
  assert.deepEqual(treatments.map((r) => r.category), ["Panchakarma"]);
  const medicines = await revenueTransactions(db, clinicId, params({ ...base, group: "medicines" }));
  assert.deepEqual(medicines.map((r) => r.amount), [240]);
  const everything = await revenueTransactions(db, clinicId, params({ ...base, group: "all" }));
  assert.equal(everything.length, 3, "expenses are not income");
  const byCat = await revenueByCategory(db, clinicId, params({ ...base, view: "category", sort: "amount", dir: "desc" }));
  assert.deepEqual(byCat.map((r) => [r.category, r.total]), [["Panchakarma", 3000], ["Products", 240], ["Consultation", 500]].sort((a, b) => (b[1] as number) - (a[1] as number)));
  const sortedByAmount = await revenueTransactions(db, clinicId, params({ ...base, sort: "amount", dir: "asc" }));
  assert.deepEqual(sortedByAmount.map((r) => r.amount), [240, 500, 3000]);
});

test("profit report shows income, expenses, profit and margin per month with totals", async (t: TestContext) => {
  const { db, clinicId } = await setup(t);
  const { rows, totals } = await profitByMonth(db, clinicId, params({ type: "profit", from: "2026-03-01", to: "2026-04-30", sort: "month", dir: "asc" }));
  assert.deepEqual(rows.map((r) => [r.month, r.income, r.expense, r.profit]), [["2026-03", 3500, 1000, 2500], ["2026-04", 240, 0, 240]]);
  assert.equal(rows[0].margin, 71.4);
  assert.deepEqual([totals.income, totals.expense, totals.profit], [3740, 1000, 2740]);
});

test("CSV output escapes commas, quotes and formulas", () => {
  assert.equal(csvCell("a,b"), "\"a,b\"");
  assert.equal(csvCell("say \"hi\""), "\"say \"\"hi\"\"\"");
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell(-500), "-500");
  assert.equal(toCsv(["A", "B"], [["x", null]]), "A,B\r\nx,\r\n");
});

test("apartment name filter narrows patients and patient income, and lists apartment names", async (t: TestContext) => {
  const { db, clinicId, flat, apt } = await setup(t);
  const base = { type: "patients", from: "2026-03-01", to: "2026-03-31" };
  const bySai = await patientsReport(db, clinicId, parseReportParams({ ...base, apartmentName: "sai towers" }, "2026-04-30"));
  assert.deepEqual(bySai.rows.map((r) => r.name), ["Bala"]);
  const none = await patientsReport(db, clinicId, parseReportParams({ ...base, apartmentName: "Other Towers" }, "2026-04-30"));
  assert.equal(none.rows.length, 0);
  assert.deepEqual(await listApartmentNames(db, clinicId), ["Sai Towers"]);
  // Patient-linked income: one payment from Bala (apartment) and one from Asha (flat).
  await db.query("INSERT INTO transactions (clinic_id, kind, amount, category, entry_date, patient_id) VALUES (@c, 'income', 700, 'Consultation', '2026-03-15', @a)", { c: clinicId, a: apt });
  await db.query("INSERT INTO transactions (clinic_id, kind, amount, category, entry_date, patient_id) VALUES (@c, 'income', 900, 'Consultation', '2026-03-16', @f)", { c: clinicId, f: flat });
  const incomeBySai = await revenueTransactions(db, clinicId, parseReportParams({ type: "revenue", from: "2026-03-01", to: "2026-03-31", apartmentName: "Sai Towers" }));
  assert.deepEqual(incomeBySai.map((r) => r.amount), [700]);
  const apartmentOnly = await revenueByCategory(db, clinicId, parseReportParams({ type: "revenue", from: "2026-03-01", to: "2026-03-31", view: "category", apartment: "apartment" }));
  assert.deepEqual(apartmentOnly.map((r) => r.total), [700]);
});

test("patients tab: new registered in the period, old registered before and visited in it", async (t: TestContext) => {
  const { db, clinicId, flat, apt } = await setup(t);
  const old = await createPatient(db, clinicId, { name: "Chitra", phone: "9840000003", reachedVia: "Website", registeredOn: "2026-01-10" });
  await createVisit(db, clinicId, { patientId: old, visitDate: "2026-03-08", service: "Pain care", fee: 800, status: "completed" });
  await createVisit(db, clinicId, { patientId: flat, visitDate: "2026-03-09", service: "Pain care", fee: 800, status: "completed" });
  const base = { type: "patients", from: "2026-03-01", to: "2026-03-31" };
  const { rows, summary } = await patientsReport(db, clinicId, params(base));
  assert.deepEqual(rows.map((r) => [r.name, r.kind]).sort(), [["Asha", "new"], ["Bala", "new"], ["Chitra", "old"]]);
  assert.equal(summary.newCount, 2);
  assert.equal(summary.oldCount, 1);
  assert.equal(summary.oldVisits, 1);
  const onlyOld = await patientsReport(db, clinicId, params({ ...base, patientType: "old" }));
  assert.deepEqual(onlyOld.rows.map((r) => r.name), ["Chitra"]);
  const onlyNewInApartment = await patientsReport(db, clinicId, params({ ...base, patientType: "new", apartment: "apartment" }));
  assert.deepEqual(onlyNewInApartment.rows.map((r) => r.name), ["Bala"]);
  const byVisits = await patientsReport(db, clinicId, params({ ...base, sort: "visits", dir: "desc" }));
  assert.equal(byVisits.rows[byVisits.rows.length - 1].name, "Bala", "Bala has no visits in the period, so comes last when sorted by visits descending");
  const csv = patientsCsv(rows);
  assert.equal(csv.split("\r\n")[0].split(",")[1], "Name");
  assert.ok(apt > 0);
});

test("apartment names from the checkbox list are trimmed, de-duplicated and matched as a set", async (t: TestContext) => {
  const { db, clinicId, flat } = await setup(t);
  await createPatient(db, clinicId, {
    name: "Deepa", phone: "9840000004", reachedVia: "Walk-in", isApartment: true, apartmentName: "Zenith", doorNumber: "7C", registeredOn: "2026-03-14",
  });
  const p = parseReportParams({ type: "patients", from: "2026-03-01", to: "2026-03-31", apartmentName: [" Sai Towers ", "sai towers", "", "Zenith"] }, "2026-04-30");
  assert.deepEqual(p.apartmentNames, ["Sai Towers", "Zenith"]);
  const both = await patientsReport(db, clinicId, p);
  assert.deepEqual(both.rows.map((r) => r.name).sort(), ["Bala", "Deepa"]);
  assert.ok(flat > 0);
});

test("expenses report filters by category, sorts, and exports", async (t: TestContext) => {
  const { db, clinicId } = await setup(t);
  await createTransaction(db, clinicId, { kind: "expense", amount: 200, category: "Utilities", entryDate: "2026-03-18", description: "Power, March" });
  const base = { type: "expenses", from: "2026-03-01", to: "2026-03-31" };
  const all = await expenseTransactions(db, clinicId, parseReportParams(base));
  assert.equal(all.length, 2);
  const rent = await expenseTransactions(db, clinicId, parseReportParams({ ...base, expenseCategory: "Rent" }));
  assert.deepEqual(rent.map((r) => r.amount), [1000]);
  const ignoredBogus = parseReportParams({ ...base, expenseCategory: "Yachts" });
  assert.equal(ignoredBogus.expenseCategory, "");
  const sorted = await expenseTransactions(db, clinicId, parseReportParams({ ...base, sort: "amount", dir: "asc" }));
  assert.deepEqual(sorted.map((r) => r.amount), [200, 1000]);
  const byCat = await expenseByCategory(db, clinicId, parseReportParams({ ...base, view: "category", sort: "amount", dir: "desc" }));
  assert.deepEqual(byCat.map((r) => [r.category, r.total]), [["Rent", 1000], ["Utilities", 200]]);
  const csv = expensesCsv(sorted);
  assert.equal(csv.split("\r\n")[0], "Date,Category,Description,Amount");
  assert.ok(csv.includes('"Power, March"'));
});
