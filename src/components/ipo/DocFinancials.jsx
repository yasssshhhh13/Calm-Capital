import React from "react";
import { ExternalLink, FileText } from "lucide-react";

/**
 * Financials exactly as stated in the IPO's offer document (RHP / DRHP /
 * Prospectus) "Summary of Restated Financial Information" table.
 * `ipo.finDoc` comes from public/financials.json; all money values are ₹ Cr.
 */

const ROWS = [
  { key: "revenueOps", label: "Revenue from operations", money: true },
  { key: "totalIncome", label: "Total income", money: true },
  { key: "ebitda", label: "EBITDA", money: true },
  { key: "pat", label: "Profit after tax (PAT)", money: true },
  { key: "netWorth", label: "Net worth", money: true },
  { key: "borrowings", label: "Total borrowings", money: true },
  { key: "epsBasic", label: "EPS – basic (₹)", money: false },
  { key: "eps", label: "EPS (₹)", money: false },
  { key: "epsDiluted", label: "EPS – diluted (₹)", money: false },
  { key: "ronw", label: "Return on net worth (%)", money: false, pct: true },
  { key: "nav", label: "NAV per share (₹)", money: false },
];

const fmtCr = (n) =>
  n == null ? "—" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
const fmtNum = (n, pct) =>
  n == null ? "—" : `${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}${pct ? "%" : ""}`;

function formatDate(ymd) {
  if (!ymd) return null;
  const d = new Date(`${ymd}T00:00:00Z`);
  if (isNaN(d)) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function periodHeading(p) {
  if (!p) return "";
  if (p.stub) return p.label.replace(/\s*\d{1,2},\s*/, " ");
  return p.fy || p.label;
}

export default function DocFinancials({ ipo }) {
  const rec = ipo.finDoc;
  if (!rec || !rec.periods) return null;
  const { periods, values } = rec;
  const latest = rec.latestFullYear ?? 0;
  const fin = ipo.fin || {};
  const rows = ROWS.filter(
    (r) =>
      Array.isArray(values?.[r.key]) &&
      values[r.key].some((x) => x != null) &&
      !(r.key === "eps" && values.epsBasic) // avoid duplicate EPS rows
  );
  const source = rec.source || {};
  const filed = formatDate(source.filedDate);
  const latestLabel = periodHeading(periods[latest]);
  const revenueLabel = values?.revenueOps ? "Revenue" : "Total income";

  const cards = [
    { label: `${revenueLabel}`, value: fmtCr(fin.revenue) },
    { label: "Profit (PAT)", value: fmtCr(fin.pat), negative: fin.pat < 0 },
    { label: "EBITDA", value: fmtCr(fin.ebitda), negative: fin.ebitda < 0 },
    { label: "Net worth", value: fmtCr(fin.netWorth), negative: fin.netWorth < 0 },
    { label: "Borrowings", value: fmtCr(fin.debt) },
  ];
  const ratios = [
    { label: "Return on net worth", value: fin.roe != null ? `${fin.roe}%` : "—" },
    { label: "PAT margin", value: fin.patMargin != null ? `${fin.patMargin}%` : "—" },
    { label: "Debt / equity", value: fin.de != null ? fin.de : "—" },
    { label: "EPS", value: fin.eps != null ? `₹${fin.eps}` : "—" },
    {
      label: "P/E (upper band)",
      value: fin.pe != null ? `${fin.pe}x` : fin.eps != null && fin.eps <= 0 ? "n/a (loss)" : "—",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Source line */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold">
          <FileText size={12} /> From {source.docType || "offer document"}
          {filed ? ` · filed ${filed}` : ""}
        </span>
        <span>Restated figures · ₹ crore · converted from ₹ {rec.unitRaw || "—"}</span>
        {source.pdfUrl && (
          <a
            href={source.pdfUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 font-bold text-[#1c9bda] hover:underline"
          >
            View document <ExternalLink size={11} />
          </a>
        )}
      </div>

      {/* Latest full financial year */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
          Latest full year · {latestLabel}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {cards.map((c) => (
            <div
              key={c.label}
              className="bg-slate-50/50 dark:bg-white/[0.01] rounded-2xl p-3 border border-slate-150 dark:border-white/5"
            >
              <span className="text-slate-400 dark:text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                {c.label}
              </span>
              <span
                className={`font-mono font-black text-sm mt-1 block ${c.negative ? "text-rose-600 dark:text-rose-400" : "text-slate-800 dark:text-white"
                  }`}
              >
                {c.value}
              </span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-3">
          {ratios.map((r) => (
            <div
              key={r.label}
              className="bg-slate-50/30 dark:bg-white/[0.005] rounded-xl p-3 border border-slate-150 dark:border-white/5 flex flex-col gap-0.5"
            >
              <span className="text-slate-400 dark:text-slate-500 font-semibold">{r.label}</span>
              <span className="font-mono font-bold text-slate-800 dark:text-white">{r.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Every period exactly as in the document */}
      <div className="border border-slate-150 dark:border-white/5 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs" style={{ minWidth: 140 + periods.length * 110 }}>
            <thead>
              <tr className="bg-slate-50 dark:bg-white/[0.02] border-b border-slate-150 dark:border-white/5 text-slate-500 font-bold">
                <th className="p-3 sticky left-0 bg-slate-50 dark:bg-[#141f30] z-10">Restated (₹ Cr)</th>
                {periods.map((p, idx) => (
                  <th
                    key={idx}
                    className={`p-3 text-right whitespace-nowrap ${idx === latest ? "text-[#1c9bda] bg-[#1c9bda]/5 dark:bg-[#1c9bda]/10" : ""}`}
                  >
                    {periodHeading(p)}
                    {p.stub && (
                      <span
                        className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[9px] font-black"
                        title={`Part-year: ${p.months || "?"} months`}
                      >
                        {p.months ? `${p.months}M` : "PART"}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-150 dark:divide-white/5 text-slate-700 dark:text-slate-300">
              {rows.map((r) => (
                <tr key={r.key} className="hover:bg-slate-50/50 dark:hover:bg-white/[0.01]">
                  <td className="p-3 font-semibold whitespace-nowrap sticky left-0 bg-white dark:bg-[#121D2D] z-10">
                    {r.label}
                  </td>
                  {periods.map((_, idx) => {
                    const val = values[r.key][idx];
                    return (
                      <td
                        key={idx}
                        className={`p-3 text-right font-mono whitespace-nowrap ${val != null && val < 0 ? "text-rose-600 dark:text-rose-400" : ""
                          } ${idx === latest ? "font-bold bg-[#1c9bda]/5 dark:bg-[#1c9bda]/10" : ""}`}
                      >
                        {r.money ? fmtCr(val) : fmtNum(val, r.pct)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
        Part-year columns (marked 3M / 6M) are not annualised. Figures are taken from the
        &ldquo;Summary of Restated Financial Information&rdquo; in the company&rsquo;s offer document;
        always read the full document before investing.
      </p>
    </div>
  );
}
