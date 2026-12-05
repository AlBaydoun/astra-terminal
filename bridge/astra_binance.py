"""
ASTRA Binance link - shows your Binance account inside ASTRA. READ ONLY.

What it does: asks Binance for your balances, your open orders and your filled
trades, and hands them to ASTRA on your own PC only (127.0.0.1:8645).

What it cannot do: place, change or cancel an order, or move money. There is no
code for it in this file. It sends only GET requests to Binance, and it refuses
every POST from ASTRA. If the key you give it allows withdrawals, it refuses to
use that key at all.

Setup once (START-BINANCE-LINK.bat does this for you the first time):
    python astra_binance.py --setup
It asks for the API key and its secret in this window, checks them with Binance,
and keeps them in your user folder (astra-data), never inside the ASTRA folder,
so they can never end up on GitHub.

Make the key on binance.com -> Account -> API Management:
    - tick only "Enable Reading"          (no trading needed for this step)
    - leave "Enable Withdrawals" OFF       (the link refuses a key that has it)
    - restrict it to your own IP address  (recommended)

Endpoints (localhost only, ASTRA's own pages only):
    /health      is the link up, is a key loaded, what the key may do
    /balances    coins you hold, valued in USDT from Binance's public prices
    /orders      your open orders
    /trades      your latest fills on the pairs the link knows about

Needs only Python 3 - nothing to install.
"""
import getpass
import hashlib
import hmac
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PORT = 8645
DATA_DIR = os.path.join(os.path.expanduser("~"), "astra-data")
KEY_FILE = os.path.join(DATA_DIR, "binance-read-key.json")
STATE_FILE = os.path.join(DATA_DIR, "binance-link-pairs.json")
LIVE_BASE = "https://api.binance.com"
TEST_BASE = "https://testnet.binance.vision"
ALLOWED_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")
QUOTES = ("USDT", "USDC", "FDUSD", "EUR", "BTC")       # the quote coins a held coin is looked up against
STABLE = {"USDT": 1.0, "USDC": 1.0, "FDUSD": 1.0, "BUSD": 1.0, "TUSD": 1.0, "DAI": 1.0}
MAX_PAIRS = 30

BASE = LIVE_BASE
STARTED_AT = int(time.time() * 1000)
_lock = threading.Lock()
_key = None              # {"key": ..., "secret": ...} - never sent to ASTRA, never printed
_offset = 0              # Binance clock minus ours, in ms
_offset_at = 0
_status = {"linked": False, "reason": "no_key", "message": "No Binance key yet - run START-BINANCE-LINK.bat setup."}
_cache = {}
_last_check = 0


# ---------------------------------------------------------------- Binance (GET only)
class BinanceError(Exception):
    def __init__(self, code, message, http=0):
        super().__init__(message)
        self.code, self.message, self.http = code, message, http


def _get(path, params=None, signed=False, timeout=12):
    """One GET request to Binance. This file has no other way to reach Binance."""
    params = dict(params or {})
    headers = {"User-Agent": "astra-binance-link/1"}
    if signed:
        if not _key:
            raise BinanceError("no_key", "No Binance key is loaded.")
        _sync_clock()
        params["timestamp"] = int(time.time() * 1000) + _offset
        params["recvWindow"] = 10000
        qs = urllib.parse.urlencode(params)
        sig = hmac.new(_key["secret"].encode(), qs.encode(), hashlib.sha256).hexdigest()
        qs += "&signature=" + sig
        headers["X-MBX-APIKEY"] = _key["key"]
    else:
        qs = urllib.parse.urlencode(params)
    url = BASE + path + ("?" + qs if qs else "")
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read().decode("utf-8"))
            raise BinanceError(j.get("code", e.code), j.get("msg", str(e)), e.code)
        except (ValueError, AttributeError):
            raise BinanceError(e.code, "Binance answered %s" % e.code, e.code)
    except urllib.error.URLError as e:
        raise BinanceError("offline", "Binance could not be reached (%s)" % getattr(e, "reason", e))


def _sync_clock():
    global _offset, _offset_at
    if time.time() - _offset_at < 600:
        return
    try:
        t0 = time.time() * 1000
        j = _get("/api/v3/time")
        t1 = time.time() * 1000
        _offset = int(j["serverTime"] - (t0 + t1) / 2)
        _offset_at = time.time()
    except Exception:
        pass


