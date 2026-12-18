//+------------------------------------------------------------------+
//| CalmCapitalSync.mq4                                              |
//| Sends your CLOSED trades to your Calm Capital Forex journal.     |
//| Read-only: it never opens, modifies or closes any trade.         |
//|                                                                  |
//| Setup                                                            |
//|  1. Tools > Options > Expert Advisors > tick "Allow WebRequest   |
//|     for listed URL" and add  https://calmcapital.space           |
//|  2. Account History tab > right-click > All History              |
//|  3. Attach this EA to ONE chart per account, paste your sync key |
//|     from calmcapital.space/forex (Journal > MT4/MT5).            |
//+------------------------------------------------------------------+
#property copyright "Calm Capital"
#property link      "https://calmcapital.space"
#property version   "1.00"
#property description "Sends closed trades to your Calm Capital journal. Read-only: never trades."
#property strict

input string SyncKey     = "";   // Your sync key (from the Calm Capital journal)
input int    HistoryDays = 30;   // On first start, send trades closed in the last N days

#define CC_URL   "https://calmcapital.space/api/journal-sync"
#define CC_BATCH 50

string   g_lastVar;
datetime g_lastSent = 0;
bool     g_warned   = false;
datetime g_nextTry  = 0;      // back-off after a failed send (protects the free server quota)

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
   long offset = (long)(TimeCurrent() - TimeGMT());
   offset = (long)MathRound(offset / 900.0) * 900; // snap to 15 min
   return (long)t - offset;
}

string AccountJson()
{
   string mode = IsDemo() ? "demo" : "real";
   return StringFormat("{\"login\":\"%d\",\"platform\":\"MT4\",\"mode\":\"%s\",\"server\":\"%s\",\"company\":\"%s\",\"currency\":\"%s\",\"balance\":%s,\"equity\":%s}",
      AccountNumber(), mode, JsonEscape(AccountServer()), JsonEscape(AccountCompany()), AccountCurrency(),
      Num(AccountBalance(), 2), Num(AccountEquity(), 2));
}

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
      if(err == 4060 || err == 4014)
      {
         if(!g_warned) Alert("Calm Capital Sync: allow WebRequest for https://calmcapital.space (Tools > Options > Expert Advisors).");
         g_warned = true;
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

void Save(datetime t)
{
   g_lastSent = t + 1;
   GlobalVariableSet(g_lastVar, (double)g_lastSent);
}

string Wrap(string batch)
{
   return "{\"action\":\"push\",\"key\":\"" + SyncKey + "\",\"account\":" + AccountJson() + ",\"trades\":[" + batch + "]}";
}

// Closed market orders (buy/sell) closed at or after `from`, oldest first
int Collect(datetime from, int &idx[])
{
   ArrayResize(idx, 0);
   int total = OrdersHistoryTotal();
   for(int i = 0; i < total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderType() != OP_BUY && OrderType() != OP_SELL) continue;
      if(OrderCloseTime() < from) continue;
      int sz = ArraySize(idx);
      ArrayResize(idx, sz + 1);
      idx[sz] = OrderTicket();
   }
   return ArraySize(idx);
}

void SyncNow(bool hello)
{
   if(StringLen(SyncKey) < 10) return;
   datetime from = g_lastSent > 0 ? g_lastSent : TimeCurrent() - HistoryDays * 86400;
   int tickets[];
   int n = Collect(from, tickets);

   string batch = "";
   int count = 0;
   datetime batchMax = g_lastSent;
   for(int i = 0; i < n; i++)
   {
      if(!OrderSelect(tickets[i], SELECT_BY_TICKET, MODE_HISTORY)) continue;
      int digits = (int)MarketInfo(OrderSymbol(), MODE_DIGITS);
      if(digits <= 0) digits = 5;
      string js = StringFormat("{\"ticket\":\"%d\",\"position\":\"%d\",\"side\":\"%s\",\"symbol\":\"%s\",\"volume\":%s,\"openTime\":%I64d,\"closeTime\":%I64d,\"openPrice\":%s,\"closePrice\":%s,\"sl\":%s,\"tp\":%s,\"profit\":%s,\"commission\":%s,\"swap\":%s}",
         OrderTicket(), OrderTicket(), OrderType() == OP_BUY ? "LONG" : "SHORT", JsonEscape(OrderSymbol()),
         Num(OrderLots(), 2), ToUtc(OrderOpenTime()), ToUtc(OrderCloseTime()),
         Num(OrderOpenPrice(), digits), Num(OrderClosePrice(), digits), Num(OrderStopLoss(), digits), Num(OrderTakeProfit(), digits),
         Num(OrderProfit(), 2), Num(OrderCommission(), 2), Num(OrderSwap(), 2));
      batch += (count > 0 ? "," : "") + js;
      count++;
      if(OrderCloseTime() > batchMax) batchMax = OrderCloseTime();
      if(count >= CC_BATCH)
      {
         if(Post(Wrap(batch)) != 200) return;
         Save(batchMax);
         batch = ""; count = 0;
      }
   }
   if(count > 0 || hello)
   {
      if(Post(Wrap(batch)) != 200) return;
      if(count > 0) Save(batchMax);
   }
}

int OnInit()
{
   if(StringLen(SyncKey) < 10)
   {
      Alert("Calm Capital Sync: paste your sync key in the EA inputs.");
      return INIT_PARAMETERS_INCORRECT;
   }
   g_lastVar = "CCSync_" + IntegerToString(AccountNumber()) + "_" + StringSubstr(SyncKey, 4, 6);
   if(GlobalVariableCheck(g_lastVar)) g_lastSent = (datetime)GlobalVariableGet(g_lastVar);
   EventSetTimer(15); // local check only; the network is used only when a trade has closed
   SyncNow(true);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason) { EventKillTimer(); }

void OnTimer()
{
   if(TimeLocal() < g_nextTry) return;
   datetime from = g_lastSent > 0 ? g_lastSent : TimeCurrent() - HistoryDays * 86400;
   int tickets[];
   if(Collect(from, tickets) > 0) SyncNow(false);
}

void OnTick() {}
//+------------------------------------------------------------------+
