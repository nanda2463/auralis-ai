"""Read-only, credential-free production checks. Never log responses."""
import json
import time
from urllib.request import build_opener, HTTPRedirectHandler, Request

SITE = "https://auralis-ai.cb6824.workers.dev"
API = "https://auralisai.onrender.com/api/health"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def evaluate(api, status, headers, body):
    if status != 200:
        return [f"HTTP {status}"]
    errors = []
    if headers.get("X-Content-Type-Options", "").lower() != "nosniff":
        errors.append("missing nosniff")
    if "frame-ancestors 'none'" not in headers.get("Content-Security-Policy", ""):
        errors.append("framing policy changed")
    if api:
        if headers.get("Access-Control-Allow-Origin") != SITE:
            errors.append("unexpected CORS origin")
        if "no-store" not in headers.get("Cache-Control", ""):
            errors.append("API cache policy changed")
        try:
            data = json.loads(body)
            if data.get("status") != "OK" or data.get("database") != "connected":
                errors.append("API or database status unhealthy")
        except (ValueError, AttributeError):
            errors.append("invalid health response")
    elif b'id="root"' not in body or b'/assets/' not in body:
        errors.append("app shell missing")
    return errors


def probe(api):
    req = Request(API if api else SITE + "/", headers={"Origin": SITE, "User-Agent": "AuralisHealth/1"})
    try:
        with build_opener(NoRedirect()).open(req, timeout=100 if api else 20) as res:
            return evaluate(api, res.status, res.headers, res.read(131072))
    except Exception as exc:
        return [f"HTTP {exc.code}" if hasattr(exc, "code") else "TLS, timeout or network failure"]


def monitor(check=probe, sleep=time.sleep):
    failed = False
    for api, label in [(False, "Cloudflare"), (True, "Render")]:
        errors = check(api)
        if errors:
            sleep(15)
            errors = check(api)
        if errors:
            print(f"::error title={label} alert::" + ", ".join(errors))
            failed = True
        else:
            print(label, "checks passed")
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(monitor())