def _explain(e):
    """Binance's error, in plain words."""
    c = getattr(e, "code", None)
    if c in (-2015, -2014, -1022):
        return "Binance refused the key: it is wrong, its IP restriction does not include this PC, or 'Enable Reading' is off."
    if c == -1021:
        return "This PC's clock is too far from Binance's. Set Windows to set the time automatically."
    if c in (-1003, 429, 418):
        return "Binance asks the link to slow down; it will try again shortly."
    return getattr(e, "message", str(e))


def cached(name, ttl, fn):
    with _lock:
        hit = _cache.get(name)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
    val = fn()
    with _lock:
        _cache[name] = (time.time(), val)
    return val


# ---------------------------------------------------------------- the key
def _load_key():
    global _key
    k = os.environ.get("ASTRA_BINANCE_KEY"), os.environ.get("ASTRA_BINANCE_SECRET")
    if k[0] and k[1]:
        _key = {"key": k[0].strip(), "secret": k[1].strip()}
        return True
    try:
        with open(KEY_FILE, "r", encoding="utf-8") as fh:
            j = json.load(fh)
        if j.get("key") and j.get("secret"):
            _key = {"key": j["key"].strip(), "secret": j["secret"].strip()}
            return True
    except (OSError, ValueError):
        pass
    return False


def restrictions():
    """What the key may do, as Binance reports it."""
    r = _get("/sapi/v1/account/apiRestrictions", signed=True)
    return {
        "reading": bool(r.get("enableReading")),
        "trading": bool(r.get("enableSpotAndMarginTrading")),
        "withdrawals": bool(r.get("enableWithdrawals")),
        "internalTransfer": bool(r.get("enableInternalTransfer")),
        "universalTransfer": bool(r.get("permitsUniversalTransfer")),
        "futures": bool(r.get("enableFutures")),
        "margin": bool(r.get("enableMargin")),
        "ipRestrict": bool(r.get("ipRestrict")),
    }


def check_key():
    """Load the key and make sure it is safe to hold. Sets _status."""
    global _key, _status, _last_check
    _last_check = time.time()
    if not _key and not _load_key():
        _status = {"linked": False, "reason": "no_key", "message": "No Binance key yet - run START-BINANCE-LINK.bat setup."}
        return _status
    try:
        rs = {"reading": True, "trading": False, "withdrawals": False, "ipRestrict": False, "testnet": True} if BASE == TEST_BASE else restrictions()   # the test exchange has no key settings to read
    except BinanceError as e:
        _status = {"linked": False, "reason": "refused", "message": _explain(e)}
        return _status
    if rs.get("withdrawals") or rs.get("internalTransfer") or rs.get("universalTransfer"):
        _key = None                                   # forget it at once
        _status = {"linked": False, "reason": "unsafe_key", "message": "This key may move money (withdrawals or transfers are on). The link will not use it. Switch those off on Binance, or make a new key with only 'Enable Reading'."}
        return _status
    _status = {"linked": True, "reason": "", "message": "", "key": rs}
    return _status


def setup():
    print("")
    print("  BINANCE KEY SETUP (read-only link)")
    print("  ==================================")
    print("  On binance.com -> Account -> API Management, make a key with:")
    print("    - only 'Enable Reading' ticked")
    print("    - 'Enable Withdrawals' OFF (a key that can withdraw is refused)")
    print("    - restricted to your own IP address (recommended)")
    print("")
    print("  The key is kept in %s" % KEY_FILE)
    print("  - outside the ASTRA folder, so it can never be committed to GitHub.")
    print("  The secret is not shown while you type or paste it.")
    print("")
    global _key
    key = input("  API key: ").strip()
    secret = getpass.getpass("  Secret key (hidden): ").strip()
    if not key or not secret:
        print("  Nothing saved.")
        return False
    _key = {"key": key, "secret": secret}
    st = check_key()
    if not st.get("linked"):
        print("")
        print("  NOT SAVED: " + st.get("message", "Binance refused the key."))
        _key = None
        return False
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(KEY_FILE, "w", encoding="utf-8") as fh:
        json.dump({"key": key, "secret": secret, "savedAt": int(time.time())}, fh)
    k = st.get("key", {})
    print("")
    print("  Saved. Binance says this key may: reading %s, trading %s, withdrawals %s, IP-restricted %s" % (
        _yes(k.get("reading")), _yes(k.get("trading")), _yes(k.get("withdrawals")), _yes(k.get("ipRestrict"))))
    if k.get("trading"):
        print("  Note: this key could trade. The link itself never will, but a key with only")
        print("  'Enable Reading' is safer for this step.")
    return True


