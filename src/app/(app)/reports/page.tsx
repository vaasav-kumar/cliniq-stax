import Link from "next/link";
import { getDb } from "@/lib/db";
import { EXPENSE_CATEGORIES, formatINR } from "@/lib/domain";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";
import {
  APARTMENT_FILTERS,
  INCOME_GROUP_LABELS,
  INCOME_GROUPS,
  PATIENT_TYPES,
  REPORT_TYPES,
  REPORT_VIEWS,
  expenseByCategory,
  expenseTransactions,
  listApartmentNames,
  parseReportParams,
  permissionFor,
  patientsReport,
  profitByMonth,
  revenueByCategory,
  revenueTransactions,
  type ReportParams,
  type ReportType,
} from "@/lib/reports";

export const dynamic = "force-dynamic";

const TAB_LABELS: Record<ReportType, string> = {
  patients: "Patients",
  revenue: "Revenue",
  expenses: "Expenses",
  profit: "Profit",
};

const APARTMENT_LABELS: Record<(typeof APARTMENT_FILTERS)[number], string> = {
  all: "All patients",
  apartment: "Apartment only",
  not_apartment: "Not in an apartment",
};

function queryOf(p: ReportParams, overrides: Record<string, string> = {}): string {
  const q = new URLSearchParams({
    type: p.type,
    from: p.period.from,
    to: p.period.to,
    apartment: p.apartment,
    patientType: p.patientType,
    group: p.group,
    expenseCategory: p.expenseCategory,
    view: p.view,
    sort: p.sort,
    dir: p.dir,
    ...overrides,
  });
  for (const name of p.apartmentNames) q.append("apartmentName", name);
  return q.toString();
}

