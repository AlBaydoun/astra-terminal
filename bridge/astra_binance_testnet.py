"""
ASTRA Binance TESTNET trading link - places orders on Binance's TEST exchange only.

Binance's Spot Testnet (https://testnet.binance.vision) is a copy of the exchange with play
money: its keys are made on that site, they cannot see or touch a real Binance account, and
nothing it fills is real. This link can trade there and NOWHERE ELSE: the address of the real
exchange is not in this file, and every order request checks that it is going to the testnet
(or, for tests, to a stand-in on this PC) before it leaves.

How it is kept under your control, the way MetaTrader trading is:
  - the testnet key is typed in THIS window the first time; once the testnet accepts it, it is
    remembered in your user folder (astra-data/binance-testnet-key.json, never inside the ASTRA
    folder, never sent to ASTRA) so later starts need nothing typed. It is a TESTNET key: it
    cannot reach a real Binance account. "--new-key" asks for a different one; a remembered key
    the testnet refuses (revoked, expired) is asked for again
  - it prints a six-digit session code; ASTRA must send that code with every order, and five
    wrong codes lock trading until you restart the window
  - spot BUY only, on USDT pairs, up to a ceiling per order (--max-usdt, 100 USDT by default),
    and every buy needs a stop below and a target above the price: right after the buy fills,
    the link protects the coins with one OCO sell order (target as a limit, stop as a
    stop-limit), so a position is never left open without its stop
  - "close" cancels that pair's open orders and sells the coins at market (your ticket); a bot's exit
    ("/close-position") cancels only its own OCO and sells only what that bot bought, or nothing if
    its stop or target already filled
  - every order and its answer goes to astra-data/binance-testnet-orders.jsonl (no key in it)

Run: START-BINANCE-TESTNET.bat (or python astra_binance_testnet.py). Port 8646.
Needs only Python 3 - nothing to install.
"""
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

TEST_BASE = "https://testnet.binance.vision"
LOCAL_BASE = re.compile(r"^http://(127\.0\.0\.1|localhost):\d{2,5}$")     # a stand-in on this PC, for tests only
PORT = 8646
DATA_DIR = os.path.join(os.path.expanduser("~"), "astra-data")
LOG_FILE = os.path.join(DATA_DIR, "binance-testnet-orders.jsonl")
KEY_FILE = os.path.join(DATA_DIR, "binance-testnet-key.json")     # the TESTNET key only (play money), remembered on this PC
ALLOWED_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")
SYMBOL_RE = re.compile(r"^[A-Z0-9]{2,16}USDT$")
MAX_USDT = 100.0
HARD_MAX_USDT = 10000.0
MAX_WRONG_CODES = 5

BASE = TEST_BASE
STARTED_AT = int(time.time() * 1000)
_key = None              # {"key": ..., "secret": ...}: also kept in KEY_FILE once the testnet accepts it
_code = ""               # the session code shown in this window
_wrong = 0
_locked = False
_offset = 0
_offset_at = 0
_status = {"linked": False, "message": "No testnet key yet."}
_order_lock = threading.Lock()
_last_order = 0.0
_rules = {}


class BinanceError(Exception):
    def __init__(self, code, message, http=0):
        super().__init__(message)
        self.code, self.message, self.http = code, message, http


def _is_test_base(b):
    return b == TEST_BASE or bool(LOCAL_BASE.match(b))


# ---------------------------------------------------------------- talking to the testnet
def _call(method, path, params=None, signed=False, timeout=15):
    if method != "GET" and not _is_test_base(BASE):         # belt and braces: orders only ever go to the testnet
        raise BinanceError("not_testnet", "Refused: this link only trades on Binance's testnet.")
    params = {k: v for k, v in (params or {}).items() if v is not None}
    headers = {"User-Agent": "astra-binance-testnet/1"}
    if signed:
        if not _key:
            raise BinanceError("no_key", "No testnet key is loaded.")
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
            raise BinanceError(e.code, "The testnet answered %s" % e.code, e.code)
        raise BinanceError(j.get("code", e.code), j.get("msg", str(e)), e.code)
    except urllib.error.URLError as e:
        raise BinanceError("offline", "The testnet could not be reached (%s)" % getattr(e, "reason", e))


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
        return "The testnet refused the key. Make it on testnet.binance.vision (a real Binance key does not work there)."
    if c == -1021:
        return "This PC's clock is too far from Binance's. Set Windows to set the time automatically."
    if c == -2010:
        return "The testnet refused the order: " + getattr(e, "message", "")
    return getattr(e, "message", str(e))


