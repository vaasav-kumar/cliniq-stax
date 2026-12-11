"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Colours come from the design system (public/design-system/tokens.css).
const INCOME = "#2E9E68";  // green: money in
const EXPENSE = "#E8607F"; // coral: money out
const VIOLET = "#5B3BE0";  // primary
const GOLD = "#F5B642";
const GRID = "#E9E2FB";
const AXIS = "#6B5E7E";
const PALETTE = ["#5B3BE0", "#F28DB2", "#F5B642", "#2E9E68", "#4D8FD9", "#B07AE8", "#E8607F", "#7C6F91", "#3FB8AF"];

export type MonthlyPoint = { month: string; income: number; expense: number; newPatients: number; visits: number };

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

const short = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));

// Shared look: soft grid, muted axis labels, rounded tooltip card.
const axis = { fontSize: 12, fill: AXIS, tickLine: false, axisLine: false } as const;
const tooltipStyle = {
  borderRadius: 14,
  border: "none",
  background: "#FFFFFF",
  boxShadow: "0 10px 24px rgba(69, 39, 184, 0.18)",
  padding: "10px 14px",
  color: "#2E1A47",
  fontSize: 13,
} as const;
const legendStyle = { fontSize: 13, color: AXIS, paddingTop: 8 } as const;
const barRadius: [number, number, number, number] = [8, 8, 0, 0];
const barRadiusH: [number, number, number, number] = [0, 8, 8, 0];

export function RevenueChart({ data }: { data: MonthlyPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} barGap={4}>
        <CartesianGrid strokeDasharray="4 4" stroke={GRID} vertical={false} />
        <XAxis dataKey="month" {...axis} />
        <YAxis {...axis} tickFormatter={short} />
        <Tooltip formatter={(v) => inr(Number(v))} contentStyle={tooltipStyle} cursor={{ fill: "rgba(91,59,224,0.06)" }} />
        <Legend wrapperStyle={legendStyle} iconType="circle" />
        <Bar dataKey="income" name="Income" fill={INCOME} radius={barRadius} />
        <Bar dataKey="expense" name="Expenses" fill={EXPENSE} radius={barRadius} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PatientsChart({ data }: { data: MonthlyPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="4 4" stroke={GRID} vertical={false} />
        <XAxis dataKey="month" {...axis} />
        <YAxis {...axis} allowDecimals={false} />
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={legendStyle} iconType="circle" />
        <Line type="monotone" dataKey="newPatients" name="New patients" stroke={GOLD} strokeWidth={3} dot={{ r: 4, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 6 }} />
        <Line type="monotone" dataKey="visits" name="Completed visits" stroke={VIOLET} strokeWidth={3} dot={{ r: 4, strokeWidth: 2, fill: "#fff" }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SourceChart({ data }: { data: { source: string; patients: number }[] }) {
  if (data.length === 0) return <p className="muted">No patients in this period.</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Tooltip contentStyle={tooltipStyle} />
        <Legend wrapperStyle={legendStyle} iconType="circle" />
        <Pie data={data} dataKey="patients" nameKey="source" innerRadius={55} outerRadius={95} paddingAngle={3} stroke="#fff" strokeWidth={3}>
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

export function ServiceChart({ data }: { data: { service: string; income: number }[] }) {
  if (data.length === 0) return <p className="muted">No income in this period.</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
        <CartesianGrid strokeDasharray="4 4" stroke={GRID} horizontal={false} />
        <XAxis type="number" {...axis} tickFormatter={short} />
        <YAxis type="category" dataKey="service" {...axis} width={120} />
        <Tooltip formatter={(v) => inr(Number(v))} contentStyle={tooltipStyle} cursor={{ fill: "rgba(91,59,224,0.06)" }} />
        <Bar dataKey="income" name="Income" fill={INCOME} radius={barRadiusH} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function InventoryChart({ data }: { data: { name: string; stock: number; reorder: number }[] }) {
  if (data.length === 0) return <p className="muted">No medicines yet.</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
        <CartesianGrid strokeDasharray="4 4" stroke={GRID} horizontal={false} />
        <XAxis type="number" {...axis} />
        <YAxis type="category" dataKey="name" {...axis} width={130} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "rgba(91,59,224,0.06)" }} />
        <Legend wrapperStyle={legendStyle} iconType="circle" />
        <Bar dataKey="stock" name="In stock" fill={VIOLET} radius={barRadiusH} />
        <Bar dataKey="reorder" name="Reorder at" fill={GOLD} radius={barRadiusH} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ExpenseCategoryChart({ data }: { data: { category: string; amount: number }[] }) {
  if (data.length === 0) return <p className="muted">No expenses in this period.</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Tooltip formatter={(v) => inr(Number(v))} contentStyle={tooltipStyle} />
        <Legend wrapperStyle={legendStyle} iconType="circle" />
        <Pie data={data} dataKey="amount" nameKey="category" innerRadius={55} outerRadius={95} paddingAngle={3} stroke="#fff" strokeWidth={3}>
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}
