"""
ASTRA Binance LIVE trading link - places REAL orders on your Binance Spot account.

This is the real-money twin of the testnet link. It is kept under your control the way MetaTrader
trading is:
  - you start it yourself (START-BINANCE-LIVE.bat, or ASTRA's Settings - Start & links); the trading
    key is typed in THIS window the first time. Once Binance accepts it (and only if it cannot
    withdraw or transfer) it is remembered in astra-data/binance-live-key.dat, ENCRYPTED with
    Windows' own per-user protection (DPAPI): only your Windows account on this PC can read it
    back, the ASTRA folder and cloud sync never hold it, and it is never sent to ASTRA.
    "--new-key" asks for another key, "--forget-key" deletes the remembered one. A remembered key
    Binance refuses, or one that has gained withdraw/transfer rights, is not used
  - the key must be able to trade Spot and must NOT be able to withdraw or transfer: a key that
    can move money out of the account is refused and nothing links (lock it to your IP on Binance too)
  - it prints a six-digit session code; ASTRA must send that code with every order, and five wrong
    codes lock trading until you restart the window
  - spot BUY only, on USDT pairs, and every buy needs a stop below and a target above the price:
    right after the buy fills, the link protects the coins with one OCO sell (target as a limit,
    stop as a stop-limit). If Binance refuses that protection, the link sells the coins straight
    back, so a real position is never left open without its stop
  - a backstop per order (--max-usdt, 1000 USDT by default) catches a sizing mistake; your own
    amounts come from ASTRA's LIVE settings
  - "protect" moves a position's stop and target (cancel its OCO, place a new one); if Binance refuses
    the new levels the old ones are put back, and if even that fails the coins are sold
  - "close" cancels that pair's open orders and sells the coins at market (your ticket); a bot's
    exit ("/close-position") cancels only its own OCO and sells only what it bought
  - every order and its answer goes to astra-data/binance-live-orders.jsonl, and the positions it
    opened (with their results, for the daily loss limit) to astra-data/binance-live-book.json.
    No key is written to either of them.

Run: START-BINANCE-LIVE.bat (or python astra_binance_live.py). Port 8647.
Needs only Python 3 - nothing to install.
"""
import base64
import getpass
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

LIVE_BASE = "https://api.binance.com"
LOCAL_BASE = re.compile(r"^http://(127\.0\.0\.1|localhost):\d{2,5}$")     # a stand-in on this PC, for tests only
PORT = 8647
DATA_DIR = os.path.join(os.path.expanduser("~"), "astra-data")
LOG_FILE = os.path.join(DATA_DIR, "binance-live-orders.jsonl")
BOOK_FILE = os.path.join(DATA_DIR, "binance-live-book.json")
KEY_FILE = os.path.join(DATA_DIR, "binance-live-key.dat")          # the trading key, locked to this Windows user (DPAPI)
ALLOWED_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")
SYMBOL_RE = re.compile(r"^[A-Z0-9]{2,16}USDT$")
MAX_USDT = 1000.0
HARD_MAX_USDT = 100000.0
MAX_WRONG_CODES = 5

BASE = LIVE_BASE
STARTED_AT = int(time.time() * 1000)
_key = None              # {"key": ..., "secret": ...}; remembered in KEY_FILE, encrypted for this Windows user
_code = ""               # the session code shown in this window
_wrong = 0
_locked = False
_offset = 0
_offset_at = 0
_status = {"linked": False, "message": "No trading key yet."}
_order_lock = threading.Lock()
_book_lock = threading.Lock()
_last_order = 0.0
_rules = {}


class BinanceError(Exception):
    def __init__(self, code, message, http=0):
        super().__init__(message)
        self.code, self.message, self.http = code, message, http


def _known_base(b):
    return b == LIVE_BASE or bool(LOCAL_BASE.match(b))


# ---------------------------------------------------------------- talking to Binance
def _call(method, path, params=None, signed=False, timeout=15):
    if not _known_base(BASE):                                    # belt and braces: only Binance itself (or a test stand-in)
        raise BinanceError("bad_base", "Refused: unknown exchange address.")
    params = {k: v for k, v in (params or {}).items() if v is not None}
    headers = {"User-Agent": "astra-binance-live/1"}
    if signed:
        if not _key:
            raise BinanceError("no_key", "No trading key is loaded.")
        _sync_clock()
        params["timestamp"] = int(time.time() * 1000) + _offset
        params["recvWindow"] = 10000
        qs = urllib.parse.urlencode(params)
        qs += "&signature=" + hmac.new(_key["secret"].encode(), qs.encode(), hashlib.sha256).hexdigest()
        headers["X-MBX-APIKEY"] = _key["key"]
    else:
        qs = urllib.parse.urlencode(params)
    data = None
    url = BASE + path
    if method == "GET" or method == "DELETE":
        url += ("?" + qs if qs else "")
    else:
        data = qs.encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read().decode("utf-8"))
        except (ValueError, AttributeError):
            raise BinanceError(e.code, "Binance answered %s" % e.code, e.code)
        raise BinanceError(j.get("code", e.code), j.get("msg", str(e)), e.code)
    except urllib.error.URLError as e:
        raise BinanceError("offline", "Binance could not be reached (%s)" % getattr(e, "reason", e))


