import unittest
from contextlib import redirect_stdout
from io import StringIO
from check import evaluate, monitor, SITE


class AlertTests(unittest.TestCase):
    def test_policy_and_health(self):
        headers = {"Content-Security-Policy": "frame-ancestors 'none'",
                   "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
                   "Access-Control-Allow-Origin": SITE}
        body = b'{"status":"OK","database":"connected"}'
        self.assertEqual(evaluate(True, 200, headers, body), [])
        self.assertTrue(evaluate(True, 200, headers, b'{}'))
        self.assertTrue(evaluate(True, 200, {}, body))
        self.assertTrue(evaluate(False, 503, headers, b''))

    def test_alert_only_after_retry(self):
        results = iter([["timeout"], [], ["offline"], ["offline"]])
        with redirect_stdout(StringIO()) as output:
            self.assertEqual(monitor(lambda _: next(results), lambda _: None), 1)
        self.assertIn("Render alert", output.getvalue())
        self.assertNotIn("Cloudflare alert", output.getvalue())
