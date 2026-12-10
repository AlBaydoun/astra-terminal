"""ASTRA - is the JustMarkets MetaTrader 5 open and logged in?

Asked before the MetaTrader link (astra_mt5.py) is opened, so the link only starts once it can work:
started earlier it stops with "no account is logged in" and stays stopped.

It attaches to the terminal the link uses (the path the link remembered, else JustMarkets' own folder),
reads three facts and lets go again:
    connected   the terminal is connected to the broker's server
    loggedIn    an account is logged in
    jm          that account is a JustMarkets one (the link refuses any other broker's terminal)
and prints them as one line of JSON. It never prints the account number, the balance or anything else
about the account. It never starts MetaTrader: when no terminal64.exe is running, or only another
MetaTrader 5 is (another broker's), it only says so ("closed" / "other") and does not attach.

    python mt5_ready.py                 check the remembered / JustMarkets terminal
    python mt5_ready.py --path "<exe>"  check that terminal
"""
import json
import os
import subprocess
import sys

JM_DEFAULT = r"C:\Program Files\JustMarkets MetaTrader 5\terminal64.exe"
CONFIG = os.path.join(os.path.expanduser("~"), "astra-data", "mt5-path.txt")   # written by astra_mt5.py


def say(**facts):
    print(json.dumps(facts))
    sys.stdout.flush()


def terminal_path():
    if "--path" in sys.argv:
        i = sys.argv.index("--path")
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    env = os.environ.get("ASTRA_MT5_PATH")
    if env and os.path.isfile(env):
        return env
    try:
        with open(CONFIG, "r", encoding="utf-8") as fh:
            p = fh.read().strip()
        if p and os.path.isfile(p):
            return p
    except OSError:
        pass
    return JM_DEFAULT


def running_terminals():
    """The MetaTrader 5 terminals that are open: None when none is, else the files they were started
    from (an empty list when Windows does not say). Without this check initialize() would START
    MetaTrader; this helper only ever attaches to one that is already open."""
    try:
        out = subprocess.run(["tasklist", "/fi", "imagename eq terminal64.exe", "/fo", "csv", "/nh"],
                             capture_output=True, text=True, timeout=10,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout or ""
    except Exception:
        return None
    pids = []
    for line in out.splitlines():
        cells = [c.strip().strip('"') for c in line.split('","')]
        if len(cells) > 1 and cells[0].lower() == "terminal64.exe" and cells[1].isdigit():
            pids.append(int(cells[1]))
    if not pids:
        return None
    paths = []
    try:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.WinDLL("kernel32")
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        k32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        k32.QueryFullProcessImageNameW.restype = wintypes.BOOL
        k32.CloseHandle.argtypes = [wintypes.HANDLE]
        for pid in pids:
            h = k32.OpenProcess(0x1000, False, pid)      # PROCESS_QUERY_LIMITED_INFORMATION: its file name, nothing more
            if not h:
                continue
            try:
                buf, n = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
                if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
                    paths.append(buf.value)
            finally:
                k32.CloseHandle(h)
    except Exception:
        pass
    return paths


def same_file(a, b):
    return os.path.normcase(os.path.abspath(a)) == os.path.normcase(os.path.abspath(b))


def main():
    try:
        import MetaTrader5 as mt5
    except Exception:
        return say(ok=False, why="package")          # the link's own start file installs it on first run
    running = running_terminals()
    if running is None:
        return say(ok=False, why="closed")
    path = terminal_path()
    known = os.path.isfile(path)
    if known and running and not any(same_file(p, path) for p in running):
        return say(ok=False, why="other")            # attaching with this path would START the JustMarkets terminal
    try:
        attached = mt5.initialize(path=path, timeout=8000) if known else mt5.initialize(timeout=8000)
    except Exception:
        attached = False
    if not attached:
        err = mt5.last_error()
        return say(ok=False, why="attach", code=(err[0] if isinstance(err, tuple) and err else None))
    try:
        term, acc = mt5.terminal_info(), mt5.account_info()
        who = (str(getattr(acc, "server", "") or "") + " " + str(getattr(term, "company", "") or "")).lower()
        say(ok=True, connected=bool(term and term.connected), loggedIn=bool(acc and getattr(acc, "login", 0)), jm=("just" in who))
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    main()
