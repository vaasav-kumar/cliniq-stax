// Reports: patients (new and returning), revenue (income), expenses and profit.
// Each has a date range, filters, sorting and CSV export. Sort keys and filter values are checked against
// fixed lists here, and values are passed as SQL parameters. User input is never put into SQL text.
import type { Database } from "./db";
import { EXPENSE_CATEGORIES, todayIso } from "./domain";
import { defaultPeriod, type Period } from "./repo";
import type { Permission } from "./rbac";

export const REPORT_TYPES = ["patients", "revenue", "expenses", "profit"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const APARTMENT_FILTERS = ["all", "apartment", "not_apartment"] as const;
export type ApartmentFilter = (typeof APARTMENT_FILTERS)[number];
export const PATIENT_TYPES = ["all", "new", "old"] as const;
export type PatientType = (typeof PATIENT_TYPES)[number];
export const REPORT_VIEWS = ["transactions", "category"] as const;
export type ReportView = (typeof REPORT_VIEWS)[number];
export type Dir = "asc" | "desc";

export const PATIENT_SORTS = [
  "registered", "name", "type", "phone", "area", "apartment", "reached", "visits", "income", "last_visit",
] as const;
export const REVENUE_SORTS = ["date", "amount", "category", "patient"] as const;
export const EXPENSE_SORTS = ["date", "amount", "category", "description"] as const;
export const CATEGORY_SORTS = ["amount", "category", "count"] as const;
export const PROFIT_SORTS = ["month", "income", "expense", "profit", "margin"] as const;

// Income filter groups. Values are the ledger categories in INCOME_CATEGORIES (medicine sales are saved as "Products").
export const INCOME_GROUPS = {
  all: null,
  consultation: ["Consultation"],
  treatments: ["Panchakarma", "Pain care", "Women's health"],
  medicines: ["Products"],
  other: ["Other"],
} as const;
export type IncomeGroup = keyof typeof INCOME_GROUPS;
export const INCOME_GROUP_LABELS: Record<IncomeGroup, string> = {
  all: "All income",
  consultation: "Consultations",
  treatments: "Treatments (Panchakarma, Pain care, Women's health)",
  medicines: "Medicines (Products)",
  other: "Other",
};

// Permission needed to see each report.
export function permissionFor(type: ReportType): Permission {
  return type === "patients" ? "patients:read" : "finance:read";
}

// Sort keys allowed for a report (and view), and the default key.
export function sortsFor(type: ReportType, view: ReportView): { keys: readonly string[]; fallback: string } {
  switch (type) {
    case "patients":
      return { keys: PATIENT_SORTS, fallback: "registered" };
    case "profit":
      return { keys: PROFIT_SORTS, fallback: "month" };
    case "revenue":
      return view === "category" ? { keys: CATEGORY_SORTS, fallback: "amount" } : { keys: REVENUE_SORTS, fallback: "date" };
    case "expenses":
      return view === "category" ? { keys: CATEGORY_SORTS, fallback: "amount" } : { keys: EXPENSE_SORTS, fallback: "date" };
  }
}

// Validated query parameters. Anything unknown falls back to a safe default.
export type ReportParams = {
  type: ReportType;
  period: Period;
  apartment: ApartmentFilter; // all / apartment / not apartment
  apartmentNames: string[]; // empty means any apartment name; matched case-insensitively
  patientType: PatientType; // patients report only
  group: IncomeGroup; // revenue only
  expenseCategory: string; // expenses only; "" means all
  view: ReportView; // revenue and expenses
  sort: string;
  dir: Dir;
};

type Raw = Record<string, string | string[] | undefined>;

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value ?? "") ? (value as T) : fallback;
}

function date(value: string | undefined, fallback: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}