def _yes(v):
    return "yes" if v else "no"


# ---------------------------------------------------------------- what ASTRA reads
def prices():
    """Every Binance price, public, one request (weight 4)."""
    def go():
        return {p["symbol"]: float(p["price"]) for p in _get("/api/v3/ticker/price")}
    return cached("prices", 20, go)


def usd_price(asset, px):
    if asset in STABLE:
        return STABLE[asset]
    for q in ("USDT", "USDC", "FDUSD"):
        if asset + q in px:
            return px[asset + q]
    if asset + "BTC" in px and "BTCUSDT" in px:
        return px[asset + "BTC"] * px["BTCUSDT"]
    if asset == "EUR" and "EURUSDT" in px:
        return px["EURUSDT"]
    return None


def account():
    def go():
        a = _get("/api/v3/account", {"omitZeroBalances": "true"}, signed=True)
        a.pop("uid", None)                            # not needed, not passed on
        return a
    return cached("account", 15, go)


def balances():
    a, px = account(), prices()
    rows, total = [], 0.0
    for b in a.get("balances", []):
        free, locked = float(b.get("free", 0)), float(b.get("locked", 0))
        amt = free + locked
        if amt <= 0:
            continue
        p = usd_price(b["asset"], px)
        val = amt * p if p is not None else None
        if val is not None:
            total += val
        rows.append({"asset": b["asset"], "free": free, "locked": locked, "total": amt, "price": p, "value": val})
    rows.sort(key=lambda r: -(r["value"] or 0))
    remember([r["asset"] for r in rows], px)
    return {"asof": int(time.time() * 1000), "quote": "USDT", "total": total, "rows": rows,
            "canTrade": bool(a.get("canTrade")), "canWithdraw": bool(a.get("canWithdraw")),
            "accountType": a.get("accountType", ""), "permissions": a.get("permissions", []),
            "commission": a.get("commissionRates") or {}}


def open_orders():
    def go():
        return _get("/api/v3/openOrders", signed=True)
    rows = []
    for o in cached("orders", 15, go):
        rows.append({"symbol": o["symbol"], "side": o["side"], "type": o["type"], "status": o["status"],
                     "price": float(o.get("price") or 0), "stopPrice": float(o.get("stopPrice") or 0),
                     "qty": float(o.get("origQty") or 0), "filled": float(o.get("executedQty") or 0),
                     "time": o.get("time"), "orderId": o.get("orderId"), "listId": o.get("orderListId", -1)})
    remember_pairs([r["symbol"] for r in rows])
    rows.sort(key=lambda r: -(r["time"] or 0))
    return {"asof": int(time.time() * 1000), "rows": rows}


# ---- which pairs to read fills from: every pair the link has ever seen you hold or order
def _pairs():
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as fh:
            return [p for p in json.load(fh).get("pairs", []) if re.match(r"^[A-Z0-9]{4,20}$", p)]
    except (OSError, ValueError):
        return []


def remember_pairs(new):
    have = _pairs()
    add = [p for p in new if p and p not in have]
    if not add:
        return
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(STATE_FILE, "w", encoding="utf-8") as fh:
            json.dump({"pairs": (have + add)[-MAX_PAIRS:]}, fh)
    except OSError:
        pass


def remember(assets, px):
    new = []
    for a in assets:
        if a in STABLE:
            continue
        for q in QUOTES:
            if q != a and a + q in px:
                new.append(a + q)
    remember_pairs(new)


def trades(extra, limit):
    pairs = []
    for p in list(extra) + _pairs():
        if p not in pairs:
            pairs.append(p)
    pairs = pairs[:MAX_PAIRS]
    rows, failed = [], []
    for sym in pairs:
        def go(sym=sym):
            return _get("/api/v3/myTrades", {"symbol": sym, "limit": 500}, signed=True)
        try:
            for t in cached("trades:" + sym, 60, go):
                rows.append({"symbol": t["symbol"], "id": t["id"], "orderId": t["orderId"],
                             "side": "BUY" if t.get("isBuyer") else "SELL", "price": float(t["price"]),
                             "qty": float(t["qty"]), "quoteQty": float(t["quoteQty"]),
                             "commission": float(t.get("commission") or 0), "commissionAsset": t.get("commissionAsset", ""),
                             "time": t["time"], "maker": bool(t.get("isMaker"))})
        except BinanceError as e:
            if e.code == -1121:                       # no such pair: forget nothing, just skip
                continue
            failed.append({"symbol": sym, "message": _explain(e)})
    rows.sort(key=lambda r: -r["time"])
    return {"asof": int(time.time() * 1000), "pairs": pairs, "rows": rows[:limit], "failed": failed}


