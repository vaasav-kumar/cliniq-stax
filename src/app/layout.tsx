import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clinic CRM",
  description: "Patients, visits, follow-ups, income and expenses for Ayurveda clinics",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Design tokens (colours, spacing, depth, motion). Variables only, so existing pages look the same. */}
        <link rel="stylesheet" href="/design-system/tokens.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
