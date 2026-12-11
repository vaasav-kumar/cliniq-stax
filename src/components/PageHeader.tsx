import type { ReactNode } from "react";
import s from "./PageHeader.module.css";

// Title on the left, date range (or other controls) on the right.
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={s.header}>
      <h1 className={s.title}>{title}</h1>
      {children}
    </div>
  );
}

// From/To date range with an Apply button, styled like the dashboard.
export function DateRangeFilter({ from, to }: { from: string; to: string }) {
  return (
    <form className={s.range} method="get">
      <input className={s.rangeInput} type="date" name="from" defaultValue={from} aria-label="From" />
      <input className={s.rangeInput} type="date" name="to" defaultValue={to} aria-label="To" />
      <button type="submit" className={s.apply}>Apply</button>
    </form>
  );
}