export function parseReportParams(raw: Raw, asOf: string = todayIso()): ReportParams {
  // Repeated query keys arrive as arrays; single-value fields take the first value.
  const one = (key: string): string | undefined => {
    const v = raw[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const type = pick(one("type"), REPORT_TYPES, "patients");
  const base = defaultPeriod(asOf);
  let from = date(one("from"), base.from);
  let to = date(one("to"), base.to);
  if (from > to) [from, to] = [to, from];
  const view = pick(one("view"), REPORT_VIEWS, "transactions");
  const { keys, fallback } = sortsFor(type, view);
  const sortRaw = one("sort");
  const sort = (keys as readonly string[]).includes(sortRaw ?? "") ? (sortRaw as string) : fallback;
  const expenseRaw = one("expenseCategory");
  return {
    type,
    period: { from, to },
    apartment: pick(one("apartment"), APARTMENT_FILTERS, "all"),
    apartmentNames: apartmentNamesOf(raw.apartmentName),
    patientType: pick(one("patientType"), PATIENT_TYPES, "all"),
    group: pick(one("group"), Object.keys(INCOME_GROUPS) as IncomeGroup[], "all"),
    expenseCategory: (EXPENSE_CATEGORIES as readonly string[]).includes(expenseRaw ?? "") ? (expenseRaw as string) : "",
    view,
    sort,
    dir: one("dir") === "asc" ? "asc" : "desc",
  };
}

// Apartment names from the checkbox list: trimmed, de-duplicated (case-insensitive), at most 50.
function apartmentNamesOf(value: string | string[] | undefined): string[] {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const entry of list) {
    const name = entry.trim().slice(0, 120);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names.slice(0, 50);
}

const SQL_DIR = { asc: "ASC", desc: "DESC" } as const;

// Lower-cased apartment names, passed to SQL as one array parameter.
function apartmentNameParam(p: ReportParams): string[] {
  return p.apartmentNames.map((n) => n.toLowerCase());
}

// Apartment filter for patients (alias p).
function patientApartmentSql(p: ReportParams): string {
  if (p.apartmentNames.length) return " AND p.is_apartment = true AND lower(p.apartment_name) = ANY(@apartmentNames::text[])";
  if (p.apartment === "apartment") return " AND p.is_apartment = true";
  if (p.apartment === "not_apartment") return " AND p.is_apartment = false";
  return "";
}

// Apartment filter for income (alias t): keeps payments made by patients in those apartments.
// Expenses have no patient, so the apartment filter does not apply to them.
function incomeApartmentSql(p: ReportParams): string {
  if (p.apartmentNames.length) {
    return " AND t.patient_id IN (SELECT id FROM patients WHERE clinic_id = @clinicId AND is_apartment = true AND lower(apartment_name) = ANY(@apartmentNames::text[]))";
  }
  if (p.apartment === "apartment") return " AND t.patient_id IN (SELECT id FROM patients WHERE clinic_id = @clinicId AND is_apartment = true)";
  if (p.apartment === "not_apartment") return " AND t.patient_id IN (SELECT id FROM patients WHERE clinic_id = @clinicId AND is_apartment = false)";
  return "";
}

// ---------- Patients (new and returning) ----------
// New: registered inside the period. Old: registered before the period and had a completed visit inside it.

export type PatientRow = {
  id: number;
  name: string;
  phone: string;
  area: string | null;
  city: string;
  reached_via: string;
  is_apartment: boolean;
  apartment_name: string | null;
  door_number: string | null;
  registered_on: string;
  kind: "new" | "old";
  visits_in_period: number;
  income_in_period: number;
  last_visit: string | null;
};

export type PatientSummary = {
  newCount: number;
  oldCount: number;
  newVisits: number;
  oldVisits: number;
  newIncome: number;
  oldIncome: number;
};

export async function patientsReport(db: Database, clinicId: number, p: ReportParams): Promise<{ rows: PatientRow[]; summary: PatientSummary }> {
  const raw = await db.query<PatientRow>(
    `SELECT p.id, p.name, p.phone, p.area, p.city, p.reached_via, p.is_apartment, p.apartment_name, p.door_number,
       p.registered_on,
       CASE WHEN p.registered_on BETWEEN @from AND @to THEN 'new' ELSE 'old' END AS kind,
       (SELECT COUNT(*) FROM visits v
          WHERE v.patient_id = p.id AND v.status = 'completed' AND v.visit_date BETWEEN @from AND @to) AS visits_in_period,
       (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t
          WHERE t.patient_id = p.id AND t.kind = 'income' AND t.entry_date BETWEEN @from AND @to) AS income_in_period,
       (SELECT MAX(v.visit_date) FROM visits v WHERE v.patient_id = p.id AND v.status = 'completed') AS last_visit
     FROM patients p
     WHERE p.clinic_id = @clinicId
       AND (p.registered_on BETWEEN @from AND @to
            OR (p.registered_on < @from AND EXISTS (
                  SELECT 1 FROM visits v
                  WHERE v.patient_id = p.id AND v.status = 'completed' AND v.visit_date BETWEEN @from AND @to)))${patientApartmentSql(p)}`,
    { clinicId, from: p.period.from, to: p.period.to, apartmentNames: apartmentNameParam(p) },
  );

  const rows = raw.filter((r) => p.patientType === "all" || r.kind === p.patientType);
  const key = pick(p.sort, PATIENT_SORTS, "registered");
  const sign = p.dir === "asc" ? 1 : -1;
  const value = (r: PatientRow): string | number => {
    switch (key) {
      case "name": return r.name.toLowerCase();
      case "type": return r.kind;
      case "phone": return r.phone;
      case "area": return [r.area, r.city].filter(Boolean).join(", ").toLowerCase();
      case "apartment": return r.is_apartment ? (r.apartment_name ?? "yes").toLowerCase() : "";
      case "reached": return r.reached_via.toLowerCase();
      case "visits": return r.visits_in_period;
      case "income": return r.income_in_period;
      case "last_visit": return r.last_visit ?? "";
      default: return r.registered_on;
    }
  };
  rows.sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    if (av === bv) return a.id - b.id;
    return av < bv ? -sign : sign;
  });

  const sumOf = (kind: "new" | "old", pickValue: (r: PatientRow) => number) =>
    rows.filter((r) => r.kind === kind).reduce((s, r) => s + pickValue(r), 0);
  return {
    rows,
    summary: {
      newCount: rows.filter((r) => r.kind === "new").length,
      oldCount: rows.filter((r) => r.kind === "old").length,
      newVisits: sumOf("new", (r) => r.visits_in_period),
      oldVisits: sumOf("old", (r) => r.visits_in_period),
      newIncome: round2(sumOf("new", (r) => r.income_in_period)),
      oldIncome: round2(sumOf("old", (r) => r.income_in_period)),
    },
  };
}

