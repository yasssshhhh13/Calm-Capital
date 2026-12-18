//+------------------------------------------------------------------+
//| CalmCapitalSync.mq5                                              |
//| Sends your CLOSED trades to your Calm Capital Forex journal.     |
//| Read-only: it never opens, modifies or closes any trade.         |
//|                                                                  |
//| Setup                                                            |
//|  1. Tools > Options > Expert Advisors > tick "Allow WebRequest   |
//|     for listed URL" and add  https://calmcapital.space           |
//|  2. Attach this EA to ONE chart per account, paste your sync key |
//|     from calmcapital.space/forex (Journal > MT4/MT5).            |
//+------------------------------------------------------------------+
#property copyright "Calm Capital"
#property link      "https://calmcapital.space"
#property version   "1.00"
#property description "Sends closed trades to your Calm Capital journal. Read-only: never trades."

input string SyncKey     = "";   // Your sync key (from the Calm Capital journal)
input int    HistoryDays = 30;   // On first start, send trades closed in the last N days

#define CC_URL     "https://calmcapital.space/api/journal-sync"
#define CC_BATCH   50

string   g_lastVar;      // terminal global variable holding the last sent close time
datetime g_lastSent = 0;
bool     g_warned   = false;
datetime g_nextTry  = 0;      // back-off after a failed send (protects the free server quota)

//+------------------------------------------------------------------+
string JsonEscape(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   return s;
}

string Num(double v, int digits) { return DoubleToString(v, digits); }

// Broker server time -> UTC unix seconds
long ToUtc(datetime t)
{
   long offset = (long)(TimeTradeServer() - TimeGMT());
   offset = (long)MathRound(offset / 900.0) * 900; // snap to 15 min
   return (long)t - offset;
}

string AccountJson()
{
   string mode = "real";
   ENUM_ACCOUNT_TRADE_MODE m = (ENUM_ACCOUNT_TRADE_MODE)AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(m == ACCOUNT_TRADE_MODE_DEMO)    mode = "demo";
   if(m == ACCOUNT_TRADE_MODE_CONTEST) mode = "contest";
   return StringFormat("{\"login\":\"%I64d\",\"platform\":\"MT5\",\"mode\":\"%s\",\"server\":\"%s\",\"company\":\"%s\",\"currency\":\"%s\",\"balance\":%s,\"equity\":%s}",
      AccountInfoInteger(ACCOUNT_LOGIN), mode,
      JsonEscape(AccountInfoString(ACCOUNT_SERVER)), JsonEscape(AccountInfoString(ACCOUNT_COMPANY)),
      AccountInfoString(ACCOUNT_CURRENCY),
      Num(AccountInfoDouble(ACCOUNT_BALANCE), 2), Num(AccountInfoDouble(ACCOUNT_EQUITY), 2));
}

// POST JSON; returns HTTP status (or -1 on terminal error)
int Post(string json)
{
   char data[], result[];
   string resHeaders;
   int len = StringToCharArray(json, data, 0, WHOLE_ARRAY, CP_UTF8);
   if(len > 0) ArrayResize(data, len - 1); // drop trailing \0
   string headers = "Content-Type: application/json\r\n";
   ResetLastError();
   int code = WebRequest("POST", CC_URL, headers, 10000, data, result, resHeaders);
   if(code == -1)
   {
      int err = GetLastError();
      if(err == 4014 && !g_warned)
      {
         g_warned = true;
         Alert("Calm Capital Sync: allow WebRequest for https://calmcapital.space (Tools > Options > Expert Advisors).");
      }
      Print("Calm Capital Sync: WebRequest failed, error ", err);
      g_nextTry = TimeLocal() + 300;
      return -1;
   }
   if(code != 200)
      g_nextTry = TimeLocal() + (code == 401 ? 3600 : 300);
   if(code != 200)
      Print("Calm Capital Sync: server replied ", code, " ", CharArrayToString(result, 0, WHOLE_ARRAY, CP_UTF8));
   if(code == 401 && !g_warned)
   {
      g_warned = true;
      Alert("Calm Capital Sync: sync key not recognised. Copy it again from your Calm Capital journal.");
   }
   return code;
}

