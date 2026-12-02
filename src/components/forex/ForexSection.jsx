import React, { useState } from "react";
import { Calendar, BookOpen, Calculator } from "lucide-react";
import CalmForex3DStage from "./CalmForex3DStage";
import TradingViewTickerTape from "./TradingViewTickerTape";
import ForexNewsTab from "./ForexNewsTab";
import ForexJournalTab from "./ForexJournalTab";
import ForexCalculatorTab from "./ForexCalculatorTab";

export default function ForexSection({ dark, initialSubTab = "news", onSubTabChange }) {
  const [internalSubTab, setInternalSubTab] = useState(initialSubTab);

  const activeSubTab = onSubTabChange ? initialSubTab : internalSubTab;
  const setActiveSubTab = (t) => {
    if (onSubTabChange) onSubTabChange(t);
    else setInternalSubTab(t);
  };

  const tabs = [
    { id: "news", icon: Calendar, short: "News", label: "Economic calendar" },
    { id: "journal", icon: BookOpen, short: "Journal", label: "Trading journal" },
    { id: "calculator", icon: Calculator, short: "Calculator", label: "Profit & risk" },
  ];

  return (
    <div className="space-y-5">
      {/* The marketing hero only greets visitors on the landing (news) tab;
          the journal and calculator open straight to the tool. */}
      {activeSubTab === "news" && (
        <CalmForex3DStage
          dark={dark}
          onSelectTab={(tab) => {
            setActiveSubTab(tab);
            const el = document.getElementById("forex-subnav");
            if (el) el.scrollIntoView({ behavior: "smooth" });
          }}
        />
      )}

      {/* Forex sub-navigation */}
      <nav id="forex-subnav" aria-label="Forex desk" className="flex items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-panel-2 border border-line w-full sm:w-auto">
          {tabs.map(({ id, icon: Icon, short, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              aria-current={activeSubTab === id ? "page" : undefined}
              className={`px-2 sm:px-4 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                activeSubTab === id ? "bg-panel text-ink shadow-card ring-1 ring-line" : "text-muted hover:text-ink"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === id ? "text-brand" : ""}`} />
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Live TradingView ticker */}
      <TradingViewTickerTape dark={dark} />

      {/* Active tab */}
      {activeSubTab === "news" ? (
        <ForexNewsTab dark={dark} />
      ) : activeSubTab === "calculator" ? (
        <ForexCalculatorTab dark={dark} onNavigateJournal={() => setActiveSubTab("journal")} />
      ) : (
        <ForexJournalTab dark={dark} />
      )}
    </div>
  );
}