// ---------- Revenue (income) ----------

export type RevenueRow = {
  id: number;
  entry_date: string;
  category: string;
  amount: number;
  description: string | null;
  patient_name: string | null;
};

export type CategoryRow = { category: string; total: number; count: number };

const REVENUE_ORDER: Record<(typeof REVENUE_SORTS)[number], string> = {
  date: "t.entry_date",
  amount: "t.amount",
  category: "t.category",
  patient: "p.name",
};

// Income transactions in the period, one row each.
export async function revenueTransactions(db: Database, clinicId: number, p: ReportParams): Promise<RevenueRow[]> {
  const categories = INCOME_GROUPS[p.group];
  const category = categories ? " AND t.category = ANY(@categories)" : "";
  const order = REVENUE_ORDER[pick(p.sort, REVENUE_SORTS, "date")];
  return db.query<RevenueRow>(
    `SELECT t.id, t.entry_date, t.category, t.amount, t.description, p.name AS patient_name
     FROM transactions t
     LEFT JOIN patients p ON p.id = t.patient_id AND p.clinic_id = t.clinic_id
     WHERE t.clinic_id = @clinicId AND t.kind = 'income' AND t.entry_date BETWEEN @from AND @to${category}${incomeApartmentSql(p)}
     ORDER BY ${order} ${SQL_DIR[p.dir]} NULLS LAST, t.id ${SQL_DIR[p.dir]}`,
    {
      clinicId,
      from: p.period.from,
      to: p.period.to,
      categories: categories ? [...categories] : null,
      apartmentNames: apartmentNameParam(p),
    },
  );
}