def _sync_clock():
    global _offset, _offset_at
    if time.time() - _offset_at < 600:
        return
    try:
        t0 = time.time() * 1000
        j = _call("GET", "/api/v3/time")
        _offset = int(j["serverTime"] - (t0 + time.time() * 1000) / 2)
        _offset_at = time.time()
    except Exception:
        pass


def _explain(e):
    c = getattr(e, "code", None)
    if c in (-2015, -2014, -1022):
        return "Binance refused the key (wrong key, wrong IP, or Spot trading not enabled for it)."
    if c == -1021:
        return "This PC's clock is too far from Binance's. Set Windows to set the time automatically."
    if c == -2010:
        return "Binance refused the order: " + getattr(e, "message", "")
    return getattr(e, "message", str(e))


# ---------------------------------------------------------------- pair rules and rounding
def rules(symbol):
    hit = _rules.get(symbol)
    if hit and time.time() - hit["t"] < 3600:
        return hit
    try:
        j = _call("GET", "/api/v3/exchangeInfo", {"symbol": symbol})
    except BinanceError as e:
        if e.http == 400:
            raise BinanceError("no_pair", "Binance does not list %s." % symbol)
        raise
    s = (j.get("symbols") or [None])[0]
    if not s or s.get("symbol") != symbol:
        raise BinanceError("no_pair", "Binance does not list %s." % symbol)
    f = {x["filterType"]: x for x in s.get("filters", [])}
    num = lambda v: float(v) if v not in (None, "") else 0.0
    lot, pf = f.get("LOT_SIZE", {}), f.get("PRICE_FILTER", {})
    nt = f.get("NOTIONAL") or f.get("MIN_NOTIONAL") or {}
    r = {"t": time.time(), "symbol": symbol, "base": s.get("baseAsset", ""), "status": s.get("status", ""),
         "step": num(lot.get("stepSize")), "minQty": num(lot.get("minQty")), "tick": num(pf.get("tickSize")),
         "minNotional": num(nt.get("minNotional")), "oco": bool(s.get("ocoAllowed", True))}
    _rules[symbol] = r
    return r


def _dec(step):
    return max(0, min(12, int(round(-math.log10(step))))) if step > 0 else 8


def floor_to(v, step):
    if step <= 0:
        return v
    return round(math.floor(v / step + 1e-9) * step, _dec(step))


def round_to(v, step):
    if step <= 0:
        return v
    return round(round(v / step) * step, _dec(step))


def fmt(v, step):
    return ("%." + str(_dec(step)) + "f") % v


def price_now(symbol):
    return float(_call("GET", "/api/v3/ticker/price", {"symbol": symbol})["price"])


# ---------------------------------------------------------------- the key, remembered for this Windows user only
_ENTROPY = b"ASTRA binance live key v1"


