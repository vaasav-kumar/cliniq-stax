import Link from "next/link";
import { Children, type CSSProperties, type ReactNode } from "react";
import s from "./StatTile.module.css";

// Row of stat tiles. Columns are chosen from the tile count, so the tiles share the width evenly
// with no empty cells: up to 3 across on desktop, 2 on tablet, 1 on phones.
export function StatGrid({ children }: { children: ReactNode }) {
  const n = Children.count(children);
  const style = {
    ["--cols" as string]: Math.min(n, 3),
    ["--cols-tablet" as string]: Math.min(n, 2),
  } as CSSProperties;
  return <div className={s.grid} style={style}>{children}</div>;
}

export function StatTile({
  icon,
  tint,
  label,
  value,
  tone,
  href,
  linkText = "View →",
  note,
}: {
  icon?: string;
  tint: string;
  label: string;
  value: ReactNode;
  tone?: "pos" | "neg";
  href?: string;
  linkText?: string;
  note?: ReactNode;
}) {
  const body = (
    <>
      <span className={s.top}>
        {icon ? <span className={s.icon} aria-hidden="true">{icon}</span> : null}
        <span className={s.label}>{label}</span>
      </span>
      <span className={`${s.value} ${tone ? s[tone] : ""}`}>{value}</span>
      {note ? <span className={s.note}>{note}</span> : null}
      {href ? <span className={s.link}>{linkText}</span> : null}
    </>
  );
  const style = { ["--tint" as string]: tint } as CSSProperties;
  return href ? (
    <Link href={href} className={s.stat} style={style}>{body}</Link>
  ) : (
    <div className={s.stat} style={style}>{body}</div>
  );
}