// Column header that sorts the report. Clicking the active column flips the direction.
function SortTh({ label, sortKey, p, num }: { label: string; sortKey: string; p: ReportParams; num?: boolean }) {
  const active = p.sort === sortKey;
  const nextDir = active && p.dir === "desc" ? "asc" : "desc";
  const arrow = active ? (p.dir === "desc" ? " ↓" : " ↑") : "";
  return (
    <th className={num ? "num" : undefined}>
      <Link href={`/reports?${queryOf(p, { sort: sortKey, dir: nextDir })}`}>{label}{arrow}</Link>
    </th>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const user = await requireUser();
  const available = REPORT_TYPES.filter((t) => can(user.role, permissionFor(t)));
  if (available.length === 0) return <p className="muted">You do not have access to reports.</p>;
  let p = parseReportParams(searchParams);
  if (!available.includes(p.type)) p = parseReportParams({ ...searchParams, type: available[0], sort: undefined, dir: undefined });

  const db = getDb();
  const clinicId = user.clinicId;
  const apartmentNames = p.type === "expenses" || p.type === "profit" ? [] : await listApartmentNames(db, clinicId);
  const download = `/reports/export?${queryOf(p)}`;
  const usesApartment = p.type === "patients" || p.type === "revenue";

  return (
    <>
      <div className="toolbar">
        <h1>Reports</h1>
        <a href={download} download><button type="button" className="secondary">Download CSV</button></a>
      </div>

      <nav style={{ display: "flex", gap: 20, marginBottom: 16, flexWrap: "wrap" }}>
        {available.map((t) => (
          <Link key={t} href={`/reports?type=${t}`} style={{ fontWeight: t === p.type ? 700 : 400 }}>
            {TAB_LABELS[t]}
          </Link>
        ))}
      </nav>

      <form className="filter-form card" method="get" style={{ marginBottom: 16 }}>
        <input type="hidden" name="type" value={p.type} />
        <input type="hidden" name="sort" value={p.sort} />
        <input type="hidden" name="dir" value={p.dir} />
        <label>From<input type="date" name="from" defaultValue={p.period.from} /></label>
        <label>To<input type="date" name="to" defaultValue={p.period.to} /></label>
        {usesApartment ? (
          <>
            <select name="apartment" defaultValue={p.apartment} aria-label="Apartment">
              {APARTMENT_FILTERS.map((a) => (
                <option key={a} value={a}>{APARTMENT_LABELS[a]}</option>
              ))}
            </select>
            <details className="combo">
              <summary className="combo-trigger">
                {p.apartmentNames.length === 0
                  ? "Any apartment name"
                  : p.apartmentNames.length === 1
                    ? p.apartmentNames[0]
                    : `${p.apartmentNames.length} apartment names`}
              </summary>
              <div className="combo-panel">
                {apartmentNames.length === 0 ? <div className="muted">No apartment names yet</div> : null}
                {apartmentNames.map((n) => (
                  <label key={n} className="combo-option">
                    <input
                      type="checkbox"
                      name="apartmentName"
                      value={n}
                      defaultChecked={p.apartmentNames.some((s) => s.toLowerCase() === n.toLowerCase())}
                    />
                    {n}
                  </label>
                ))}
              </div>
            </details>
          </>
        ) : null}
        {p.type === "patients" ? (
          <select name="patientType" defaultValue={p.patientType} aria-label="Patient type">
            {PATIENT_TYPES.map((t) => (
              <option key={t} value={t}>{t === "all" ? "New and old" : t === "new" ? "New only" : "Old only"}</option>
            ))}
          </select>
        ) : null}
        {p.type === "revenue" ? (
          <select name="group" defaultValue={p.group} aria-label="Income type">
            {(Object.keys(INCOME_GROUPS) as (keyof typeof INCOME_GROUPS)[]).map((g) => (
              <option key={g} value={g}>{INCOME_GROUP_LABELS[g]}</option>
            ))}
          </select>
        ) : null}
        {p.type === "expenses" ? (
          <select name="expenseCategory" defaultValue={p.expenseCategory} aria-label="Expense category">
            <option value="">All expense categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        ) : null}
        {p.type === "revenue" || p.type === "expenses" ? (
          <select name="view" defaultValue={p.view} aria-label="View">
            {REPORT_VIEWS.map((v) => (
              <option key={v} value={v}>{v === "transactions" ? "Each entry" : "Totals by category"}</option>
            ))}
          </select>
        ) : null}
        <button type="submit" className="secondary">Apply</button>
      </form>
      {p.type === "expenses" || p.type === "profit" ? (
        <p className="muted">Expenses are not linked to a patient or apartment, so the apartment filters do not apply to them.</p>
      ) : null}

      {p.type === "patients" ? <PatientsSection db={db} clinicId={clinicId} p={p} /> : null}
      {p.type === "revenue" ? <RevenueSection db={db} clinicId={clinicId} p={p} /> : null}
      {p.type === "expenses" ? <ExpensesSection db={db} clinicId={clinicId} p={p} /> : null}
      {p.type === "profit" ? <ProfitSection db={db} clinicId={clinicId} p={p} /> : null}
    </>
  );
}

type Db = ReturnType<typeof getDb>;

async function PatientsSection({ db, clinicId, p }: { db: Db; clinicId: number; p: ReportParams }) {
  const { rows, summary } = await patientsReport(db, clinicId, p);
  return (
    <>
      <div className="grid grid-3">
        <div className="card">
          <div className="stat-label">New patients</div>
          <div className="stat-value">{summary.newCount}</div>
          <div className="muted">{summary.newVisits} visits · {formatINR(summary.newIncome)} income</div>
        </div>
        <div className="card">
          <div className="stat-label">Old patients (came back)</div>
          <div className="stat-value">{summary.oldCount}</div>
          <div className="muted">{summary.oldVisits} visits · {formatINR(summary.oldIncome)} income</div>
        </div>
        <div className="card">
          <div className="stat-label">Total in period</div>
          <div className="stat-value">{summary.newCount + summary.oldCount}</div>
        </div>
      </div>
      <div className="card section">
        <table>
          <thead>
            <tr>
              <SortTh label="Name" sortKey="name" p={p} />
              <SortTh label="Type" sortKey="type" p={p} />
              <SortTh label="Registered" sortKey="registered" p={p} />
              <SortTh label="Phone" sortKey="phone" p={p} />
              <SortTh label="Area" sortKey="area" p={p} />
              <SortTh label="Apartment" sortKey="apartment" p={p} />
              <SortTh label="Reached via" sortKey="reached" p={p} />
              <SortTh label="Visits in period" sortKey="visits" p={p} num />
              <SortTh label="Income in period" sortKey="income" p={p} num />
              <SortTh label="Last visit" sortKey="last_visit" p={p} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={10} className="muted">No patients in this period.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/patients/${r.id}`}>{r.name}</Link></td>
                  <td><span className="badge">{r.kind === "new" ? "New" : "Old"}</span></td>
                  <td>{r.registered_on}</td>
                  <td>{r.phone}</td>
                  <td>{[r.area, r.city].filter(Boolean).join(", ")}</td>
                  <td>{r.is_apartment ? [r.apartment_name, r.door_number].filter(Boolean).join(", ") || "Yes" : "No"}</td>
                  <td>{r.reached_via}</td>
                  <td className="num">{r.visits_in_period}</td>
                  <td className="num">{formatINR(r.income_in_period)}</td>
                  <td>{r.last_visit ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function RevenueSection({ db, clinicId, p }: { db: Db; clinicId: number; p: ReportParams }) {
  if (p.view === "category") {
    const rows = await revenueByCategory(db, clinicId, p);
    const total = rows.reduce((s, r) => s + r.total, 0);
    return (
      <>
        <div className="card"><div className="stat-label">Income ({INCOME_GROUP_LABELS[p.group]})</div><div className="stat-value pos">{formatINR(total)}</div></div>
        <div className="card section">
          <table>
            <thead>
              <tr>
                <SortTh label="Category" sortKey="category" p={p} />
                <SortTh label="Payments" sortKey="count" p={p} num />
                <SortTh label="Total" sortKey="amount" p={p} num />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={3} className="muted">No income in this period.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.category}>
                    <td>{r.category}</td>
                    <td className="num">{r.count}</td>
                    <td className="num">{formatINR(r.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </>
    );
  }
  const rows = await revenueTransactions(db, clinicId, p);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <div className="card"><div className="stat-label">Income ({INCOME_GROUP_LABELS[p.group]})</div><div className="stat-value pos">{formatINR(total)}</div></div>
      <div className="card section">
        <table>
          <thead>
            <tr>
              <SortTh label="Date" sortKey="date" p={p} />
              <SortTh label="Category" sortKey="category" p={p} />
              <SortTh label="Patient" sortKey="patient" p={p} />
              <th>Description</th>
              <SortTh label="Amount" sortKey="amount" p={p} num />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="muted">No income in this period.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.entry_date}</td>
                  <td>{r.category}</td>
                  <td>{r.patient_name ?? "—"}</td>
                  <td>{r.description ?? ""}</td>
                  <td className="num">{formatINR(r.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function ExpensesSection({ db, clinicId, p }: { db: Db; clinicId: number; p: ReportParams }) {
  if (p.view === "category") {
    const rows = await expenseByCategory(db, clinicId, p);
    const total = rows.reduce((s, r) => s + r.total, 0);
    return (
      <>
        <div className="card"><div className="stat-label">Expenses</div><div className="stat-value neg">{formatINR(total)}</div></div>
        <div className="card section">
          <table>
            <thead>
              <tr>
                <SortTh label="Category" sortKey="category" p={p} />
                <SortTh label="Entries" sortKey="count" p={p} num />
                <SortTh label="Total" sortKey="amount" p={p} num />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={3} className="muted">No expenses in this period.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.category}>
                    <td>{r.category}</td>
                    <td className="num">{r.count}</td>
                    <td className="num">{formatINR(r.total)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </>
    );
  }
  const rows = await expenseTransactions(db, clinicId, p);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <div className="card"><div className="stat-label">Expenses</div><div className="stat-value neg">{formatINR(total)}</div></div>
      <div className="card section">
        <table>
          <thead>
            <tr>
              <SortTh label="Date" sortKey="date" p={p} />
              <SortTh label="Category" sortKey="category" p={p} />
              <SortTh label="Description" sortKey="description" p={p} />
              <SortTh label="Amount" sortKey="amount" p={p} num />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="muted">No expenses in this period.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.entry_date}</td>
                  <td>{r.category}</td>
                  <td>{r.description ?? ""}</td>
                  <td className="num">{formatINR(r.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function ProfitSection({ db, clinicId, p }: { db: Db; clinicId: number; p: ReportParams }) {
  const { rows, totals } = await profitByMonth(db, clinicId, p);
  return (
    <>
      <div className="grid grid-3">
        <div className="card"><div className="stat-label">Income</div><div className="stat-value pos">{formatINR(totals.income)}</div></div>
        <div className="card"><div className="stat-label">Expenses</div><div className="stat-value neg">{formatINR(totals.expense)}</div></div>
        <div className="card">
          <div className="stat-label">Profit{totals.margin !== null ? ` (${totals.margin}% margin)` : ""}</div>
          <div className={`stat-value ${totals.profit >= 0 ? "pos" : "neg"}`}>{formatINR(totals.profit)}</div>
        </div>
      </div>
      <div className="card section">
        <table>
          <thead>
            <tr>
              <SortTh label="Month" sortKey="month" p={p} />
              <SortTh label="Income" sortKey="income" p={p} num />
              <SortTh label="Expenses" sortKey="expense" p={p} num />
              <SortTh label="Profit" sortKey="profit" p={p} num />
              <SortTh label="Margin" sortKey="margin" p={p} num />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={5} className="muted">No income or expenses in this period.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.month}>
                  <td>{r.month}</td>
                  <td className="num">{formatINR(r.income)}</td>
                  <td className="num">{formatINR(r.expense)}</td>
                  <td className={`num ${r.profit >= 0 ? "pos" : "neg"}`}>{formatINR(r.profit)}</td>
                  <td className="num">{r.margin === null ? "—" : `${r.margin}%`}</td>
                </tr>
              ))
            )}
            {rows.length > 0 ? (
              <tr>
                <td><strong>Total</strong></td>
                <td className="num"><strong>{formatINR(totals.income)}</strong></td>
                <td className="num"><strong>{formatINR(totals.expense)}</strong></td>
                <td className="num"><strong>{formatINR(totals.profit)}</strong></td>
                <td className="num"><strong>{totals.margin === null ? "—" : `${totals.margin}%`}</strong></td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