def _dpapi(data, protect):
    """Windows' CryptProtectData / CryptUnprotectData: what it locks, only this Windows user on this
    PC can open. Raises OSError off Windows or when the data was locked by someone else."""
    if os.name != "nt":
        raise OSError("not Windows")
    import ctypes
    from ctypes import wintypes

    class BLOB(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    def blob(b):
        buf = ctypes.create_string_buffer(b, len(b))
        return BLOB(len(b), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), buf

    src, keep1 = blob(data)
    ent, keep2 = blob(_ENTROPY)
    out = BLOB()
    fn = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not fn(ctypes.byref(src), None, ctypes.byref(ent), None, None, 0x1, ctypes.byref(out)):   # 0x1: never show a prompt
        raise OSError("Windows could not %s the key" % ("lock" if protect else "open"))
    try:
        return ctypes.string_at(out.pbData, out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(out.pbData)


def _load_saved_key():
    try:
        with open(KEY_FILE, "r", encoding="utf-8") as fh:
            j = json.load(fh)
        raw = _dpapi(base64.b64decode(j["blob"]), False)
        k = json.loads(raw.decode("utf-8"))
        return {"key": k["key"], "secret": k["secret"]} if k.get("key") and k.get("secret") else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _save_key(key):
    try:
        blob = _dpapi(json.dumps({"key": key["key"], "secret": key["secret"]}).encode("utf-8"), True)
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(KEY_FILE, "w", encoding="utf-8") as fh:
            json.dump({"what": "Binance LIVE trading key, encrypted for this Windows user (DPAPI)",
                       "savedAt": int(time.time() * 1000), "blob": base64.b64encode(blob).decode("ascii")}, fh)
        return True
    except OSError as e:
        print("  Could not remember the key (%s); it works for this window only." % e)
        return False


# ---------------------------------------------------------------- the key and its permissions
def check_key():
    """The key must trade Spot and must NOT be able to withdraw or transfer money."""
    global _status
    if not _key:
        _status = {"linked": False, "message": "No trading key yet: type it in the link's window."}
        return _status
    try:
        rs = _call("GET", "/sapi/v1/account/apiRestrictions", signed=True)
        perm = {"trading": bool(rs.get("enableSpotAndMarginTrading")), "withdrawals": bool(rs.get("enableWithdrawals")),
                "internalTransfer": bool(rs.get("enableInternalTransfer")), "universalTransfer": bool(rs.get("permitsUniversalTransfer")),
                "ipRestrict": bool(rs.get("ipRestrict"))}
        if perm["withdrawals"] or perm["internalTransfer"] or perm["universalTransfer"]:
            _status = {"linked": False, "perm": perm, "message": "Refused: this key can withdraw or transfer money. Make a key with ONLY 'Enable Spot & Margin Trading' ticked (and reading), then start this window again."}
            return _status
        if not perm["trading"]:
            _status = {"linked": False, "perm": perm, "message": "This key cannot trade Spot. On Binance, tick 'Enable Spot & Margin Trading' for it (nothing else), then start this window again."}
            return _status
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        _status = {"linked": True, "canTrade": bool(a.get("canTrade")), "perm": perm, "message": ""}
    except BinanceError as e:
        _status = {"linked": False, "message": _explain(e)}
    return _status


def balances():
    a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
    rows = []
    for b in a.get("balances", []):
        free, locked = float(b.get("free", 0)), float(b.get("locked", 0))
        if free + locked > 0:
            rows.append({"asset": b["asset"], "free": free, "locked": locked, "total": free + locked})
    return {"asof": int(time.time() * 1000), "rows": rows, "canTrade": bool(a.get("canTrade")), "commission": a.get("commissionRates") or {}}


def open_orders():
    return {"asof": int(time.time() * 1000), "rows": _call("GET", "/api/v3/openOrders", signed=True)}


# ---------------------------------------------------------------- the book: what this link opened, and how it ended
def _load_book():
    try:
        with open(BOOK_FILE, "r", encoding="utf-8") as f:
            b = json.load(f)
        if isinstance(b, dict):
            b.setdefault("open", [])
            b.setdefault("closed", [])
            return b
    except (OSError, ValueError):
        pass
    return {"open": [], "closed": []}


def _save_book(b):
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        b["closed"] = b["closed"][-500:]
        tmp = BOOK_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(b, f)
        os.replace(tmp, BOOK_FILE)
    except OSError:
        pass


def _book_open(entry):
    with _book_lock:
        b = _load_book()
        b["open"].append(entry)
        _save_book(b)


def _book_close(match, proceeds, by, sold=None):
    """Move the matching open position to closed, with its result in USDT (before the sell fee)."""
    with _book_lock:
        b = _load_book()
        for p in list(b["open"]):
            if match(p):
                b["open"].remove(p)
                p.update({"closedAt": int(time.time() * 1000), "proceeds": proceeds, "by": by,
                          "exitPrice": None if not proceeds or not (sold or p.get("qty")) else proceeds / (sold or p["qty"]),
                          "net": None if proceeds is None else round(proceeds - p.get("cost", 0), 8)})
                b["closed"].append(p)
        _save_book(b)


def reconcile():
    """Positions whose stop or target filled on Binance are moved to closed, with what the sale brought."""
    with _book_lock:
        b = _load_book()
        changed = False
        for p in list(b["open"]):
            lid = p.get("listId")
            if lid is None:
                continue
            try:
                lst = _call("GET", "/api/v3/orderList", {"orderListId": lid}, signed=True)
            except BinanceError:
                continue
            if lst.get("listOrderStatus") != "ALL_DONE":
                continue
            proceeds, by = None, "outside"
            for o in lst.get("orders", []):
                try:
                    x = _call("GET", "/api/v3/order", {"symbol": p["symbol"], "orderId": o.get("orderId")}, signed=True)
                except BinanceError:
                    continue
                if x.get("status") == "FILLED":
                    q = float(x.get("cummulativeQuoteQty") or 0) or float(x.get("executedQty") or 0) * float(x.get("price") or 0)
                    proceeds, by = q, ("target" if x.get("type") == "LIMIT_MAKER" else "stop")
            b["open"].remove(p)
            p.update({"closedAt": int(time.time() * 1000), "proceeds": proceeds, "by": by,
                      "exitPrice": None if not proceeds or not p.get("qty") else proceeds / p["qty"],
                      "net": None if proceeds is None else round(proceeds - p.get("cost", 0), 8)})
            b["closed"].append(p)
            changed = True
        if changed:
            _save_book(b)
        return b


def book_view():
    b = reconcile()
    day = time.strftime("%Y-%m-%d")
    today = [c for c in b["closed"] if c.get("net") is not None and time.strftime("%Y-%m-%d", time.localtime(c.get("closedAt", 0) / 1000)) == day]
    px = {}
    for s_ in {p_["symbol"] for p_ in b["open"]}:
        try:
            px[s_] = price_now(s_)
        except BinanceError:
            pass
    return {"asof": int(time.time() * 1000), "open": b["open"], "closed": b["closed"][-100:], "prices": px,
            "todayNet": round(sum(c["net"] for c in today), 8), "totalNet": round(sum(c["net"] for c in b["closed"] if c.get("net") is not None), 8)}


# ---------------------------------------------------------------- trading (real money)
def _log(kind, req, res):
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps({"at": int(time.time() * 1000), "kind": kind, "request": req, "answer": res}) + "\n")
    except Exception:
        pass


def _check_code(body):
    global _wrong, _locked
    if _locked:
        raise BinanceError("locked", "Trading is locked after %d wrong session codes. Restart the live link window." % MAX_WRONG_CODES)
    c = str(body.get("code", ""))
    if not _code or not hmac.compare_digest(c, _code):
        _wrong += 1
        if _wrong >= MAX_WRONG_CODES:
            _locked = True
            print("  TRADING LOCKED: %d wrong session codes. Restart this window to trade again." % _wrong)
        raise BinanceError("bad_code", "Wrong session code (%d of %d tries used)." % (_wrong, MAX_WRONG_CODES))
    _wrong = 0


def _pace():
    global _last_order
    wait = 1.0 - (time.time() - _last_order)
    if wait > 0:
        time.sleep(wait)
    _last_order = time.time()


def _client_id(body, kind):
    """astra-<bot>-<kind>-<random>, at most 36 characters, so each order shows which bot it came from."""
    t = re.sub(r"[^A-Za-z0-9_]", "", str(body.get("tag") or ""))[:12]
    return ("astra-" + (t + "-" if t else "") + kind + "-" + secrets.token_hex(5))[:36]


def _bot_of(body):
    """the full bot id (the order ids only have room for 12 characters of it)"""
    return re.sub(r"[^A-Za-z0-9_.:-]", "", str(body.get("bot") or body.get("tag") or ""))[:48]


def place_buy(body):
    """Market BUY for an amount of USDT, then one OCO sell that holds the stop and the target.
    If Binance refuses the OCO, the coins are sold straight back: no real position without its stop."""
    _check_code(body)
    sym = str(body.get("symbol", "")).upper()
    if not SYMBOL_RE.match(sym):
        raise BinanceError("bad_symbol", "Only USDT pairs can be traded here.")
    if str(body.get("side", "BUY")).upper() != "BUY":
        raise BinanceError("buy_only", "Spot buys only: Binance Spot cannot sell a coin you don't hold. Use Close to sell what you hold.")
    try:
        usdt = float(body.get("usdt"))
        stop = float(body.get("stop"))
        target = float(body.get("target"))
    except (TypeError, ValueError):
        raise BinanceError("bad_numbers", "An amount, a stop and a target are all needed, as numbers.")
    if not (usdt > 0 and math.isfinite(usdt)):
        raise BinanceError("bad_amount", "The amount must be above zero.")
    if usdt > MAX_USDT:
        raise BinanceError("over_ceiling", "%.2f USDT is over this link's backstop of %.2f USDT per order (START-BINANCE-LIVE.bat --max-usdt)." % (usdt, MAX_USDT))
    r = rules(sym)
    if r["status"] != "TRADING":
        raise BinanceError("not_trading", "%s is not trading on Binance right now (%s)." % (sym, r["status"]))
    if r["minNotional"] and usdt < r["minNotional"]:
        raise BinanceError("under_min", "Binance needs at least %.2f USDT for an order on %s." % (r["minNotional"], sym))
    px = price_now(sym)
    if not (0 < stop < px * 0.999 and stop > px * 0.5):
        raise BinanceError("bad_stop", "The stop must be below the price (%s) and within 50%% of it." % fmt(px, r["tick"]))
    if not (px * 1.001 < target < px * 3):
        raise BinanceError("bad_target", "The target must be above the price (%s)." % fmt(px, r["tick"]))
    stop_r, target_r = round_to(stop, r["tick"]), round_to(target, r["tick"])
    limit_r = round_to(stop_r * 0.995, r["tick"])                     # the stop-limit's limit, a little lower so it fills
    with _order_lock:
        _pace()
        tag = _client_id(body, "b")
        req = {"symbol": sym, "side": "BUY", "type": "MARKET", "quoteOrderQty": ("%.8f" % usdt).rstrip("0").rstrip("."), "newClientOrderId": tag, "newOrderRespType": "FULL"}
        try:
            buy = _call("POST", "/api/v3/order", req, signed=True)
        except BinanceError as e:
            _log("buy-refused", req, {"code": e.code, "msg": e.message})
            raise
        _log("buy", req, buy)
        got = float(buy.get("executedQty") or 0)
        fee_base = sum(float(f.get("commission") or 0) for f in buy.get("fills", []) if f.get("commissionAsset") == r["base"])
        spent = float(buy.get("cummulativeQuoteQty") or 0)
        avg = spent / got if got > 0 else px
        qty = floor_to(max(0.0, got - fee_base), r["step"])
        out = {"ok": True, "symbol": sym, "orderId": buy.get("orderId"), "clientOrderId": tag, "status": buy.get("status"),
               "qty": got, "spent": spent, "avgPrice": avg, "protected": False}
        why = ""
        if qty < r["minQty"] or qty <= 0:
            why = "the amount bought is too small for Binance to hold a stop order on it"
        else:
            oco = {"symbol": sym, "side": "SELL", "quantity": fmt(qty, r["step"]),
                   "aboveType": "LIMIT_MAKER", "abovePrice": fmt(target_r, r["tick"]),
                   "belowType": "STOP_LOSS_LIMIT", "belowStopPrice": fmt(stop_r, r["tick"]), "belowPrice": fmt(limit_r, r["tick"]),
                   "belowTimeInForce": "GTC", "listClientOrderId": tag[:32] + "-oco"}
            try:
                prot = _call("POST", "/api/v3/orderList/oco", oco, signed=True)
                _log("protect", oco, prot)
                out.update({"protected": True, "orderListId": prot.get("orderListId"), "stop": stop_r, "target": target_r, "protectedQty": qty})
                _book_open({"tag": tag, "bot": _bot_of(body), "symbol": sym,
                            "listId": prot.get("orderListId"), "qty": qty, "cost": spent,
                            "avgPrice": avg, "stop": stop_r, "target": target_r, "stop0": stop_r, "target0": target_r, "openedAt": int(time.time() * 1000)})
                return out
            except BinanceError as e:
                _log("protect-refused", oco, {"code": e.code, "msg": e.message})
                why = "Binance refused the stop and target: " + _explain(e).rstrip(".")
        # no protection: sell it straight back
        out["protectWhy"] = why
        try:
            a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
            free = next((float(b.get("free", 0)) for b in a.get("balances", []) if b.get("asset") == r["base"]), 0.0)
            q2 = floor_to(min(got, free), r["step"])
            if q2 >= r["minQty"] and q2 > 0 and (not r["minNotional"] or q2 * px >= r["minNotional"]):
                req2 = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(q2, r["step"]), "newClientOrderId": _client_id(body, "u"), "newOrderRespType": "FULL"}
                back = _call("POST", "/api/v3/order", req2, signed=True)
                _log("unwind", req2, back)
                out.update({"unwound": True, "soldBack": float(back.get("executedQty") or 0), "gotBack": float(back.get("cummulativeQuoteQty") or 0)})
            else:
                out["unwound"] = False
                out["protectWhy"] += "; what was bought is too small to sell back, so it stays in your Binance account"
        except BinanceError as e:
            _log("unwind-refused", {"symbol": sym}, {"code": e.code, "msg": e.message})
            out["unwound"] = False
            out["protectWhy"] += "; selling it back failed too (" + _explain(e).rstrip(".") + "): close it on Binance"
        return out


