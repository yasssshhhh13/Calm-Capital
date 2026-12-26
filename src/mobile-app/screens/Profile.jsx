import React, { useState } from "react";
import { Bookmark, Award, Briefcase, Shield, Bell, Moon, LayoutGrid, Info, LogIn, LogOut, User, Anchor, Copy, Clock, MessageCircle, Lock, RefreshCw, Mail, Trash2, Globe, ExternalLink, Calendar, AlertTriangle, ScrollText, FileCheck, ReceiptText, Phone, Crown, Sparkles } from "lucide-react";
import { useApp } from "../context.js";
import { Ic, Card, Group, Row, Badge, Btn, Note, Strip, Section, ListRow, Disclaimer, Seg, ExtLink, Empty, Toggle, art } from "../components/ui.jsx";
import { AboutPage, PrivacyPage, TermsPage, DisclaimerPage } from "../../App.jsx";

const SUPPORT_EMAIL = "calmcapital.in@gmail.com"; // same as the website's legal pages
export const INFO_PAGES = [
  ["about", "About Calm Capital", AboutPage, Info, ""],
  ["disclaimer", "Disclaimer", DisclaimerPage, AlertTriangle, "sand"],
  ["privacy", "Privacy policy", PrivacyPage, Lock, "mint"],
  ["terms", "Terms of use", TermsPage, ScrollText, "violet"],
  ["contact", "Contact us", AppContact, Phone, "mint"],
];

/** App-only contact page: support email, no payment or purchase content
 *  (Premium is bought on the website only; Google Play billing rules). */
function AppContact() {
  return (
    <Card>
      <Row><span className="tile mint"><Ic as={Mail} /></span><div className="grow"><h3>Contact us</h3><Note>We reply within 2 working days.</Note></div></Row>
      <Note>Questions about Calm Capital, your account or the app? Email us from the Google account you sign in with.</Note>
      <ExtLink href={`mailto:${SUPPORT_EMAIL}`} icon={Mail} tone="">{SUPPORT_EMAIL}</ExtLink>
    </Card>
  );
}

