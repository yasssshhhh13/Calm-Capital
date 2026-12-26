import React from "react";
import { Info, ChevronRight, ArrowRight, Inbox, RefreshCw, ExternalLink } from "lucide-react";

export const DISCLAIMER = "Educational information only, not investment advice. Investments in securities market are subject to market risks.";

export const cx = (...a) => a.filter(Boolean).join(" ");
export const Ic = ({ as: C, className = "", ...p }) => <C className={cx("ic", className)} aria-hidden="true" {...p} />;

export const Card = ({ className = "", children, ...p }) => <div className={cx("card", className)} {...p}>{children}</div>;
export const Group = ({ children }) => <div className="card group">{children}</div>;
export const Row = ({ children, className = "" }) => <div className={cx("row", className)}>{children}</div>;
export const Between = ({ children, className = "" }) => <div className={cx("between", className)}>{children}</div>;
export const Pair = ({ k, v, className = "" }) => <div className={cx("pair", className)}><span>{k}</span><b>{v}</b></div>;
export const Badge = ({ tone = "blue", children }) => <span className={cx("badge", tone)}>{children}</span>;
export const Note = ({ children }) => <p>{children}</p>;
export const Strip = ({ children, tone = "", icon = Info }) => (
  <div className={cx("strip", tone)} role={tone === "warn" ? "alert" : undefined}><Ic as={icon} /><span>{children}</span></div>
);
export const Disclaimer = () => <p className="disclaimer">{DISCLAIMER}</p>;

export function Section({ title, action, actionLabel = "See all", icon, tone = "" }) {
  return (
    <div className="between section">
      <h2 className="row">{icon ? <span className={cx("tile xs", tone)}><Ic as={icon} /></span> : null}{title}</h2>
      {action ? <button className="link" onClick={action}>{actionLabel} <Ic as={ArrowRight} /></button> : null}
    </div>
  );
}

export function Btn({ icon, children, tone = "", className = "", ...p }) {
  return <button className={cx("btn", tone, className)} {...p}>{icon ? <Ic as={icon} /> : null}{children}</button>;
}
export function ExtLink({ href, icon = ExternalLink, children, tone = "light" }) {
  return <a className={cx("btn", tone)} href={href} target="_blank" rel="noopener noreferrer"><Ic as={icon} />{children}</a>;
}

export function Seg({ items, value, onChange, className = "seg", label }) {
  return (
    <div className={className} role="tablist" aria-label={label}>
      {items.map((t, i) => (
        <button key={i} role="tab" aria-selected={value === i} className={value === i ? "active" : ""} onClick={() => onChange(i)}>{t}</button>
      ))}
    </div>
  );
}

export function ListRow({ icon, tone = "", title, desc, tail, onClick, href, ...p }) {
  const inner = (
    <>
      {icon ? <span className={cx("tile", tone)}><Ic as={icon} /></span> : null}
      <span className="grow"><b>{title}</b>{desc ? <small>{desc}</small> : null}</span>
      {tail === undefined ? <Ic as={ChevronRight} /> : tail}
    </>
  );
  if (href) return <a className="list outside" href={href} target="_blank" rel="noopener noreferrer" {...p}>{inner}</a>;
  return <button className="list" onClick={onClick} {...p}>{inner}</button>;
}

export function Empty({ title, desc, icon = Inbox, children }) {
  return (
    <div className="card empty">
      <span className="tile"><Ic as={icon} /></span>
      <h3>{title}</h3>
      {desc ? <p>{desc}</p> : null}
      {children}
    </div>
  );
}

export function Stats({ items }) {
  return (
    <div className="stats">
      {items.map(([k, v], i) => <div key={i}><small>{k}</small><b>{v}</b></div>)}
    </div>
  );
}

/** Number tiles with an icon each: items = [{ icon, label, value, tone }]. */
export function Tiles({ items }) {
  return (
    <div className="mtiles">
      {items.map((t, i) => (
        <div key={i} className={cx("mtile", t.tone)}>
          <span className="mi"><Ic as={t.icon} /></span>
          <small>{t.label}</small>
          <b>{t.value}</b>
        </div>
      ))}
    </div>
  );
}

/** Rounded pill with an optional icon or live dot. */
export function Pill({ tone = "blue", icon, dot = false, live = false, children }) {
  return <span className={cx("pill", tone, live && "live")}>{dot ? <i className="pdot" /> : null}{icon ? <Ic as={icon} /> : null}{children}</span>;
}