# ---------------------------------------------------------------- the local server
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):            # keep the window quiet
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
        self.send_header("Access-Control-Allow-Methods", "GET,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self):
        return self._send({"error": "read_only", "message": "The Binance link is read-only: it cannot place, change or cancel an order."}, 405)

    do_PUT = do_DELETE = do_PATCH = do_POST

    def do_GET(self):
        if not self._origin_ok():
            return self._send({"error": "forbidden_origin", "message": "Only ASTRA's own pages may use this link."}, 403)
        u = urlparse(self.path)
        q = parse_qs(u.query)
        try:
            if u.path == "/health":
                st = _status if _status.get("linked") or time.time() - _last_check < 60 else check_key()   # a fixed key is picked up within a minute
                return self._send({"ok": True, "venue": "binance", "readOnly": True, "testnet": BASE == TEST_BASE,
                                   "linked": bool(st.get("linked")), "reason": st.get("reason", ""), "message": st.get("message", ""),
                                   "key": st.get("key", {}), "startedAt": STARTED_AT, "pid": os.getpid()})
            if not _status.get("linked"):
                return self._send({"error": _status.get("reason") or "no_key", "message": _status.get("message", "")}, 409)
            if u.path == "/balances":
                return self._send(balances())
            if u.path == "/orders":
                return self._send(open_orders())
            if u.path == "/trades":
                extra = [s.strip().upper() for s in (q.get("symbols", [""])[0]).split(",") if re.match(r"^[A-Za-z0-9]{4,20}$", s.strip())]
                try:
                    limit = max(1, min(1000, int(q.get("limit", ["200"])[0])))
                except ValueError:
                    limit = 200
                return self._send(trades(extra, limit))
            return self._send({"error": "not_found"}, 404)
        except BinanceError as e:
            if e.code in (-2015, -2014, -1022):
                check_key()
            return self._send({"error": "binance", "code": e.code, "message": _explain(e)}, 502)
        except Exception as e:                         # never crash the window
            return self._send({"error": "internal", "message": str(e)}, 500)


class _OneServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    global BASE, PORT, DATA_DIR, KEY_FILE, STATE_FILE
    if "--data" in sys.argv:                            # for tests: keep the key and pairs in another folder
        DATA_DIR = sys.argv[sys.argv.index("--data") + 1]
        KEY_FILE = os.path.join(DATA_DIR, "binance-read-key.json")
        STATE_FILE = os.path.join(DATA_DIR, "binance-link-pairs.json")
    if "--testnet" in sys.argv:
        BASE = TEST_BASE
    if "--base" in sys.argv:                            # for tests against a stand-in server
        BASE = sys.argv[sys.argv.index("--base") + 1].rstrip("/")
    if "--port" in sys.argv:
        PORT = int(sys.argv[sys.argv.index("--port") + 1])
    if "--setup" in sys.argv:
        ok = setup()
        if "--then-run" not in sys.argv or not ok:
            return
    try:
        srv = _OneServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("")
        print("  ANOTHER BINANCE LINK IS ALREADY RUNNING ON THIS PC (port %d)." % PORT)
        print("  Close the other window first. Nothing was started.")
        return
    st = check_key()
    print("")
    print("  Binance link listening on http://127.0.0.1:%d%s" % (PORT, "  (TESTNET)" if BASE == TEST_BASE else ""))
    print("  READ ONLY: it cannot place, change or cancel an order, or move money.")
    if st.get("linked"):
        k = st.get("key", {})
        print("  Key loaded. Reading %s, trading %s, withdrawals %s, IP-restricted %s." % (
            _yes(k.get("reading")), _yes(k.get("trading")), _yes(k.get("withdrawals")), _yes(k.get("ipRestrict"))))
    else:
        print("  NOT LINKED: " + st.get("message", ""))
    print("  Leave this window open while you use ASTRA. Close it to stop.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