// One closed deal -> JSON (entry details come from the position's opening deal)
bool DealJson(ulong deal, string &out, datetime &closeTime)
{
   long entry = HistoryDealGetInteger(deal, DEAL_ENTRY);
   if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY && entry != DEAL_ENTRY_INOUT) return false;
   long dtype = HistoryDealGetInteger(deal, DEAL_TYPE);
   if(dtype != DEAL_TYPE_BUY && dtype != DEAL_TYPE_SELL) return false;

   closeTime          = (datetime)HistoryDealGetInteger(deal, DEAL_TIME);
   long   posId       = HistoryDealGetInteger(deal, DEAL_POSITION_ID);
   string symbol      = HistoryDealGetString(deal, DEAL_SYMBOL);
   double volume      = HistoryDealGetDouble(deal, DEAL_VOLUME);
   double closePrice  = HistoryDealGetDouble(deal, DEAL_PRICE);
   double profit      = HistoryDealGetDouble(deal, DEAL_PROFIT);
   double commission  = HistoryDealGetDouble(deal, DEAL_COMMISSION);
   double swap        = HistoryDealGetDouble(deal, DEAL_SWAP);
   double sl          = HistoryDealGetDouble(deal, DEAL_SL);
   double tp          = HistoryDealGetDouble(deal, DEAL_TP);
   // closing a BUY position is a SELL deal
   string side = (dtype == DEAL_TYPE_SELL) ? "LONG" : "SHORT";

   datetime openTime = closeTime;
   double   openPrice = closePrice;
   int digits = (int)SymbolInfoInteger(symbol, SYMBOL_DIGITS);
   if(digits <= 0) digits = 5;

   // Look up the opening deal of this position (separate selection, then restore)
   if(HistorySelectByPosition(posId))
   {
      int n = HistoryDealsTotal();
      for(int i = 0; i < n; i++)
      {
         ulong d = HistoryDealGetTicket(i);
         if(HistoryDealGetInteger(d, DEAL_ENTRY) == DEAL_ENTRY_IN)
         {
            openTime  = (datetime)HistoryDealGetInteger(d, DEAL_TIME);
            openPrice = HistoryDealGetDouble(d, DEAL_PRICE);
            double inVol = HistoryDealGetDouble(d, DEAL_VOLUME);
            double inCom = HistoryDealGetDouble(d, DEAL_COMMISSION);
            if(inVol > 0) commission += inCom * MathMin(1.0, volume / inVol); // entry commission share
            if(sl == 0) sl = HistoryDealGetDouble(d, DEAL_SL);
            if(tp == 0) tp = HistoryDealGetDouble(d, DEAL_TP);
            break;
         }
      }
   }

   out = StringFormat("{\"ticket\":\"%I64u\",\"position\":\"%I64d\",\"side\":\"%s\",\"symbol\":\"%s\",\"volume\":%s,\"openTime\":%I64d,\"closeTime\":%I64d,\"openPrice\":%s,\"closePrice\":%s,\"sl\":%s,\"tp\":%s,\"profit\":%s,\"commission\":%s,\"swap\":%s}",
      deal, posId, side, JsonEscape(symbol), Num(volume, 2), ToUtc(openTime), ToUtc(closeTime),
      Num(openPrice, digits), Num(closePrice, digits), Num(sl, digits), Num(tp, digits),
      Num(profit, 2), Num(commission, 2), Num(swap, 2));
   return true;
}

void Save(datetime t)
{
   // +1s so the same deal isn't sent again; server also de-duplicates
   g_lastSent = t + 1;
   GlobalVariableSet(g_lastVar, (double)g_lastSent);
}

// Send everything closed after g_lastSent, in batches
void SyncNow(bool hello)
{
   if(StringLen(SyncKey) < 10) return;
   datetime from = g_lastSent > 0 ? g_lastSent : TimeCurrent() - HistoryDays * 86400;
   if(!HistorySelect(from, TimeCurrent() + 86400)) return;

   int total = HistoryDealsTotal();
   ulong tickets[];
   ArrayResize(tickets, 0);
   for(int i = 0; i < total; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      if((datetime)HistoryDealGetInteger(d, DEAL_TIME) < from) continue;
      int sz = ArraySize(tickets);
      ArrayResize(tickets, sz + 1);
      tickets[sz] = d;
   }

   string batch = "";
   int count = 0;
   datetime batchMax = g_lastSent;
   for(int i = 0; i < ArraySize(tickets); i++)
   {
      if(!HistorySelect(from, TimeCurrent() + 86400)) return; // DealJson changes the selection
      string js; datetime ct;
      if(!DealJson(tickets[i], js, ct)) continue;
      batch += (count > 0 ? "," : "") + js;
      count++;
      if(ct > batchMax) batchMax = ct;
      if(count >= CC_BATCH)
      {
         if(Post("{\"action\":\"push\",\"key\":\"" + SyncKey + "\",\"account\":" + AccountJson() + ",\"trades\":[" + batch + "]}") != 200) return;
         Save(batchMax);
         batch = ""; count = 0;
      }
   }
   if(count > 0 || hello)
   {
      if(Post("{\"action\":\"push\",\"key\":\"" + SyncKey + "\",\"account\":" + AccountJson() + ",\"trades\":[" + batch + "]}") != 200) return;
      if(count > 0) Save(batchMax);
   }
}


//+------------------------------------------------------------------+
int OnInit()
{
   if(StringLen(SyncKey) < 10)
   {
      Alert("Calm Capital Sync: paste your sync key in the EA inputs.");
      return INIT_PARAMETERS_INCORRECT;
   }
   g_lastVar = "CCSync_" + IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN)) + "_" + StringSubstr(SyncKey, 4, 6);
   if(GlobalVariableCheck(g_lastVar)) g_lastSent = (datetime)GlobalVariableGet(g_lastVar);
   EventSetTimer(15); // local check only; the network is used only when a trade has closed
   SyncNow(true);     // first contact so the journal shows this account
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer()
{
   if(TimeLocal() < g_nextTry) return;
   // Cheap local check: anything closed since the last send?
   datetime from = g_lastSent > 0 ? g_lastSent : TimeCurrent() - HistoryDays * 86400;
   if(!HistorySelect(from, TimeCurrent() + 86400)) return;
   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong d = HistoryDealGetTicket(i);
      long e = HistoryDealGetInteger(d, DEAL_ENTRY);
      if((e == DEAL_ENTRY_OUT || e == DEAL_ENTRY_OUT_BY || e == DEAL_ENTRY_INOUT) && (datetime)HistoryDealGetInteger(d, DEAL_TIME) >= from)
      {
         SyncNow(false);
         return;
      }
   }
}

void OnTick() {}
//+------------------------------------------------------------------+