def move_protection(body):
    """Move a position's stop (and target): cancel its OCO and place a new one at the new levels.
    If the new one is refused, the old levels are put back; if even that fails, the coins are sold,
    so a real position is never left without a stop."""
    _check_code(body)
    sym = str(body.get("symbol", "")).upper()
    if not SYMBOL_RE.match(sym):
        raise BinanceError("bad_symbol", "Only USDT pairs here.")
    try:
        list_id = int(body.get("orderListId"))
        stop = float(body.get("stop"))
        target = float(body.get("target"))
    except (TypeError, ValueError):
        raise BinanceError("bad_numbers", "The protection's id, a stop and a target are needed.")
    with _book_lock:
        pos = next((p for p in _load_book()["open"] if p.get("listId") == list_id and p.get("symbol") == sym), None)
    if not pos:
        raise BinanceError("unknown_position", "That position is not in this link's book (it may have closed).")
    r = rules(sym)
    px = price_now(sym)
    if not (0 < stop < px * 0.999):
        raise BinanceError("stop_above_price", "The new stop (%s) must be below the price (%s); close the position instead." % (fmt(stop, r["tick"]), fmt(px, r["tick"])))
    if not (target > px * 1.001):
        raise BinanceError("bad_target", "The target must stay above the price (%s)." % fmt(px, r["tick"]))
    stop_r, target_r = round_to(stop, r["tick"]), round_to(target, r["tick"])
    with _order_lock:
        _pace()
        lst = _call("GET", "/api/v3/orderList", {"orderListId": list_id}, signed=True)
        if lst.get("listOrderStatus") == "ALL_DONE":
            reconcile()
            return {"ok": True, "symbol": sym, "already": True, "message": "Already closed on Binance by its stop or target."}
        c = _call("DELETE", "/api/v3/orderList", {"symbol": sym, "orderListId": list_id}, signed=True)
        _log("move-cancel", {"symbol": sym, "orderListId": list_id}, c)
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        free = next((float(b.get("free", 0)) for b in a.get("balances", []) if b.get("asset") == r["base"]), 0.0)
        qty = floor_to(min(pos["qty"], free), r["step"])

        def oco(st, tg):
            q = {"symbol": sym, "side": "SELL", "quantity": fmt(qty, r["step"]),
                 "aboveType": "LIMIT_MAKER", "abovePrice": fmt(tg, r["tick"]),
                 "belowType": "STOP_LOSS_LIMIT", "belowStopPrice": fmt(st, r["tick"]), "belowPrice": fmt(round_to(st * 0.995, r["tick"]), r["tick"]),
                 "belowTimeInForce": "GTC", "listClientOrderId": _client_id(body, "m")}
            res = _call("POST", "/api/v3/orderList/oco", q, signed=True)
            _log("move-protect", q, res)
            return res

        def keep(new_list, st, tg, moved):
            with _book_lock:
                b = _load_book()
                for p in b["open"]:
                    if p.get("listId") == list_id and p.get("symbol") == sym:
                        p.update({"listId": new_list, "stop": st, "target": tg, "qty": qty})
                        if moved:
                            p["moves"] = p.get("moves", 0) + 1
                _save_book(b)

        try:
            res = oco(stop_r, target_r)
            keep(res.get("orderListId"), stop_r, target_r, True)
            return {"ok": True, "symbol": sym, "orderListId": res.get("orderListId"), "stop": stop_r, "target": target_r, "qty": qty}
        except BinanceError as e:
            _log("move-refused", {"symbol": sym, "stop": stop_r, "target": target_r}, {"code": e.code, "msg": e.message})
            why = _explain(e)
        try:                                                         # put the old levels back
            res = oco(pos["stop"], pos["target"])
            keep(res.get("orderListId"), pos["stop"], pos["target"], False)
            return {"ok": False, "error": "move_refused", "message": "Binance refused the new stop (" + why.rstrip(".") + "); the old stop and target are back in place.",
                    "orderListId": res.get("orderListId"), "stop": pos["stop"], "target": pos["target"]}
        except BinanceError as e2:
            _log("restore-refused", {"symbol": sym}, {"code": e2.code, "msg": e2.message})
        sell = None
        try:                                                         # no stop possible: sell it
            req = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(qty, r["step"]), "newClientOrderId": _client_id(body, "u"), "newOrderRespType": "FULL"}
            sell = _call("POST", "/api/v3/order", req, signed=True)
            _log("unwind", req, sell)
        except BinanceError as e3:
            _log("unwind-refused", {"symbol": sym}, {"code": e3.code, "msg": e3.message})
        got = float(sell.get("cummulativeQuoteQty") or 0) if sell else None
        _book_close(lambda p: p.get("listId") == list_id, got, "closed" if sell else "unprotected")
        return {"ok": False, "error": "move_refused", "sold": bool(sell), "got": got,
                "message": "Binance refused the new stop and the old one: " + ("the coins were sold at the market." if sell else "selling failed too, so the coins are in your account WITHOUT a stop. Close them on Binance.")}


