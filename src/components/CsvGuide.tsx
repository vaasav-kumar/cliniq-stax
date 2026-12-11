import type { ReactNode } from "react";
import s from "./CsvGuide.module.css";

export type CsvColumn = { name: string; required?: boolean; help: string };

// Guide for a CSV import page: sample download, the columns as tiles, a note, and the upload form.
export default function CsvGuide({
  sampleHref,
  sampleLabel,
  intro,
  columns,
  note,
  children,
}: {
  sampleHref: string;
  sampleLabel: string;
  intro: string;
  columns: CsvColumn[];
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className={s.card}>
      <div className={s.head}>
        <span className={s.icon} aria-hidden="true">📄</span>
        <p className={s.intro}>{intro}</p>
        <a className={s.sample} href={sampleHref} download>{sampleLabel}</a>
      </div>

      <div>
        <h2 className={s.title}>Columns</h2>
        <ul className={s.cols}>
          {columns.map((c) => (
            <li key={c.name} className={s.col}>
              <code className={s.name}>{c.name}</code>
              {c.required ? <span className={s.req}>Required</span> : null}
              <span className={s.help}>{c.help}</span>
            </li>
          ))}
        </ul>
      </div>

      {note ? <p className={s.note}>{note}</p> : null}

      <div className={s.drop}>{children}</div>
    </section>
  );
}