// Income grouped by category in the period.
export async function revenueByCategory(db: Database, clinicId: number, p: ReportParams): Promise<CategoryRow[]> {
  const categories = INCOME_GROUPS[p.group];
  const category = categories ? " AND t.category = ANY(@categories)" : "";
  const sortColumn = { amount: "total", category: "category", count: "count" }[pick(p.sort, CATEGORY_SORTS, "amount")];
  return db.query<CategoryRow>(
    `SELECT t.category, COALESCE(SUM(t.amount), 0) AS total, COUNT(*) AS count
     FROM transactions t
     WHERE t.clinic_id = @clinicId AND t.kind = 'income' AND t.entry_date BETWEEN @from AND @to${category}${incomeApartmentSql(p)}
     GROUP BY t.category
     ORDER BY ${sortColumn} ${SQL_DIR[p.dir]}, t.category ASC`,
    {
      clinicId,
      from: p.period.from,
      to: p.period.to,
      categories: categories ? [...categories] : null,
      apartmentNames: apartmentNameParam(p),
    },
  );
}

// ---------- Expenses ----------

export type ExpenseRow = {
  id: number;
  entry_date: string;
  category: string;
  amount: number;
  description: string | null;
};

export type ExpenseCategoryRow = { category: string; total: number; count: number };

const EXPENSE_ORDER: Record<(typeof EXPENSE_SORTS)[number], string> = {
  date: "t.entry_date",
  amount: "t.amount",
  category: "t.category",
  description: "t.description",
};

export async function expenseTransactions(db: Database, clinicId: number, p: ReportParams): Promise<ExpenseRow[]> {
  const category = p.expenseCategory ? " AND t.category = @expenseCategory" : "";
  const order = EXPENSE_ORDER[pick(p.sort, EXPENSE_SORTS, "date")];
  return db.query<ExpenseRow>(
    `SELECT t.id, t.entry_date, t.category, t.amount, t.description
     FROM transactions t
     WHERE t.clinic_id = @clinicId AND t.kind = 'expense' AND t.entry_date BETWEEN @from AND @to${category}
     ORDER BY ${order} ${SQL_DIR[p.dir]} NULLS LAST, t.id ${SQL_DIR[p.dir]}`,
    { clinicId, from: p.period.from, to: p.period.to, expenseCategory: p.expenseCategory },
  );
}

export async function expenseByCategory(db: Database, clinicId: number, p: ReportParams): Promise<ExpenseCategoryRow[]> {
  const category = p.expenseCategory ? " AND t.category = @expenseCategory" : "";
  const sortColumn = { amount: "total", category: "category", count: "count" }[pick(p.sort, CATEGORY_SORTS, "amount")];
  return db.query<ExpenseCategoryRow>(
    `SELECT t.category, COALESCE(SUM(t.amount), 0) AS total, COUNT(*) AS count
     FROM transactions t
     WHERE t.clinic_id = @clinicId AND t.kind = 'expense' AND t.entry_date BETWEEN @from AND @to${category}
     GROUP BY t.category
     ORDER BY ${sortColumn} ${SQL_DIR[p.dir]}, t.category ASC`,
    { clinicId, from: p.period.from, to: p.period.to, expenseCategory: p.expenseCategory },
  );
}

// ---------- Profit (income less expenses) ----------

export type ProfitRow = { month: string; income: number; expense: number; profit: number; margin: number | null };