def close_position(body):
    """Close ONE position this link opened: if its stop or target already filled, sell nothing;
    otherwise cancel only its own OCO and sell only the quantity it bought."""
    _check_code(body)
    sym = str(body.get("symbol", "")).upper()
    if not SYMBOL_RE.match(sym):
        raise BinanceError("bad_symbol", "Only USDT pairs can be closed here.")
    try:
        qty_in = float(body.get("qty"))
        list_id = int(body.get("orderListId")) if body.get("orderListId") not in (None, "") else None
    except (TypeError, ValueError):
        raise BinanceError("bad_numbers", "A quantity (and the protection's id) are needed.")
    if not (qty_in > 0 and math.isfinite(qty_in)):
        raise BinanceError("bad_numbers", "The quantity must be above zero.")
    r = rules(sym)
    with _order_lock:
        _pace()
        if list_id is not None:
            lst = _call("GET", "/api/v3/orderList", {"orderListId": list_id}, signed=True)
            legs = []
            for o in lst.get("orders", []):
                try:
                    legs.append(_call("GET", "/api/v3/order", {"symbol": sym, "orderId": o.get("orderId")}, signed=True))
                except BinanceError:
                    pass
            done = [x for x in legs if x.get("status") == "FILLED"]
            if done:
                reconcile()
                d = done[0]
                by = "target" if d.get("type") == "LIMIT_MAKER" else "stop"
                return {"ok": True, "symbol": sym, "sold": 0, "already": True, "by": by, "message": "Already closed on Binance by its %s." % by}
            if lst.get("listOrderStatus") != "ALL_DONE":
                try:
                    c = _call("DELETE", "/api/v3/orderList", {"symbol": sym, "orderListId": list_id}, signed=True)
                    _log("cancel-protection", {"symbol": sym, "orderListId": list_id}, c)
                except BinanceError as e:
                    if e.code != -2011:
                        _log("cancel-refused", {"symbol": sym, "orderListId": list_id}, {"code": e.code, "msg": e.message})
                        raise
        # never more than this link's book holds for that position: the rest of the coin is yours
        held = None
        if list_id is not None:
            with _book_lock:
                bp = next((x for x in _load_book()["open"] if x.get("listId") == list_id), None)
            if bp is not None:
                held = float(bp.get("qty") or 0)
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        free = next((float(b.get("free", 0)) for b in a.get("balances", []) if b.get("asset") == r["base"]), 0.0)
        qty = floor_to(min(qty_in, free, held if held is not None else qty_in), r["step"])
        px = price_now(sym)
        if qty < r["minQty"] or qty <= 0 or (r["minNotional"] and qty * px < r["minNotional"]):
            if list_id is not None:
                _book_close(lambda p: p.get("listId") == list_id, None, "nothing-left")
            return {"ok": True, "symbol": sym, "sold": 0, "message": "Nothing left of this position to sell."}
        req = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(qty, r["step"]), "newClientOrderId": _client_id(body, "x"), "newOrderRespType": "FULL"}
        try:
            sell = _call("POST", "/api/v3/order", req, signed=True)
        except BinanceError as e:
            _log("close-refused", req, {"code": e.code, "msg": e.message})
            raise
        _log("close-position", req, sell)
        got = float(sell.get("cummulativeQuoteQty") or 0)
        if list_id is not None:
            _book_close(lambda p: p.get("listId") == list_id, got, "closed", float(sell.get("executedQty") or 0))
        return {"ok": True, "symbol": sym, "sold": float(sell.get("executedQty") or 0), "got": got, "orderId": sell.get("orderId")}


