"""Offline tests for bridge/mt5_ready.py, the check the MetaTrader link's smart start asks before opening the link.
A stand-in MetaTrader5 module only: nothing attaches to a real terminal."""
import io
import json
import os
import sys
import pathlib
import tempfile
import unittest
from contextlib import redirect_stdout
from types import SimpleNamespace as NS

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'bridge'))


class FakeMT5:
    def __init__(self, attach=True, login=98765432, server='JustMarkets-Live', company='Just Global Markets Ltd.', connected=True):
        self.attach, self.login, self.server, self.company, self.connected = attach, login, server, company, connected
        self.initialized = self.shut = False

    def initialize(self, *a, **k):
        self.initialized = True
        return self.attach

    def last_error(self):
        return (-10005, 'IPC timeout')

    def terminal_info(self):
        return NS(connected=self.connected, company=self.company)

    def account_info(self):
        return None if self.login is None else NS(login=self.login, server=self.server, balance=12345.67)

    def shutdown(self):
        self.shut = True


# two stand-in files: the JustMarkets terminal64.exe and another broker's
TMP = tempfile.mkdtemp(prefix='astra-mt5-ready-')
JM_EXE, OTHER_EXE = os.path.join(TMP, 'jm', 'terminal64.exe'), os.path.join(TMP, 'other', 'terminal64.exe')
for f in (JM_EXE, OTHER_EXE):
    os.makedirs(os.path.dirname(f), exist_ok=True)
    open(f, 'w').close()


def ask(fake, running=('jm',)):
    """running: None = no MetaTrader open; else which ones are open ('jm', 'other'; an empty tuple = open, files unknown)"""
    sys.modules['MetaTrader5'] = fake
    sys.modules.pop('mt5_ready', None)
    import mt5_ready
    mt5_ready.terminal_path = lambda: JM_EXE
    mt5_ready.running_terminals = lambda: None if running is None else [JM_EXE.upper() if r == 'jm' else OTHER_EXE for r in running]
    out = io.StringIO()
    with redirect_stdout(out):
        mt5_ready.main()
    return out.getvalue(), json.loads(out.getvalue().strip().splitlines()[-1])


class Mt5ReadyTests(unittest.TestCase):
    def test_logged_in_to_justmarkets(self):
        f = FakeMT5()
        raw, r = ask(f)
        self.assertEqual(r, {'ok': True, 'connected': True, 'loggedIn': True, 'jm': True})
        self.assertTrue(f.shut, 'it must let go of the terminal')

    def test_never_prints_the_account(self):
        raw, _ = ask(FakeMT5())
        for secret in ('98765432', '12345.67', 'JustMarkets-Live'):
            self.assertNotIn(secret, raw)

    def test_not_logged_in(self):
        _, r = ask(FakeMT5(login=None))
        self.assertTrue(r['ok'])
        self.assertFalse(r['loggedIn'])

    def test_other_broker(self):
        _, r = ask(FakeMT5(server='OtherBroker-Demo', company='Other Ltd'))
        self.assertFalse(r['jm'])

    def test_not_connected_to_the_server(self):
        _, r = ask(FakeMT5(connected=False))
        self.assertFalse(r['connected'])

    def test_closed_terminal_is_never_started(self):
        f = FakeMT5()
        _, r = ask(f, running=None)
        self.assertEqual(r, {'ok': False, 'why': 'closed'})
        self.assertFalse(f.initialized, 'initialize() would have started MetaTrader')

    def test_only_another_brokers_terminal_open(self):
        f = FakeMT5()
        _, r = ask(f, running=('other',))
        self.assertEqual(r, {'ok': False, 'why': 'other'})
        self.assertFalse(f.initialized, 'initialize() would have started the JustMarkets terminal')

    def test_both_open_attaches_to_justmarkets(self):
        f = FakeMT5()
        _, r = ask(f, running=('other', 'jm'))
        self.assertTrue(r['ok'] and f.initialized)

    def test_files_unknown_still_attaches(self):
        _, r = ask(FakeMT5(), running=())
        self.assertTrue(r['ok'])

    def test_reads_the_open_terminals_from_windows(self):
        """The real helper, on this process: tasklist is stood in for, Windows is asked for the file name."""
        sys.modules['MetaTrader5'] = FakeMT5()
        sys.modules.pop('mt5_ready', None)
        import mt5_ready
        real = mt5_ready.subprocess.run
        try:
            mt5_ready.subprocess.run = lambda *a, **k: NS(stdout='"terminal64.exe","%d","Console","1","1,000 K"' % os.getpid() + chr(13) + chr(10))
            paths = mt5_ready.running_terminals()
            mt5_ready.subprocess.run = lambda *a, **k: NS(stdout='INFO: No tasks are running which match the specified criteria.' + chr(13) + chr(10))
            none = mt5_ready.running_terminals()
        finally:
            mt5_ready.subprocess.run = real
        self.assertIsNone(none)
        if sys.platform == 'win32':
            self.assertEqual(len(paths), 1)
            self.assertTrue(mt5_ready.same_file(paths[0], sys.executable), paths)

    def test_attach_fails(self):
        _, r = ask(FakeMT5(attach=False))
        self.assertEqual(r['why'], 'attach')
        self.assertFalse(r['ok'])

    def test_no_package(self):
        sys.modules['MetaTrader5'] = None          # import fails, as before the link's first run
        sys.modules.pop('mt5_ready', None)
        import mt5_ready
        out = io.StringIO()
        with redirect_stdout(out):
            mt5_ready.main()
        self.assertEqual(json.loads(out.getvalue()), {'ok': False, 'why': 'package'})


if __name__ == '__main__':
    unittest.main()