function memberState(premium, auth) {
  if (!auth.isLoggedIn) return { label: "Guest", tone: "grey" };
  if (premium.active) return { label: "Premium", tone: "mint" };
  const until = Date.parse(premium.status?.until || "");
  if (Number.isFinite(until) && until <= Date.now()) return { label: "Membership ended", tone: "sand" };
  return { label: "Free", tone: "blue" };
}
const dateText = (s) => (Number.isFinite(Date.parse(s || "")) ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

export function useSignIn() {
  const { auth, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const signIn = async () => {
    setBusy(true);
    try { await auth.signInWithGoogle(); }
    catch (e) {
      if (e?.code === "auth/popup-closed-by-user" || e?.code === "auth/cancelled-popup-request") toast("Sign-in cancelled");
      else toast("Sign-in failed. Please try again.");
    }
    setBusy(false);
  };
  return [signIn, busy];
}

export function ProfileScreen() {
  const { auth, premium, go, theme, setTheme, toast } = useApp();
  const [signIn, busy] = useSignIn();
  const m = memberState(premium, auth);
  const u = auth.user;
  return (
    <>
      <Card className="profile-card">
        <Row>
          {u?.photoURL ? <img src={u.photoURL} alt="" width="44" height="44" style={{ borderRadius: 15 }} referrerPolicy="no-referrer" /> : <span className="tile"><Ic as={User} /></span>}
          <div className="grow"><h2>{auth.isLoggedIn ? (u?.name || u?.displayName || u?.email) : "Guest"}</h2><Note>{auth.isLoggedIn ? u?.email : "Browse freely. Sign in to sync your vault and membership."}</Note></div>
          <Badge tone={m.tone}>{m.label}</Badge>
        </Row>
        {auth.isLoggedIn ? (
          <>
            {premium.active && premium.status?.until ? <Note>Premium until {dateText(premium.status.until)}</Note> : null}
            <Btn icon={LogOut} tone="light" onClick={() => { auth.signOut(); toast("Signed out"); }}>Sign out</Btn>
          </>
        ) : <Btn icon={LogIn} onClick={signIn} disabled={busy}>{busy ? "Opening Google…" : "Sign in with Google"}</Btn>}
      </Card>
      <Group>
        <ListRow icon={Crown} tone="mint" title="Premium" desc={premium.active ? "Active membership" : "Member benefits"} onClick={() => go("premium")} />
        <ListRow icon={Bookmark} tone="violet" title="Watchlist" desc="IPOs you saved" onClick={() => go("watchlist")} />
        <ListRow icon={Briefcase} tone="sand" title="My IPOs" desc="IPOs you applied for" onClick={() => go("my")} />
        <ListRow icon={Shield} title="Family PAN Vault" desc="Saved PANs for allotment checks" onClick={() => go("vault")} />
        <ListRow icon={Bell} tone="rose" title="Alerts" desc="Reminders and updates" onClick={() => go("alerts")} />
        <ListRow icon={LayoutGrid} tone="violet" title="All tools" desc="Calculator, compare, forex and more" onClick={() => go("tools")} />
      </Group>
      <Card>
        <Row><span className="tile violet"><Ic as={Moon} /></span><b className="grow">Appearance</b></Row>
        <Seg items={["Light", "Dark", "System"]} value={["light", "dark", "system"].indexOf(theme)} onChange={(i) => setTheme(["light", "dark", "system"][i])} label="Appearance" />
      </Card>
      <Section icon={Info} title="Information" />
      <Group>{INFO_PAGES.map(([k, t, , icon, tone]) => <ListRow key={k} icon={icon} tone={tone} title={t} onClick={() => go({ name: "info", page: k })} />)}</Group>
      <Group>
        <ListRow icon={Trash2} tone="rose" title="Delete account & data" desc="Request deletion by email" href={`mailto:${SUPPORT_EMAIL}?subject=Delete%20my%20Calm%20Capital%20account`} tail={null} />
      </Group>
      <Note>To delete your account, email {SUPPORT_EMAIL} from the Google account you sign in with. Your profile, saved PANs, journal, alert settings and membership record are deleted within 30 days.</Note>
    </>
  );
}

export function AccountScreen() { return <ProfileScreen />; }

/** Premium for the app: membership status and member benefits only. No prices,
 *  codes or checkout (Google Play billing decision pending). */
export function PremiumScreen() {
  const { auth, premium, go, data, toast } = useApp();
  const [signIn, busy] = useSignIn();
  const [checking, setChecking] = useState(false);
  const m = memberState(premium, auth);
  const anchorIpo = data.ipos.find((i) => i.type === "Mainboard" && i.anchor?.count > 0) || data.ipos.find((i) => i.type === "Mainboard");
  const invite = premium.active && premium.status?.whatsapp ? premium.status.whatsapp : null;
  const recheck = async () => { setChecking(true); const s = await premium.refresh(); setChecking(false); toast(s?.active ? "Membership active" : "No active membership found"); };
  return (
    <>
      <div className="hero">
        {art}
        <div className="cap">Calm Capital</div>
        <h1>Premium</h1>
        <small>{m.label}{premium.active && premium.status?.until ? ` · until ${dateText(premium.status.until)}` : ""}</small>
      </div>
      {!auth.isLoggedIn ? (
        <Card>
          <Row><span className="tile mint"><Ic as={Lock} /></span><div className="grow"><h3>Already a Calm Capital Premium member?</h3><Note>Sign in with the Google account you use on <b className="site">calmcapital.space</b> to unlock your membership.</Note></div></Row>
          <Btn icon={LogIn} tone="green" onClick={signIn} disabled={busy}>{busy ? "Opening Google…" : "Sign in with Google"}</Btn>
        </Card>
      ) : !premium.active ? (
        <Card>
          <Strip>{m.label === "Membership ended" ? `Your membership ended on ${dateText(premium.status?.until)}.` : `${auth.user?.email} does not have an active membership.`} If your membership on <b className="site">calmcapital.space</b> is on a different Google account, sign out and sign in with that one.</Strip>
          <Btn icon={RefreshCw} tone="light" onClick={recheck} disabled={checking}>{checking ? "Checking…" : "Check membership again"}</Btn>
        </Card>
      ) : null}
      <Section icon={Sparkles} tone="mint" title="Member benefits" />
      <Group>
        <ListRow icon={Award} tone="mint" title="CalmCapital Score" desc="Three tests, listing strength and score comparison" onClick={() => go({ name: "ipos", status: 4 })} />
        <ListRow icon={Anchor} title="Detailed Anchor Book Analysis" desc="Full anchor investor list for mainboard IPOs" onClick={() => (anchorIpo ? go({ name: "detail", id: anchorIpo.id, tab: 1 }) : go({ name: "ipos", status: 0 }))} />
        <ListRow icon={Copy} tone="sand" title="Similar past IPOs" desc="Compare with up to five past issues" onClick={() => (anchorIpo ? go({ name: "detail", id: anchorIpo.id, tab: 3 }) : go({ name: "ipos", status: 4 }))} />
        <ListRow icon={Clock} tone="violet" title="Last-Day Reminder Email" desc="3 PM brief on the last bidding day" onClick={() => go("alerts")} />
        <ListRow icon={MessageCircle} tone="mint" title="Final Call · Exclusive Community" desc="Inside the members' WhatsApp group" onClick={() => { if (!invite) toast(premium.active ? "Invite coming soon" : "For active members"); }} tail={invite ? null : undefined} />
      </Group>
      {invite ? (
        <Card>
          <h3>Members' WhatsApp group</h3>
          <Note>Final Call is shared in the members-only WhatsApp group. Tap below and send a join request. Other members can't see your phone number.</Note>
          <ExtLink href={invite} icon={MessageCircle} tone="green">Join the WhatsApp group</ExtLink>
        </Card>
      ) : null}
      <Note>The CC Score reflects past data. It is not a guarantee or a recommendation.</Note>
      <Disclaimer />
    </>
  );
}

const ALERTS = [
  ["Last-Day Reminder Email", "Premium members get a 3 PM brief by email on bidding days: live QIB, NII and retail subscription, scores, demand and anchor unlocks. Use the links in that email to unsubscribe or resubscribe."],
  ["In-app updates", "The Home screen shows open IPOs, allotments this week and your watchlist, refreshed every minute while the app is open."],
];
export function AlertsScreen() {
  const { go, premium } = useApp();
  return (
    <>
      <Strip>Push notifications are not available yet. They are planned as a new feature for the Android app.</Strip>
      <Section icon={Bell} tone="violet" title="What you get today" />
      {ALERTS.map(([t, d]) => <Card key={t}><Row><span className="tile violet"><Ic as={t.includes("Email") ? Mail : Bell} /></span><div className="grow"><h3>{t}</h3>{t.includes("Email") ? <Badge tone={premium.active ? "mint" : "grey"}>{premium.active ? "Active" : "Premium"}</Badge> : null}</div></Row><Note>{d}</Note></Card>)}
      <Group>
        <ListRow icon={Calendar} title="IPO calendar" desc="Bidding, allotment and listing dates" onClick={() => go("calendar")} />
        <ListRow icon={Briefcase} tone="sand" title="My IPOs" desc="Issues you are tracking" onClick={() => go("my")} />
      </Group>
    </>
  );
}

export function InfoScreen() {
  const { route, back, go } = useApp();
  const entry = INFO_PAGES.find(([k]) => k === route.page);
  if (!entry) return <Empty title="Page not found" />;
  const [, , Page] = entry;
  const navigateToTab = (tab) => {
    const map = { overview: "home", allotment: "allotment", forex: "forex", premium: "premium", gmp: "demand", calculator: "calculator", compare: "compare" };
    go(map[tab] || "home");
  };
  return <div className="embed"><Page onBack={back} navigateToTab={navigateToTab} /></div>;
}

