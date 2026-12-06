// Medicine list import (CSV). Same rules as the patient import: validate every row, save all or nothing.
// A row with a quantity is a purchase: it adds stock and books the cost as an expense. A row without quantity just adds the medicine.
import type { Database } from "./db";
import { ValidationError, optionalDate, optionalText, requireAmount, requireText, todayIso } from "./domain";
import { ImportError, type ImportRowError } from "./import";
import { MEDICINE_EXPENSE_CATEGORY, optionalMrp, optionalQuantity, requireQuantity, round2, round3 } from "./medicines";

export const MEDICINE_IMPORT_MAX_ROWS = 500;

const COLUMN_ALIASES: Record<string, string> = {
  name: "name",
  medicine: "name",
  medicine_name: "name",
  unit: "unit",
  quantity: "quantity",
  qty: "quantity",
  stock: "quantity",
  unit_cost: "unitCost",
  purchase_price: "unitCost",
  bought_price: "unitCost",
  cost: "unitCost",
  price: "unitCost",
  mrp: "mrp",
  reorder_level: "reorderLevel",
  reorder: "reorderLevel",
  supplier: "supplier",
  purchase_date: "purchaseDate",
  date: "purchaseDate",
};

export type MedicineRowInput = {
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
  mrp: number | null;
  reorderLevel: number;
  supplier: string | null;
  purchaseDate: string;
};

