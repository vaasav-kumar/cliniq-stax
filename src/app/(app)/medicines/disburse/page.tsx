import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getDb } from "@/lib/db";
import { listDisburseStock } from "@/lib/medicines";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";
import DisburseMedicinesForm from "@/components/DisburseMedicinesForm";
import { disburseMedicinesAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function DisburseMedicinesPage() {
  const user = await requireUser();
  if (!can(user.role, "inventory:write")) return <p className="muted">You do not have access to disburse medicines.</p>;
  const stock = await listDisburseStock(getDb(), user.clinicId);
  return (
    <>
      <Breadcrumbs items={[{ label: "Medicines", href: "/medicines" }, { label: "Disburse medicines" }]} />
      <h1>Disburse medicines</h1>
      <p className="muted">
        For stalls, couriers and sales with no patient record. Stock goes down and each sale is added to income.
      </p>
      <DisburseMedicinesForm stock={stock} action={disburseMedicinesAction} />
    </>
  );
}
