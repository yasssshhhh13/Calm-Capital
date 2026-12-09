import React, { useState } from "react";
import { PieChart, Pie, Cell, Tooltip } from "recharts";

// SEBI share-allocation donut, split out of App.jsx so the chart library is
// loaded only when an IPO page actually shows it (not on every page load).
const AllocationDonut = React.memo(function AllocationDonut({ data }) {
  const [activeIdx, setActiveIdx] = useState(null);

  return (
    <div className="relative shrink-0" style={{ width: 160, height: 160 }}>
      <PieChart width={160} height={160}>
        <Pie
          data={data}
          cx={75}
          cy={75}
          innerRadius={48}
          outerRadius={70}
          paddingAngle={2}
          dataKey="value"
          onMouseEnter={(_, idx) => setActiveIdx(idx)}
          onMouseLeave={() => setActiveIdx(null)}
          strokeWidth={0}
          isAnimationActive={true}
          animationDuration={700}
          animationEasing="ease-out"
        >
          {data.map((entry, idx) => (
            <Cell
              key={entry.short}
              fill={entry.color}
              opacity={activeIdx === null || activeIdx === idx ? 1 : 0.3}
              stroke="none"
              style={{ cursor: "pointer", transition: "opacity 0.2s ease" }}
            />
          ))}
        </Pie>
        <Tooltip
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const q = payload[0].payload;
            return (
              <div className="bg-white dark:bg-slate-900 border border-slate-150 dark:border-slate-700 rounded-xl px-3 py-2 shadow-xl text-xs">
                <p className="font-bold text-slate-800 dark:text-white leading-snug">{q.desc}</p>
                <p className="font-mono font-black mt-0.5" style={{ color: q.color }}>{q.pct}</p>
              </div>
            );
          }}
        />
      </PieChart>
      {/* Centre label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-[11px] font-semibold leading-tight text-center" style={{ color: activeIdx !== null ? data[activeIdx]?.color : undefined }} >
          {activeIdx !== null ? (
            <>{data[activeIdx]?.pct}<br/>{data[activeIdx]?.short}</>
          ) : (
            <>IPO<br/>Quota</>
          )}
        </span>
      </div>
    </div>
  );
});

export default AllocationDonut;
