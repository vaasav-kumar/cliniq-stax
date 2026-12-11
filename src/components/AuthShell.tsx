import type { ReactNode } from "react";
import s from "./AuthShell.module.css";

// Layout for public pages (sign in, register, password reset). The card goes in as children.
// Decoration is clinic-themed: herbs, a heart, a pill, a check and a calendar as floating tiles.
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className={s.page}>
      <div className={s.brand}>
        <span className={s.brandIcon} aria-hidden="true">🌿</span>
        Clinic CRM
      </div>

      <span className={`${s.tile} ${s.tileLeaf}`} aria-hidden="true">🌿</span>
      <span className={`${s.tile} ${s.tileHeart}`} aria-hidden="true">💗</span>
      <span className={`${s.tile} ${s.tilePill}`} aria-hidden="true">💊</span>
      <span className={`${s.tile} ${s.tileCheck}`} aria-hidden="true">✅</span>
      <span className={`${s.tile} ${s.tileCalendar}`} aria-hidden="true">📅</span>
      <span className={`${s.sparkle}`} style={{ top: "30%", left: "22%" }} aria-hidden="true">✨</span>
      <span className={`${s.sparkle}`} style={{ top: "6%", right: "30%", animationDelay: "1.2s" }} aria-hidden="true">✨</span>
      <span className={`${s.sparkle}`} style={{ bottom: "34%", right: "24%", animationDelay: "2.2s" }} aria-hidden="true">✨</span>
      <span className={`${s.plant} ${s.plantLeft}`} aria-hidden="true">🪴</span>
      <span className={`${s.plant} ${s.plantRight}`} aria-hidden="true">🌿</span>

      {children}
    </main>
  );
}
