import { Breadcrumbs } from "@/components/Breadcrumbs";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { listNextBatchItems, nextBatch } from "@/lib/medicines";
import { removeNextBatchItemAction } from "../actions";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";

export const dynamic = "force-dynamic";

// Reminder list: what to buy in the next batch, from open patient requests and low stock.
export default async function NextBatchPage() {
  const user = await requireUser();
  if (!can(user.role, "inventory:read")) return <p className="muted">You do not have access to the medicine inventory.</p>;
  const items = await nextBatch(getDb(), user.clinicId);
  const extra = await listNextBatchItems(getDb(), user.clinicId);
  const canWrite = can(user.role, "inventory:write");
  return (
    <>
      <Breadcrumbs items={[{ label: "Medicines", href: "/medicines" }, { label: "Next batch" }]} />
      <h1>Next batch: medicines to order</h1>
      <p className="muted">
        Shows what patients have asked for that the shelf cannot cover, plus anything below its reorder level.
        Record the purchase on <Link href="/medicines/add">Add medicines</Link> when it arrives.
      </p>
      {extra.length > 0 ? (
        <div className="card section">
          <h2>Not in stock (added by staff)</h2>
          <table>
            <thead><tr><th>Medicine</th><th className="num">Quantity</th><th /></tr></thead>
            <tbody>
              {extra.map((e) => (
                <tr key={e.id}>
                  <td>{e.name}</td>
                  <td className="num">{e.quantity}</td>
                  <td>
                    {canWrite ? (
                      <form action={removeNextBatchItemAction}>
                        <input type="hidden" name="id" value={e.id} />
                        <button type="submit" className="secondary">Remove</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="card">
        <table>
          <thead>
            <tr><th>Medicine</th><th className="num">To order</th><th className="num">In stock</th><th className="num">Asked by patients</th><th>For patients</th></tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={5} className="muted">Nothing to order. ✓</td></tr>
            ) : (
              items.map((i) => (
                <tr key={i.medicine_id}>
                  <td>{i.name} <span className="muted">({i.unit})</span></td>
                  <td className="num"><span className="badge bad">{i.to_order}</span></td>
                  <td className="num">{i.stock_qty}</td>
                  <td className="num">{i.requested_qty || "—"}</td>
                  <td>{i.patients.length ? i.patients.join(", ") : "Low stock"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
