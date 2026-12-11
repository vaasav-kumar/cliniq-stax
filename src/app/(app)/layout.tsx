import Link from "next/link";
import { logout } from "@/app/auth-actions";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session-server";
import { can } from "@/lib/rbac";
import { ROLE_LABELS } from "@/lib/domain";
import SidebarShell from "@/components/SidebarShell";
import NavLink from "@/components/NavLink";

// Every page under (app) requires a signed-in user. Pages also check their own permission.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const logo = await getDb().one<{ has: boolean }>(
    "SELECT (logo_data IS NOT NULL) AS has FROM clinics WHERE id = @clinicId",
    { clinicId: user.clinicId },
  );
  const brand = (
    <>
      {logo?.has ? <img src="/logo" alt="" className="sidebar-logo" /> : null}
      <span>{user.clinicName}</span>
    </>
  );
  const nav = (
    <>
      {can(user.role, "dashboard:view") ? <NavLink href="/">Dashboard</NavLink> : null}
      {can(user.role, "patients:read") ? <NavLink href="/patients">Patients</NavLink> : null}
      {can(user.role, "followups:manage") ? <NavLink href="/followups">Follow-ups</NavLink> : null}
      {can(user.role, "finance:read") ? <NavLink href="/payments">Payments</NavLink> : null}
      {can(user.role, "finance:read") ? <NavLink href="/finance">Income &amp; expenses</NavLink> : null}
      {can(user.role, "finance:read") || can(user.role, "patients:read") ? <NavLink href="/reports">Reports</NavLink> : null}
      {can(user.role, "inventory:read") ? <NavLink href="/medicines">Medicines</NavLink> : null}
      {can(user.role, "staff:manage") ? <NavLink href="/staff">Staff</NavLink> : null}
      <NavLink href="/account">My account</NavLink>
    </>
  );
  const userBlock = (
    <>
      <div>{user.name}</div>
      <div className="muted-light">{ROLE_LABELS[user.role]}</div>
      <form action={logout}>
        <button type="submit" className="secondary on-dark">Sign out</button>
      </form>
    </>
  );
  return (
    <SidebarShell brand={brand} nav={nav} user={userBlock}>
      {children}
    </SidebarShell>
  );
}