# ---------------------------------------------------------------- pair rules and rounding
def rules(symbol):
    hit = _rules.get(symbol)
    if hit and time.time() - hit["t"] < 3600:
        return hit
    j = _call("GET", "/api/v3/exchangeInfo", {"symbol": symbol})
    s = (j.get("symbols") or [None])[0]
    if not s or s.get("symbol") != symbol:
        raise BinanceError("no_pair", "The testnet does not list %s." % symbol)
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


# ---------------------------------------------------------------- reading
def _load_saved_key():
    try:
        with open(KEY_FILE, "r", encoding="utf-8") as fh:
            j = json.load(fh)
        k, s = str(j.get("key") or "").strip(), str(j.get("secret") or "").strip()
        return {"key": k, "secret": s} if k and s else None
    except (OSError, ValueError, AttributeError):
        return None


def _save_key(key):
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(KEY_FILE, "w", encoding="utf-8") as fh:
            json.dump({"key": key["key"], "secret": key["secret"], "what": "Binance SPOT TESTNET key (play money)",
                       "savedAt": int(time.time() * 1000)}, fh)
        try:
            os.chmod(KEY_FILE, 0o600)
        except OSError:
            pass
        return True
    except OSError as e:
        print("  Could not remember the key (%s); it works for this window only." % e)
        return False


def check_key():
    global _status
    if not _key:
        _status = {"linked": False, "message": "No testnet key yet: type it in the link's window."}
        return _status
    try:
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        _status = {"linked": True, "canTrade": bool(a.get("canTrade")), "message": ""}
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


# ---------------------------------------------------------------- trading (testnet only)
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
        raise BinanceError("locked", "Trading is locked after %d wrong session codes. Restart the testnet link window." % MAX_WRONG_CODES)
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


def place_buy(body):
    """Market BUY for an amount of USDT, then one OCO sell that holds the stop and the target."""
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
        raise BinanceError("over_ceiling", "%.2f USDT is over this link's ceiling of %.2f USDT per order." % (usdt, MAX_USDT))
    r = rules(sym)
    if r["status"] != "TRADING":
        raise BinanceError("not_trading", "%s is not trading on the testnet right now (%s)." % (sym, r["status"]))
    if r["minNotional"] and usdt < r["minNotional"]:
        raise BinanceError("under_min", "The testnet needs at least %.2f USDT for an order on %s." % (r["minNotional"], sym))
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
        if qty < r["minQty"] or qty <= 0:
            out["protectWhy"] = "The amount bought is too small for Binance to hold a stop order on it."
            return out
        oco = {"symbol": sym, "side": "SELL", "quantity": fmt(qty, r["step"]),
               "aboveType": "LIMIT_MAKER", "abovePrice": fmt(target_r, r["tick"]),
               "belowType": "STOP_LOSS_LIMIT", "belowStopPrice": fmt(stop_r, r["tick"]), "belowPrice": fmt(limit_r, r["tick"]),
               "belowTimeInForce": "GTC", "listClientOrderId": tag[:32] + "-oco"}
        try:
            prot = _call("POST", "/api/v3/orderList/oco", oco, signed=True)
            _log("protect", oco, prot)
            out.update({"protected": True, "orderListId": prot.get("orderListId"), "stop": stop_r, "target": target_r, "protectedQty": qty})
        except BinanceError as e:
            _log("protect-refused", oco, {"code": e.code, "msg": e.message})
            out["protectWhy"] = "The coins were bought, but the testnet refused the stop and target: " + _explain(e).rstrip(".") + ". Close it or set them on the testnet site."
        return out


