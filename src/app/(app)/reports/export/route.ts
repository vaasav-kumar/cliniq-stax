// Downloads a report as CSV. Same filters, sort and permission checks as the Reports page.
import { getDb } from "@/lib/db";
import { authorize } from "@/lib/session-server";
import {
  categoryCsv,
  expenseByCategory,
  expenseCategoryCsv,
  expenseTransactions,
  expensesCsv,
  parseReportParams,
  patientsCsv,
  patientsReport,
  permissionFor,
  profitByMonth,
  profitCsv,
  revenueByCategory,
  revenueCsv,
  revenueTransactions,
} from "@/lib/reports";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  // Apartment names can be picked more than once, so read every value.
  const params = parseReportParams({
    ...Object.fromEntries(url.searchParams.entries()),
    apartmentName: url.searchParams.getAll("apartmentName"),
  });
  const auth = await authorize(permissionFor(params.type));
  if (!auth.ok) return new Response(auth.error, { status: 403 });

  const db = getDb();
  const clinicId = auth.user.clinicId;
  let body: string;
  let name: string;
  switch (params.type) {
    case "patients":
      body = patientsCsv((await patientsReport(db, clinicId, params)).rows);
      name = "patients";
      break;
    case "revenue":
      body = params.view === "category"
        ? categoryCsv(await revenueByCategory(db, clinicId, params))
        : revenueCsv(await revenueTransactions(db, clinicId, params));
      name = `revenue-${params.view}`;
      break;
    case "expenses":
      body = params.view === "category"
        ? expenseCategoryCsv(await expenseByCategory(db, clinicId, params))
        : expensesCsv(await expenseTransactions(db, clinicId, params));
      name = `expenses-${params.view}`;
      break;
    case "profit": {
      const { rows, totals } = await profitByMonth(db, clinicId, params);
      body = profitCsv(rows, totals);
      name = "profit";
      break;
    }
  }
  const file = `${name}-${params.period.from}-to-${params.period.to}.csv`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