// Checks every row and returns all problems together (with row numbers), or the clean rows.
export function tableToMedicineRows(table: string[][]): MedicineRowInput[] {
  if (table.length < 2) throw new ImportError([{ row: 1, message: "The file needs a header row and at least one medicine" }]);
  const errors: ImportRowError[] = [];
  const headers = table[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  const fields = headers.map((h) => {
    const f = COLUMN_ALIASES[h];
    if (!f) errors.push({ row: 1, message: `Unknown column "${h}"` });
    return f ?? null;
  });
  if (!fields.includes("name")) errors.push({ row: 1, message: "Missing required column: name" });
  if (errors.length) throw new ImportError(errors);
  const dataRows = table.slice(1);
  if (dataRows.length > MEDICINE_IMPORT_MAX_ROWS) {
    throw new ImportError([{ row: 1, message: `A file can hold at most ${MEDICINE_IMPORT_MAX_ROWS} medicines` }]);
  }

  const rows: MedicineRowInput[] = [];
  dataRows.forEach((cells, index) => {
    const rowNumber = index + 2;
    const get: Record<string, string> = {};
    fields.forEach((f, col) => {
      if (f) get[f] = (cells[col] ?? "").trim();
    });
    try {
      const name = requireText(get.name, "Medicine name", 120);
      const quantity = optionalQuantity(get.quantity, "Quantity");
      let unitCost = 0;
      if (quantity > 0) {
        if (!get.unitCost) throw new ValidationError("Unit cost is required when a quantity is given");
        unitCost = requireAmount(get.unitCost, "Unit cost");
      } else if (get.unitCost) {
        const n = Number(get.unitCost);
        unitCost = Number.isFinite(n) && n >= 0 ? round2(n) : 0;
      }
      const mrp = optionalMrp(get.mrp);
      const reorderLevel = optionalQuantity(get.reorderLevel, "Reorder level");
      const purchaseDate = optionalDate(get.purchaseDate, "Purchase date") ?? todayIso();
      rows.push({
        name,
        unit: optionalText(get.unit, 20) ?? "unit",
        quantity,
        unitCost,
        mrp,
        reorderLevel,
        supplier: optionalText(get.supplier, 120),
        purchaseDate,
      });
    } catch (e) {
      if (e instanceof ValidationError) errors.push({ row: rowNumber, message: e.message });
      else throw e;
    }
  });
  if (errors.length) throw new ImportError(errors);
  return rows;
}

// Saves every medicine row in one transaction. Returns how many rows were saved.
// Writes are batched (one statement per kind of change, using unnest arrays), so the number of
// database round trips does not grow with the number of rows. A large file would otherwise run past
// the host's request timeout.
export async function importMedicines(db: Database, clinicId: number, userId: number, table: string[][]): Promise<number> {
  const rows = tableToMedicineRows(table);
  return db.tx(async (tx) => {
    // 1. Load the clinic's existing medicines once. Names match case-insensitively, as before.
    const existing = await tx.query<{ id: number; name: string; unit: string }>(
      "SELECT id, name, unit FROM medicines WHERE clinic_id = @clinicId",
      { clinicId },
    );
    const medicines = new Map<string, { id: number; unit: string }>();
    for (const m of existing) medicines.set(m.name.toLowerCase(), { id: m.id, unit: m.unit });

    // 2. Create every medicine that is new, in one statement.
    const newByName = new Map<string, MedicineRowInput>();
    for (const r of rows) {
      const key = r.name.toLowerCase();
      if (!medicines.has(key) && !newByName.has(key)) newByName.set(key, r);
    }
    if (newByName.size > 0) {
      const news = [...newByName.values()];
      const created = await tx.query<{ id: number; name: string; unit: string }>(
        `INSERT INTO medicines (clinic_id, name, unit, reorder_level)
         SELECT @clinicId::bigint, t.name, t.unit, t.reorder
         FROM unnest(@names::text[], @units::text[], @reorders::float8[]) AS t(name, unit, reorder)
         RETURNING id, name, unit`,
        {
          clinicId,
          names: news.map((r) => r.name),
          units: news.map((r) => r.unit),
          reorders: news.map((r) => r.reorderLevel),
        },
      );
      for (const m of created) medicines.set(m.name.toLowerCase(), { id: m.id, unit: m.unit });
    }

    const medicineOf = (name: string) => medicines.get(name.toLowerCase())!;

    // 3. Reorder level and MRP: the last row for each medicine sets them, as the row-by-row import did.
    // A row without an MRP keeps the MRP already on the medicine.
    const reorder = new Map<number, number>();
    const mrps = new Map<number, number | null>();
    for (const r of rows) {
      const id = medicineOf(r.name).id;
      reorder.set(id, r.reorderLevel);
      if (r.mrp !== null) mrps.set(id, r.mrp);
    }
    await tx.query(
      `UPDATE medicines m SET reorder_level = v.reorder, mrp = COALESCE(v.mrp, m.mrp)
       FROM unnest(@ids::bigint[], @reorders::float8[], @mrps::float8[]) AS v(id, reorder, mrp)
       WHERE m.id = v.id AND m.clinic_id = @clinicId`,
      {
        clinicId,
        ids: [...reorder.keys()],
        reorders: [...reorder.values()],
        mrps: [...reorder.keys()].map((id) => mrps.get(id) ?? null),
      },
    );

    const purchases = rows.filter((r) => r.quantity > 0);
    if (purchases.length === 0) return rows.length;

    // 4. Stock: add up the quantities per medicine and update each medicine once.
    const stock = new Map<number, number>();
    for (const r of purchases) {
      const id = medicineOf(r.name).id;
      stock.set(id, round3((stock.get(id) ?? 0) + r.quantity));
    }
    await tx.query(
      `UPDATE medicines m SET stock_qty = m.stock_qty + v.qty
       FROM unnest(@ids::bigint[], @qtys::float8[]) AS v(id, qty)
       WHERE m.id = v.id AND m.clinic_id = @clinicId`,
      { clinicId, ids: [...stock.keys()], qtys: [...stock.values()] },
    );

    // 5. One purchase record, expense and audit line per purchase row.
    const totals = purchases.map((r) => round2(r.quantity * r.unitCost));
    await tx.query(
      `INSERT INTO medicine_purchases (clinic_id, medicine_id, quantity, unit_cost, total_cost, supplier, purchase_date, mrp)
       SELECT @clinicId::bigint, t.medicine_id, t.quantity, t.unit_cost, t.total_cost, t.supplier, t.purchase_date, t.mrp
       FROM unnest(@medicineIds::bigint[], @quantities::float8[], @unitCosts::float8[], @totals::float8[],
                   @suppliers::text[], @dates::date[], @mrps::float8[])
         AS t(medicine_id, quantity, unit_cost, total_cost, supplier, purchase_date, mrp)`,
      {
        clinicId,
        medicineIds: purchases.map((r) => medicineOf(r.name).id),
        quantities: purchases.map((r) => r.quantity),
        unitCosts: purchases.map((r) => r.unitCost),
        totals,
        suppliers: purchases.map((r) => r.supplier),
        dates: purchases.map((r) => r.purchaseDate),
        mrps: purchases.map((r) => r.mrp),
      },
    );

    const paid = purchases.filter((_, i) => totals[i] > 0);
    if (paid.length > 0) {
      await tx.query(
        `INSERT INTO transactions (clinic_id, kind, amount, category, description, entry_date)
         SELECT @clinicId::bigint, 'expense', t.amount, @category::text, t.description, t.entry_date
         FROM unnest(@amounts::float8[], @descriptions::text[], @dates::date[])
           AS t(amount, description, entry_date)`,
        {
          clinicId,
          category: MEDICINE_EXPENSE_CATEGORY,
          amounts: paid.map((r) => round2(r.quantity * r.unitCost)),
          descriptions: paid.map(
            (r) =>
              `Medicine purchase: ${r.name} (${r.quantity} ${medicineOf(r.name).unit})${r.supplier ? ` from ${r.supplier}` : ""}`,
          ),
          dates: paid.map((r) => r.purchaseDate),
        },
      );
    }

    await tx.query(
      `INSERT INTO audit_log (clinic_id, user_id, action, detail)
       SELECT @clinicId::bigint, @userId::bigint, 'medicine.purchase', t.detail
       FROM unnest(@details::text[]) AS t(detail)`,
      {
        clinicId,
        userId,
        details: purchases.map((r, i) => `${r.name} x${r.quantity} = ${totals[i]}`),
      },
    );

    return rows.length;
  });
}
