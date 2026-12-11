import { Breadcrumbs } from "@/components/Breadcrumbs";
import Link from "next/link";
import ImportForm from "@/components/ImportForm";
import CsvGuide from "@/components/CsvGuide";
import { importMedicinesCsv } from "../actions";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";

export default async function MedicineCsvPage() {
  const user = await requireUser();
  if (!can(user.role, "inventory:write")) return <p className="muted">You do not have access to import medicines.</p>;
  return (
    <>
      <Breadcrumbs items={[{ label: "Medicines", href: "/medicines" }, { label: "Import medicines", href: "/medicines/import" }, { label: "From CSV" }]} />
      <h1>Import medicines from CSV</h1>
      <CsvGuide
        sampleHref="/samples/medicines-sample.csv"
        sampleLabel="Download sample CSV"
        intro="Fill in one medicine per row, then upload the file."
        columns={[
          { name: "name", required: true, help: "Medicine name (existing names add to the stock)" },
          { name: "quantity", help: "Quantity bought. Leave empty or 0 to just add the medicine" },
          { name: "unit_cost", help: "Purchase price per unit in ₹ (what the clinic paid). Required when quantity is given. Also accepted: purchase_price" },
          { name: "mrp", help: "MRP per unit in ₹ (the printed price). Optional" },
          { name: "unit", help: "tablets, bottles, g, etc. Default: unit" },
          { name: "reorder_level", help: "Order again when stock falls below this" },
          { name: "supplier, purchase_date", help: "Optional. purchase_date as YYYY-MM-DD, default today" },
        ]}
        note="If any row has a problem, nothing is saved."
      >
        <ImportForm action={importMedicinesCsv} accept=".csv,text/csv" submitLabel="Check and import" />
      </CsvGuide>
      <p className="section"><Link href="/medicines/import">← Back</Link></p>
    </>
  );
}
