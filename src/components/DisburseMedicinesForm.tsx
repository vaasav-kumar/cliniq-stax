"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { formatINR } from "@/lib/domain";
import type { MedicineActionState } from "@/app/(app)/medicines/actions";

export type StockOption = {
  id: number;
  name: string;
  unit: string;
  stock_qty: number;
  mrp: number | null;
  bought_price: number | null;
};

type SaleRow = { key: number; medicineId: string; quantity: string; soldPrice: string };
type OrderRow = { key: number; name: string; quantity: string };

type Action = (prev: MedicineActionState, form: FormData) => Promise<MedicineActionState>;

let nextKey = 1;
const newSale = (): SaleRow => ({ key: nextKey++, medicineId: "", quantity: "", soldPrice: "" });
const newOrder = (): OrderRow => ({ key: nextKey++, name: "", quantity: "" });

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? "Saving..." : "Save"}</button>;
}

// Form for medicines handed out without a patient record (stalls, couriers, walk-in sales). Lives on its own page.
export default function DisburseMedicinesForm({ stock, action }: { stock: StockOption[]; action: Action }) {
  const [state, formAction] = useFormState(action, {});
  const [sales, setSales] = useState<SaleRow[]>([newSale()]);
  const [orders, setOrders] = useState<OrderRow[]>([]);

  // After a successful save, clear the rows. The stock figures refresh from the server.
  useEffect(() => {
    if (state?.ok) {
      setSales([newSale()]);
      setOrders([]);
    }
  }, [state]);

  const byId = new Map(stock.map((m) => [String(m.id), m]));

  function updateSale(key: number, patch: Partial<SaleRow>) {
    setSales((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function updateOrder(key: number, patch: Partial<OrderRow>) {
    setOrders((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  return (
    <div className="card">
        <form action={formAction} className="stack">
          {state?.ok ? <p className="muted">Saved. Stock and income are updated.</p> : null}
          <p className="muted">
            For stalls, couriers and sales with no patient record. Stock goes down and each sale is added to income.
          </p>

          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th className="num">In stock</th>
                  <th className="num">MRP</th>
                  <th className="num">Bought at</th>
                  <th className="num">Quantity</th>
                  <th className="num">Sold price per unit (₹)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sales.map((row) => {
                  const med = byId.get(row.medicineId);
                  return (
                    <tr key={row.key}>
                      <td>
                        <select name="medicineId" value={row.medicineId} onChange={(e) => updateSale(row.key, { medicineId: e.target.value })}>
                          <option value="">Choose…</option>
                          {stock.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
                        </select>
                      </td>
                      <td className="num">{med ? med.stock_qty : "—"}</td>
                      <td className="num">{med?.mrp != null ? formatINR(med.mrp) : "—"}</td>
                      <td className="num">{med?.bought_price != null ? formatINR(med.bought_price) : "—"}</td>
                      <td>
                        <input name="quantity" type="number" min="0" step="any" inputMode="decimal" value={row.quantity}
                          onChange={(e) => updateSale(row.key, { quantity: e.target.value })} style={{ width: 90 }} />
                      </td>
                      <td>
                        <input name="soldPrice" type="number" min="0" step="0.01" inputMode="decimal" value={row.soldPrice}
                          onChange={(e) => updateSale(row.key, { soldPrice: e.target.value })} style={{ width: 120 }} />
                      </td>
                      <td>
                        <button type="button" className="secondary" disabled={sales.length === 1 && !row.medicineId && !row.quantity && !row.soldPrice}
                          onClick={() => setSales((rows) => (rows.length === 1 ? [newSale()] : rows.filter((r) => r.key !== row.key)))}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div>
            <button type="button" className="secondary" onClick={() => setSales((rows) => [...rows, newSale()])}>+ Add row</button>
          </div>

          <h3>Not in stock: add to next batch</h3>
          <p className="muted">Medicines to buy later. They appear on the Next batch page until you remove them.</p>
          {orders.map((row) => (
            <div key={row.key} className="form-grid">
              <label>Medicine name<input name="backorderName" maxLength={120} value={row.name}
                onChange={(e) => updateOrder(row.key, { name: e.target.value })} /></label>
              <label>Quantity<input name="backorderQuantity" type="number" min="0" step="any" value={row.quantity}
                onChange={(e) => updateOrder(row.key, { quantity: e.target.value })} /></label>
              <div>
                <button type="button" className="secondary" onClick={() => setOrders((rows) => rows.filter((r) => r.key !== row.key))}>Remove</button>
              </div>
            </div>
          ))}
          <div>
            <button type="button" className="secondary" onClick={() => setOrders((rows) => [...rows, newOrder()])}>+ Add not-in-stock medicine</button>
          </div>

          <label>Note (optional)<input name="note" maxLength={120} placeholder="e.g. courier name or stall" /></label>

          {state?.error ? <p className="error">{state.error}</p> : null}

          <div className="filter-form">
            <Link href="/medicines"><button type="button" className="secondary">Back to medicines</button></Link>
            <SaveButton />
          </div>
        </form>
    </div>
  );
}
