import { getDb } from "@/lib/db";
import { buildDashboard, defaultPeriod } from "@/lib/repo";
import { formatINR, todayIso } from "@/lib/domain";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";
import { ExpenseCategoryChart, InventoryChart, PatientsChart, RevenueChart, ServiceChart, SourceChart } from "@/components/Charts";
import { DateRangeFilter, PageHeader } from "@/components/PageHeader";
import { StatGrid, StatTile } from "@/components/StatTile";
import { listMedicines, nextBatch } from "@/lib/medicines";
import s from "./dashboard.module.css";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const user = await requireUser();
  if (!can(user.role, "dashboard:view")) {
    return (
      <>
        <h1>Dashboard</h1>
        <p className="muted">The dashboard is available to clinic admins. Use Patients or Follow-ups from the menu.</p>
      </>
    );
  }

  const base = defaultPeriod(todayIso());
  const period = {
    from: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.from ?? "") ? searchParams.from! : base.from,
    to: /^\d{4}-\d{2}-\d{2}$/.test(searchParams.to ?? "") ? searchParams.to! : base.to,
  };
  const db = getDb();
  const d = await buildDashboard(db, user.clinicId, period);
  const medicines = await listMedicines(db, user.clinicId);
  const batch = await nextBatch(db, user.clinicId);
  const inventoryData = medicines.slice(0, 15).map((m) => ({ name: m.name, stock: m.stock_qty, reorder: m.reorder_level }));

  return (
    <div className={s.dash}>
      <PageHeader title="Dashboard">
        <DateRangeFilter from={period.from} to={period.to} />
      </PageHeader>

      <section className={s.hero} aria-label="Welcome">
        <p className={s.heroTitle}>Welcome back, {user.name}</p>
        <p className={s.heroText}>Here is how {user.clinicName} is doing for the selected period.</p>
      </section>

      <StatGrid>
        <StatTile icon="💰" tint="var(--lt-mint)" label="Income (PAID)" value={formatINR(d.totals.income)} tone="pos" />
        <StatTile icon="🧾" tint="var(--lt-peach)" label="Expenses" value={formatINR(d.totals.expense)} tone="neg" />
        <StatTile icon="📊" tint="var(--lt-lilac)" label="Net" value={formatINR(d.totals.net)} tone={d.totals.net >= 0 ? "pos" : "neg"} />
        <StatTile icon="⏳" tint="var(--lt-butter)" label="Unpaid (NOT_PAID)" value={formatINR(d.totals.unpaid)} tone="neg" href="/payments" />
        <StatTile icon="🔔" tint="var(--lt-pink)" label="Follow-ups due" value={String(d.followUpsDue)} href="/followups" />
        <StatTile icon="💊" tint="var(--lt-sky)" label="Medicines to order" value={String(batch.length)} href="/medicines/next-batch" />
        <StatTile icon="🧑‍⚕️" tint="var(--lt-lilac)" label="New patients" value={String(d.totals.patients)} href="/patients" />
        <StatTile icon="🩺" tint="var(--lt-mint)" label="Completed visits" value={String(d.totals.visits)} />
        <StatTile icon="💗" tint="var(--lt-pink)" label="Repeat patients (2+ visits)" value={String(d.totals.repeatPatients)} />
      </StatGrid>

      <section className={s.panels}>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>Revenue vs expenses (by month)</h2>
          <RevenueChart data={d.monthly} />
        </div>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>New patients and visits (by month)</h2>
          <PatientsChart data={d.monthly} />
        </div>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>Where patients reached out from</h2>
          <SourceChart data={d.bySource} />
        </div>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>Income by service</h2>
          <ServiceChart data={d.byService} />
        </div>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>Expenses by category (includes medicine purchases)</h2>
          <ExpenseCategoryChart data={d.expenseByCategory} />
        </div>
        <div className={s.panel}>
          <h2 className={s.panelTitle}>Medicine inventory (stock vs reorder level)</h2>
          <InventoryChart data={inventoryData} />
        </div>
      </section>
    </div>
  );
}
