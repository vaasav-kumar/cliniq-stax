import { Breadcrumbs } from "@/components/Breadcrumbs";
import Link from "next/link";
import ImportForm from "@/components/ImportForm";
import CsvGuide from "@/components/CsvGuide";
import { importCsv } from "../actions";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";

export default async function CsvImportPage() {
  const user = await requireUser();
  if (!can(user.role, "patients:write")) return <p className="muted">You do not have access to add patients.</p>;
  return (
    <>
      <Breadcrumbs items={[{ label: "Patients", href: "/patients" }, { label: "Bulk import", href: "/patients/import" }, { label: "From CSV" }]} />
      <h1>Bulk import from CSV</h1>
      <CsvGuide
        sampleHref="/samples/patients-sample.csv"
        sampleLabel="Download sample CSV"
        intro="Fill in one patient per row, then upload the file."
        columns={[
          { name: "name", required: true, help: "Full name" },
          { name: "phone", required: true, help: "10-digit mobile number" },
          { name: "reached_via", required: true, help: "Google Search, Instagram, Facebook, Website, Walk-in, Phone call, Doctor referral, Patient referral, Other" },
          { name: "email, gender, address_line, area, city, pincode, referred_by, notes", help: "Optional" },
          { name: "apartment, apartment_name, door_number", help: "Optional. apartment is yes or no; apartment_name and door_number are required when apartment is yes" },
          { name: "date_of_birth", help: "Optional, YYYY-MM-DD" },
          { name: "registered_on", help: "Optional, YYYY-MM-DD. Leave empty for today" },
        ]}
        note="Phone numbers must be unique in the file and must not already belong to a patient. If any row has a problem, nothing is saved."
      >
        <ImportForm action={importCsv} accept=".csv,text/csv" submitLabel="Check and import" />
      </CsvGuide>
      <p className="section"><Link href="/patients/import">← Back</Link></p>
    </>
  );
}