def close_position(body):
    """Close ONE position a bot opened: if its stop or target already filled on the testnet, sell nothing;
    otherwise cancel only its own OCO and sell only the quantity it bought (never coins it did not buy)."""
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
                d = done[0]
                return {"ok": True, "symbol": sym, "sold": 0, "already": True, "by": "target" if d.get("type") == "LIMIT_MAKER" else "stop",
                        "message": "Already closed on the testnet by its %s." % ("target" if d.get("type") == "LIMIT_MAKER" else "stop")}
            if lst.get("listOrderStatus") != "ALL_DONE":
                try:
                    c = _call("DELETE", "/api/v3/orderList", {"symbol": sym, "orderListId": list_id}, signed=True)
                    _log("cancel-protection", {"symbol": sym, "orderListId": list_id}, c)
                except BinanceError as e:
                    if e.code != -2011:
                        _log("cancel-refused", {"symbol": sym, "orderListId": list_id}, {"code": e.code, "msg": e.message})
                        raise
        a = _call("GET", "/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        free = next((float(b.get("free", 0)) for b in a.get("balances", []) if b.get("asset") == r["base"]), 0.0)
        qty = floor_to(min(qty_in, free), r["step"])
        px = price_now(sym)
        if qty < r["minQty"] or qty <= 0 or (r["minNotional"] and qty * px < r["minNotional"]):
            return {"ok": True, "symbol": sym, "sold": 0, "message": "Nothing left of this position to sell."}
        req = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(qty, r["step"]), "newClientOrderId": _client_id(body, "x"), "newOrderRespType": "FULL"}
        try:
            sell = _call("POST", "/api/v3/order", req, signed=True)
        except BinanceError as e:
            _log("close-refused", req, {"code": e.code, "msg": e.message})
            raise
        _log("close-position", req, sell)
        return {"ok": True, "symbol": sym, "sold": float(sell.get("executedQty") or 0), "got": float(sell.get("cummulativeQuoteQty") or 0), "orderId": sell.get("orderId")}


