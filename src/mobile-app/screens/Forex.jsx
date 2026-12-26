import React, { lazy, Suspense } from "react";
import { useApp } from "../context.js";
import { SkeletonCards, Disclaimer } from "../components/ui.jsx";

// The website's Forex hub as-is: economic calendar and news, live reference
// rates, the trading journal (with its Firestore sync) and the lot size and
// risk calculators. Shared code means one source of truth for both.
const ForexSection = lazy(() => import("../../components/forex/ForexSection.jsx"));
const TABS = ["news", "journal", "calculator"];

export function ForexScreen() {
  const { route, go, dark } = useApp();
  const tab = TABS.includes(route.tab) ? route.tab : "news";
  return (
    <>
      <div className="embed ccm-forex">
        <Suspense fallback={<SkeletonCards n={2} />}>
          <ForexSection dark={dark} initialSubTab={tab} onSubTabChange={(t) => go({ name: "forex", tab: t }, { replace: true })} />
        </Suspense>
      </div>
      <Disclaimer />
    </>
  );
}