export async function profitByMonth(db: Database, clinicId: number, p: ReportParams): Promise<{ rows: ProfitRow[]; totals: ProfitRow }> {
  const raw = await db.query<{ month: string; income: number; expense: number }>(
    `SELECT to_char(entry_date, 'YYYY-MM') AS month,
       COALESCE(SUM(CASE WHEN kind = 'income' THEN amount END), 0) AS income,
       COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount END), 0) AS expense
     FROM transactions
     WHERE clinic_id = @clinicId AND entry_date BETWEEN @from AND @to
     GROUP BY to_char(entry_date, 'YYYY-MM')`,
    { clinicId, from: p.period.from, to: p.period.to },
  );
  const rows: ProfitRow[] = raw.map((r) => {
    const profit = round2(r.income - r.expense);
    return { month: r.month, income: r.income, expense: r.expense, profit, margin: r.income > 0 ? round1((profit / r.income) * 100) : null };
  });
  const key = pick(p.sort, PROFIT_SORTS, "month");
  const sign = p.dir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (key === "margin") {
      // Months with no income have no margin; keep them last in either direction.
      if (a.margin === null || b.margin === null) return a.margin === null && b.margin === null ? 0 : a.margin === null ? 1 : -1;
      return (a.margin - b.margin) * sign;
    }
    const av = key === "month" ? a.month : a[key as "income" | "expense" | "profit"];
    const bv = key === "month" ? b.month : b[key as "income" | "expense" | "profit"];
    return av < bv ? -sign : av > bv ? sign : 0;
  });
  const income = round2(rows.reduce((s, r) => s + r.income, 0));
  const expense = round2(rows.reduce((s, r) => s + r.expense, 0));
  const profit = round2(income - expense);
  return {
    rows,
    totals: { month: "Total", income, expense, profit, margin: income > 0 ? round1((profit / income) * 100) : null },
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------- CSV ----------

// Quotes fields with commas, quotes or line breaks. Text starting with = + - @ gets a leading ' so spreadsheets do not run it as a formula.
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function patientsCsv(rows: PatientRow[]): string {
  return toCsv(
    [
      "Registered", "Name", "Type", "Phone", "Area", "City", "Reached via", "Apartment", "Apartment name", "Door number",
      "Visits in period", "Income in period", "Last visit",
    ],
    rows.map((r) => [
      r.registered_on, r.name, r.kind === "new" ? "New" : "Old", r.phone, r.area, r.city, r.reached_via,
      r.is_apartment ? "Yes" : "No", r.apartment_name, r.door_number, r.visits_in_period, r.income_in_period, r.last_visit,
    ]),
  );
}

export function revenueCsv(rows: RevenueRow[]): string {
  return toCsv(["Date", "Category", "Patient", "Description", "Amount"], rows.map((r) => [r.entry_date, r.category, r.patient_name, r.description, r.amount]));
}

export function categoryCsv(rows: CategoryRow[]): string {
  return toCsv(["Category", "Count", "Total"], rows.map((r) => [r.category, r.count, r.total]));
}

export function expensesCsv(rows: ExpenseRow[]): string {
  return toCsv(["Date", "Category", "Description", "Amount"], rows.map((r) => [r.entry_date, r.category, r.description, r.amount]));
}

export function expenseCategoryCsv(rows: ExpenseCategoryRow[]): string {
  return toCsv(["Category", "Count", "Total"], rows.map((r) => [r.category, r.count, r.total]));
}

export function profitCsv(rows: ProfitRow[], totals: ProfitRow): string {
  const line = (r: ProfitRow) => [r.month, r.income, r.expense, r.profit, r.margin === null ? "" : `${r.margin}%`];
  return toCsv(["Month", "Income", "Expenses", "Profit", "Margin"], [...rows.map(line), line(totals)]);
}

// Apartment names used by patients of this clinic, for the apartment filter dropdown.
export async function listApartmentNames(db: Database, clinicId: number): Promise<string[]> {
  const rows = await db.query<{ apartment_name: string }>(
    `SELECT DISTINCT apartment_name FROM patients
     WHERE clinic_id = @clinicId AND is_apartment = true AND apartment_name IS NOT NULL AND apartment_name <> ''
     ORDER BY apartment_name`,
    { clinicId },
  );
  return rows.map((r) => r.apartment_name);
}