def _client_id(body, kind):
    """astra-<bot>-<kind>-<random>, at most 36 characters, so each order shows which bot it came from."""
    t = re.sub(r"[^A-Za-z0-9_]", "", str(body.get("tag") or ""))[:12]
    return ("astra-" + (t + "-" if t else "") + kind + "-" + secrets.token_hex(5))[:36]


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
            return {"ok": True, "symbol": sym, "cancelled": len(cancelled) if isinstance(cancelled, list) else 0, "sold": 0,
                    "message": "Nothing to sell: %s %s left is under Binance's smallest order." % (("%.8f" % free).rstrip("0").rstrip(".") or "0", r["base"])}
        req = {"symbol": sym, "side": "SELL", "type": "MARKET", "quantity": fmt(qty, r["step"]), "newClientOrderId": "astra-close-" + secrets.token_hex(5), "newOrderRespType": "FULL"}
        try:
            sell = _call("POST", "/api/v3/order", req, signed=True)
        except BinanceError as e:
            _log("close-refused", req, {"code": e.code, "msg": e.message})
            raise
        _log("close", req, sell)
        return {"ok": True, "symbol": sym, "cancelled": len(cancelled) if isinstance(cancelled, list) else 0,
                "sold": float(sell.get("executedQty") or 0), "got": float(sell.get("cummulativeQuoteQty") or 0), "orderId": sell.get("orderId")}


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
                return self._send({"ok": True, "venue": "binance", "testnet": True, "trading": True, "readOnly": False,
                                   "linked": bool(st.get("linked")), "canTrade": bool(st.get("canTrade")), "message": st.get("message", ""),
                                   "locked": _locked, "wrongCodes": _wrong, "maxUsdt": MAX_USDT, "stand_in": BASE != TEST_BASE,
                                   "startedAt": STARTED_AT, "pid": os.getpid()})
            if not _status.get("linked"):
                return self._send({"error": "no_key", "message": _status.get("message", "")}, 409)
            if u.path == "/balances":
                return self._send(balances())
            if u.path == "/orders":
                return self._send(open_orders())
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
    global BASE, PORT, DATA_DIR, LOG_FILE, KEY_FILE, MAX_USDT, _key, _code
    if _arg("--base"):                                   # tests only: a stand-in on this PC, never another exchange
        b = _arg("--base").rstrip("/")
        if not LOCAL_BASE.match(b):
            print("  --base must be a stand-in on this PC (http://127.0.0.1:port). Nothing was started.")
            return
        BASE = b
    if _arg("--data"):
        DATA_DIR = _arg("--data")
        LOG_FILE = os.path.join(DATA_DIR, "binance-testnet-orders.jsonl")
        KEY_FILE = os.path.join(DATA_DIR, "binance-testnet-key.json")
    if _arg("--port"):
        PORT = int(_arg("--port"))
    if _arg("--max-usdt"):
        try:
            MAX_USDT = max(1.0, min(HARD_MAX_USDT, float(_arg("--max-usdt"))))
        except ValueError:
            pass
    try:
        srv = _OneServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("\n  ANOTHER TESTNET LINK IS ALREADY RUNNING ON THIS PC (port %d). Close it first." % PORT)
        return
    print("")
    print("  ASTRA BINANCE TESTNET TRADING - play money on Binance's test exchange only")
    print("  ==========================================================================")
    print("  Make a key on https://testnet.binance.vision (log in with GitHub, 'Generate HMAC_SHA256 Key').")
    print("  A real Binance key does NOT work here, and this link cannot reach the real exchange.")
    print("")
    env_k, env_s = os.environ.get("ASTRA_BN_TESTNET_KEY"), os.environ.get("ASTRA_BN_TESTNET_SECRET")
    if env_k and env_s and BASE != TEST_BASE:            # tests against the stand-in only
        _key = {"key": env_k.strip(), "secret": env_s.strip()}
    else:
        # the remembered key (a stand-in test only uses one from its own --data folder)
        can_keep = BASE == TEST_BASE or bool(_arg("--data"))
        saved = _load_saved_key() if can_keep and "--new-key" not in sys.argv else None
        if saved:
            _key = saved
            st = check_key()
            if st.get("linked"):
                print("  Using the testnet key remembered on this PC (%s)." % KEY_FILE)
                print("  For a different key, start it as: START-BINANCE-TESTNET.bat --new-key")
            else:
                print("  The remembered testnet key did not work: %s" % st.get("message", ""))
                print("  Type a new one (make it on testnet.binance.vision).")
                print("")
                _key = None
        if not _key:
            try:
                k = input("  Testnet API key: ").strip()
                s = getpass.getpass("  Testnet secret (hidden as you type, pasting works too): ").strip()
            except (EOFError, KeyboardInterrupt):
                k = s = ""
            if k and s:
                _key = {"key": k, "secret": s}
                if check_key().get("linked") and can_keep and _save_key(_key):
                    print("  Key accepted and remembered on this PC (%s): next time nothing needs typing." % KEY_FILE)
    st = check_key()
    _code = "%06d" % secrets.randbelow(1000000)
    print("")
    print("  Listening on http://127.0.0.1:%d%s" % (PORT, "  (STAND-IN, tests)" if BASE != TEST_BASE else "  (TESTNET)"))
    if st.get("linked"):
        print("  Key accepted by the testnet. Trading %s." % ("allowed" if st.get("canTrade") else "NOT allowed for this key"))
    else:
        print("  NOT LINKED: " + st.get("message", "") + "  Close this window and start it again to retry.")
    print("")
    print("  SESSION CODE:  %s   (type it into ASTRA's testnet ticket; it changes every start)" % _code)
    print("  Ceiling: %.2f USDT per order. Spot buys only, always with a stop and a target." % MAX_USDT)
    print("  Close this window to stop. The testnet key stays remembered for next time (--new-key to change it).")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