const STATUS_TONE = { Open: "mint", Upcoming: "blue", Closed: "sand", Listed: "violet" };
export const StatusPill = ({ status }) => <Pill tone={STATUS_TONE[status] || "grey"} dot live={status === "Open"}>{status === "Open" ? "Open now" : status}</Pill>;

/** Card heading with a coloured icon tile. */
export function Head({ icon, tone = "", title, children }) {
  return (
    <div className="chead">
      {icon ? <span className={cx("tile sm", tone)}><Ic as={icon} /></span> : null}
      <h3>{title}</h3>
      {children ? <span className="chead-x">{children}</span> : null}
    </div>
  );
}

/** Key/value row with a small icon before the key. */
export function IPair({ icon, k, v, tone = "" }) {
  return <div className={cx("pair ipair", tone)}><span>{icon ? <Ic as={icon} /> : null}{k}</span><b>{v}</b></div>;
}

export function Toggle({ on }) { return <span className={cx("toggle", on && "on")} aria-hidden="true" />; }

export function Skeleton({ h = 16, w = "100%", style }) {
  return <div className="sk" style={{ height: h, width: w, ...style }} aria-hidden="true" />;
}
export function SkeletonCards({ n = 3 }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div className="card" key={i} style={{ marginTop: i ? 13 : 0 }}>
          <div className="row"><Skeleton h={42} w={42} /><div className="grow"><Skeleton h={16} w="70%" /><Skeleton h={12} w="45%" style={{ marginTop: 8 }} /></div></div>
          <div className="stats"><Skeleton h={30} w="28%" /><Skeleton h={30} w="20%" /><Skeleton h={30} w="28%" /></div>
        </div>
      ))}
    </div>
  );
}

/** "Updated N min ago" button that refreshes the feed. */
export function Fresh({ data, onRefresh }) {
  const { loading, error, updatedAt } = data;
  let text = "Refreshing…";
  if (!loading) {
    if (!updatedAt) text = error ? "Refresh failed · Retry" : "Refresh";
    else {
      const m = Math.floor((Date.now() - Date.parse(updatedAt)) / 60000);
      text = (error ? "Refresh failed · " : "") + (m < 0 ? "Updated just now" : m >= 60 * 24 ? `Updated ${Math.floor(m / 1440)} d ago` : m >= 60 ? `Updated ${Math.floor(m / 60)} h ago` : `Updated ${m} min ago`);
    }
  }
  const old = error || (updatedAt && Date.now() - Date.parse(updatedAt) > 3 * 3600e3);
  return (
    <button className={cx("fresh", old && "old", loading && "spin")} onClick={onRefresh} aria-label="Refresh IPO data">
      <Ic as={RefreshCw} /> {text}
    </button>
  );
}

export function Sheet({ title, onClose, children }) {
  return (
    <div className="ccm-sheet-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ccm-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <Between><h2>{title}</h2><button className="round" onClick={onClose} aria-label="Close">✕</button></Between>
        {children}
      </div>
    </div>
  );
}

export const art = (
  <svg className="art" viewBox="0 0 210 100" aria-hidden="true">
    <defs><linearGradient id="ccmfade" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#0be7c1" stopOpacity=".32" /><stop offset="1" stopColor="#1c9bda" stopOpacity="0" /></linearGradient></defs>
    {Array.from({ length: 10 }, (_, j) => <path key={j} d={`M${j * 20 + 10} 10V100`} stroke="#ceeaff" opacity=".055" />)}
    <path d="M0 85L26 73 44 77 66 60 83 65 109 36 126 44 143 26 165 32 184 13 210 8V100H0Z" fill="url(#ccmfade)" />
    <path d="M0 85L26 73 44 77 66 60 83 65 109 36 126 44 143 26 165 32 184 13 210 8" stroke="#23ddba" strokeWidth="2" fill="none" />
    <path d="M0 93L37 81 61 87 88 75 115 56 144 64 165 46 184 48 210 27" stroke="#1c9bda" strokeWidth="2" fill="none" />
    <circle cx="143" cy="26" r="9" fill="#22eabf" opacity=".2" /><circle cx="143" cy="26" r="4" fill="#a9ffef" />
  </svg>
);