def close_pair(body):
    """Cancel the pair's open orders, then sell what is free of the coin at market."""
    _check_code(body)
    sym = str(body.get("symbol", "")).upper()
    if not SYMBOL_RE.match(sym):
        raise BinanceError("bad_symbol", "Only USDT pairs can be closed here.")
    r = rules(sym)
    with _order_lock:
        _pace()
        cancelled = []
        try:
            cancelled = _call("DELETE", "/api/v3/openOrders", {"symbol": sym}, signed=True)
            _log("cancel-all", {"symbol": sym}, cancelled)
        except BinanceError as e:
            if e.code != -2011:                                       # -2011: nothing open to cancel
                _log("cancel-refused", {"symbol": sym}, {"code": e.code, "msg": e.message})
                raise
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        free = next((float(b.get("free", 0)) for b in a.get("balances", []) if b.get("asset") == r["base"]), 0.0)
        qty = floor_to(free, r["step"])
        px = price_now(sym)
        if qty < r["minQty"] or qty <= 0 or (r["minNotional"] and qty * px < r["minNotional"]):
            _book_close(lambda p: p.get("symbol") == sym, None, "nothing-left")
            return {"ok": True, "symbol": sym, "cancelled": len(cancelled) if isinstance(cancelled, list) else 0, "sold": 0,
                    "message": "Nothing to sell: %s %s left is under Binance's smallest order." % (("%.8f" % free).rstrip("0").rstrip(".") or "0", r["base"])}
        req = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(qty, r["step"]), "newClientOrderId": "astra-close-" + secrets.token_hex(5), "newOrderRespType": "FULL"}
        try:
            sell = _call("POST", "/api/v3/order", req, signed=True)
        except BinanceError as e:
            _log("close-refused", req, {"code": e.code, "msg": e.message})
            raise
        _log("close", req, sell)
        got = float(sell.get("cummulativeQuoteQty") or 0)
        sold = float(sell.get("executedQty") or 0)
        # the sale is shared out over this link's open positions on the pair, by quantity
        with _book_lock:
            b = _load_book()
            mine = [p for p in b["open"] if p.get("symbol") == sym]
            tot = sum(p.get("qty", 0) for p in mine) or 1
        for p in mine:
            share = got * min(1.0, p.get("qty", 0) / tot) if sold > 0 else None
            _book_close(lambda x, t=p.get("tag"): x.get("tag") == t, share, "closed")
        return {"ok": True, "symbol": sym, "cancelled": len(cancelled) if isinstance(cancelled, list) else 0,
                "sold": sold, "got": got, "orderId": sell.get("orderId")}


# ---------------------------------------------------------------- the local server
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt_, *args):
        pass

    def _origin_ok(self):
        o = self.headers.get("Origin")
        return o is None or bool(ALLOWED_ORIGIN.match(o))

    def _send(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        o = self.headers.get("Origin")
        if o and ALLOWED_ORIGIN.match(o):
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        if not self._origin_ok():
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(204)
        o = self.headers.get("Origin")
        if o:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _guard(self, e):
        if isinstance(e, BinanceError):
            st = 403 if e.code in ("bad_code", "locked") else 400 if isinstance(e.code, str) else 502
            return self._send({"error": e.code, "message": _explain(e)}, st)
        return self._send({"error": "internal", "message": str(e)}, 500)

    def do_GET(self):
        if not self._origin_ok():
            return self._send({"error": "forbidden_origin", "message": "Only ASTRA's own pages may use this link."}, 403)
        u = urlparse(self.path)
        q = parse_qs(u.query)
        try:
            if u.path == "/health":
                st = check_key() if q.get("recheck", [""])[0] == "1" or not _status.get("linked") else _status
                return self._send({"ok": True, "venue": "binance", "testnet": False, "live": True, "trading": True, "readOnly": False,
                                   "linked": bool(st.get("linked")), "canTrade": bool(st.get("canTrade")), "message": st.get("message", ""),
                                   "ipLocked": bool((st.get("perm") or {}).get("ipRestrict")),
                                   "locked": _locked, "wrongCodes": _wrong, "maxUsdt": MAX_USDT, "stand_in": BASE != LIVE_BASE,
                                   "startedAt": STARTED_AT, "pid": os.getpid()})
            if not _status.get("linked"):
                return self._send({"error": "no_key", "message": _status.get("message", "")}, 409)
            if u.path == "/balances":
                return self._send(balances())
            if u.path == "/orders":
                return self._send(open_orders())
            if u.path == "/book":
                return self._send(book_view())
            if u.path == "/rules":
                s = q.get("symbol", [""])[0].upper()
                if not SYMBOL_RE.match(s):
                    return self._send({"error": "bad_symbol"}, 400)
                r = dict(rules(s))
                r["price"] = price_now(s)
                return self._send(r)
            return self._send({"error": "not_found"}, 404)
        except Exception as e:
            return self._guard(e)

    def do_POST(self):
        if not self._origin_ok():
            return self._send({"error": "forbidden_origin", "message": "Only ASTRA's own pages may use this link."}, 403)
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            return self._send({"error": "bad_request", "message": "JSON only."}, 415)
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 4096:
            return self._send({"error": "bad_request", "message": "Empty or too large."}, 400)
        try:
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self._send({"error": "bad_request", "message": "Not valid JSON."}, 400)
        if not _status.get("linked"):
            return self._send({"error": "no_key", "message": _status.get("message", "")}, 409)
        path = urlparse(self.path).path
        try:
            if path == "/order":
                return self._send(place_buy(body))
            if path == "/protect":
                res = move_protection(body)
                return self._send(res, 200 if res.get("ok") else 409)
            if path == "/close-position":
                return self._send(close_position(body))
            if path == "/close":
                return self._send(close_pair(body))
            return self._send({"error": "not_found"}, 404)
        except Exception as e:
            return self._guard(e)

    def do_PUT(self):
        return self._send({"error": "not_allowed"}, 405)

    do_DELETE = do_PATCH = do_PUT


class _OneServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def _arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv and sys.argv.index(name) + 1 < len(sys.argv) else None


def main():
    global BASE, PORT, DATA_DIR, LOG_FILE, BOOK_FILE, KEY_FILE, MAX_USDT, _key, _code
    if _arg("--base"):                                   # tests only: a stand-in on this PC, never another exchange
        b = _arg("--base").rstrip("/")
        if not LOCAL_BASE.match(b):
            print("  --base must be a stand-in on this PC (http://127.0.0.1:port). Nothing was started.")
            return
        BASE = b
    if _arg("--data"):
        DATA_DIR = _arg("--data")
        LOG_FILE = os.path.join(DATA_DIR, "binance-live-orders.jsonl")
        BOOK_FILE = os.path.join(DATA_DIR, "binance-live-book.json")
        KEY_FILE = os.path.join(DATA_DIR, "binance-live-key.dat")
    if "--forget-key" in sys.argv:
        try:
            os.remove(KEY_FILE)
            print("\n  The remembered Binance trading key was deleted from this PC.")
        except OSError:
            print("\n  No Binance trading key was remembered on this PC.")
        return
    if _arg("--port"):
        PORT = int(_arg("--port"))
    if _arg("--max-usdt"):
        try:
            MAX_USDT = max(5.0, min(HARD_MAX_USDT, float(_arg("--max-usdt"))))
        except ValueError:
            pass
    try:
        srv = _OneServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("\n  ANOTHER BINANCE LIVE LINK IS ALREADY RUNNING ON THIS PC (port %d). Close it first." % PORT)
        return
    print("")
    print("  ASTRA BINANCE LIVE TRADING - REAL MONEY on your Binance Spot account")
    print("  ====================================================================")
    print("  Use a key with ONLY 'Enable Reading' and 'Enable Spot & Margin Trading' ticked.")
    print("  A key that can withdraw or transfer is refused. Lock it to your IP address on Binance.")
    print("")
    env_k, env_s = os.environ.get("ASTRA_BN_LIVE_KEY"), os.environ.get("ASTRA_BN_LIVE_SECRET")
    if env_k and env_s and BASE != LIVE_BASE:            # tests against the stand-in only
        _key = {"key": env_k.strip(), "secret": env_s.strip()}
    else:
        # the remembered key (a stand-in test only uses one from its own --data folder)
        can_keep = BASE == LIVE_BASE or bool(_arg("--data"))
        saved = _load_saved_key() if can_keep and "--new-key" not in sys.argv else None
        if saved:
            _key = saved
            st = check_key()                             # the same checks as a typed key, every start
            if st.get("linked"):
                print("  Using the Binance trading key remembered on this PC (encrypted for your Windows user).")
                print("  For another key: START-BINANCE-LIVE.bat --new-key   To delete it: START-BINANCE-LIVE.bat --forget-key")
            else:
                print("  The remembered Binance key was NOT used: %s" % st.get("message", ""))
                print("  Type a key (Spot trading ON, withdrawals OFF).")
                print("")
                _key = None
        if not _key:
            try:
                k = input("  Binance API key: ").strip()
                s = getpass.getpass("  Binance secret (hidden as you type, pasting works too): ").strip()
            except (EOFError, KeyboardInterrupt):
                k = s = ""
            if k and s:
                _key = {"key": k, "secret": s}
                if check_key().get("linked") and can_keep and _save_key(_key):
                    print("  Key accepted and remembered on this PC, encrypted for your Windows user: next time nothing needs typing.")
    st = check_key()
    _code = "%06d" % secrets.randbelow(1000000)
    print("")
    print("  Listening on http://127.0.0.1:%d%s" % (PORT, "  (STAND-IN, tests)" if BASE != LIVE_BASE else "  (REAL BINANCE)"))
    if st.get("linked"):
        print("  Key accepted. It can trade Spot and cannot withdraw or transfer.%s" % ("" if (st.get("perm") or {}).get("ipRestrict") else "  NOTE: it is not locked to an IP address."))
    else:
        print("  NOT LINKED: " + st.get("message", "") + "  Close this window and start it again to retry.")
    print("")
    print("  SESSION CODE:  %s   (type it into ASTRA's Binance live ticket; it changes every start)" % _code)
    print("  Backstop: %.2f USDT per order. Spot buys only, always with a stop and a target." % MAX_USDT)
    print("  Close this window to stop all Binance trading from ASTRA. The session code changes every start.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
