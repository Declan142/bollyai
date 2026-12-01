#!/usr/bin/env python3
"""Fail a deploy workflow BEFORE the long build when Cloudflare auth cannot work.

Since 17 Nov 2026 every deploy job built the whole site and then died at the wrangler
step with ``Authentication error [code: 10000]``. The existing presence preflight only
proves the secrets are non-empty, not that Cloudflare accepts them. This script asks
Cloudflare directly (read-only GETs) and fails in seconds with the reason:

1. token verify (account-owned token, then user-owned token): status active / expired / disabled
2. Pages project read: proves the token can see the account AND the Pages project

Limit: both checks are read-only, so they prove READ access only. A token with Pages
Read but not Pages Edit passes this preflight and still fails at the wrangler deploy.

Only a definitive auth answer fails the run (exit 1). A network error, HTTP 429, a Cloudflare 5xx or a non-JSON / code-less refusal
is reported as a warning and exits 0, because the deploy step has its own retry and a
Cloudflare blip must not block publishing.

It also reports which alerting secrets are empty (Telegram, healthcheck, IndexNow) as
workflow warnings and in the step summary, so a repo with no alert channel says so
on every run instead of failing silently. Those never fail the run.

The token is never printed.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

API_ROOT = "https://api.cloudflare.com/client/v4"
MINT_HINT = (
    "This preflight only proves the token can READ the Pages project; it does not prove "
    "deploy (Edit) permission, so a deploy can still fail after it passes. "
    "Mint a new token at https://dash.cloudflare.com/profile/api-tokens "
    "(Create Custom Token, permission: Account > Cloudflare Pages > Edit, "
    "account resource: the BollyAI account), then update the CLOUDFLARE_API_TOKEN "
    "repository secret. Do not PUT an existing token: it replaces scopes."
)


def cf_get(path: str, token: str, timeout: int = 20) -> tuple[int, dict]:
    """GET a Cloudflare API path. Returns (http_status, json_body). Raises URLError on network failure."""
    request = urllib.request.Request(f"{API_ROOT}{path}", headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = response.status
            raw = response.read()
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read()
    try:
        body = json.loads(raw.decode("utf-8") or "{}")
    except ValueError:
        body = {}
    return status, body


def error_codes(body: dict) -> list[int]:
    return [e.get("code") for e in (body.get("errors") or []) if isinstance(e, dict) and "code" in e]


def definitive(body: dict) -> bool:
    """A real Cloudflare refusal: JSON with success=false and at least one error code.

    A proxy page, an HTML 403 or an empty body is not Cloudflare saying the token is bad.
    """
    return isinstance(body, dict) and body.get("success") is False and bool(error_codes(body))


def verify_token(account_id: str, token: str, get=cf_get) -> tuple[str, str]:
    """Return (verdict, detail). verdict in ok | bad | unknown."""
    last_detail = "token verify endpoints gave no answer"
    for path in (f"/accounts/{account_id}/tokens/verify", "/user/tokens/verify"):
        status, body = get(path, token)
        if status >= 500 or status == 429:
            return "unknown", f"Cloudflare returned HTTP {status} on {path.split('/')[-2]}/verify"
        if body.get("success"):
            token_status = (body.get("result") or {}).get("status", "")
            if token_status == "active":
                return "ok", "token verify: active"
            return "bad", f"token status is '{token_status or 'unknown'}' (not active)"
        if not definitive(body):
            return "unknown", f"HTTP {status} from {path.split('/')[-2]}/verify carried no Cloudflare auth error code (not JSON?)"
        last_detail = f"HTTP {status}, codes {error_codes(body)}"
    return "bad", f"Cloudflare rejected the token on both verify endpoints ({last_detail})"


def check_project(account_id: str, project: str, token: str, get=cf_get) -> tuple[str, str]:
    status, body = get(f"/accounts/{account_id}/pages/projects/{project}", token)
    if status >= 500 or status == 429:
        return "unknown", f"Cloudflare returned HTTP {status} reading the Pages project"
    if body.get("success"):
        return "ok", f"Pages project '{project}' readable"
    if not definitive(body):
        return "unknown", f"HTTP {status} reading the Pages project carried no Cloudflare error code (not JSON?)"
    codes = error_codes(body)
    if status == 404 or 8000007 in codes:
        return "bad", f"Pages project '{project}' not found in this account (HTTP {status}, codes {codes})"
    return "bad", f"token cannot read Pages project '{project}' (HTTP {status}, codes {codes})"


def annotate(level: str, title: str, message: str) -> None:
    print(f"::{level} title={title}::{message}", file=sys.stderr if level == "error" else sys.stdout)


def alert_gaps(env: dict, healthcheck_env: str | None) -> list[tuple[str, str]]:
    gaps = []
    if not env.get("TG_BOT_TOKEN", "").strip() or not env.get("TG_CHAT_ID", "").strip():
        gaps.append(("TG_BOT_TOKEN / TG_CHAT_ID", "Telegram failure alerts will not be sent"))
    if healthcheck_env and not env.get(healthcheck_env, "").strip():
        gaps.append((healthcheck_env, "healthcheck pings are no-ops, so a missed run raises no alert"))
    if not env.get("INDEXNOW_KEY", "").strip():
        gaps.append(("INDEXNOW_KEY", "search engines will not be pinged about changed URLs"))
    return gaps


def write_summary(lines: list[str]) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")


def main(argv: list[str] | None = None, get=cf_get, env: dict | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", default="bollyai-in")
    parser.add_argument("--healthcheck-env", default=None, help="name of this workflow's HC_URL_* variable")
    args = parser.parse_args(argv)
    env = dict(os.environ) if env is None else env

    summary = ["### Deploy preflight"]
    for name, effect in alert_gaps(env, args.healthcheck_env):
        annotate("warning", f"Alert secret empty: {name}", f"{effect}. A failed run is only visible in the Actions tab until this is set.")
        summary.append(f"- WARNING empty secret `{name}`: {effect}")

    token = env.get("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = env.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not token or not account_id:
        annotate("error", "Cloudflare auth preflight failed", "CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID missing. " + MINT_HINT)
        write_summary(summary + ["- FAIL deploy credentials missing"])
        return 1

    try:
        verdict, detail = verify_token(account_id, token, get)
        if verdict == "ok":
            verdict, detail = check_project(account_id, args.project, token, get)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        annotate("warning", "Cloudflare auth preflight inconclusive", f"network error reaching Cloudflare ({type(exc).__name__}); continuing, the deploy step retries.")
        write_summary(summary + ["- WARNING Cloudflare unreachable, auth not proven"])
        return 0

    if verdict == "bad":
        annotate("error", "Cloudflare auth preflight failed", f"{detail}. Failing now, before the build, because the deploy would fail with Authentication error 10000. {MINT_HINT}")
        write_summary(summary + [f"- FAIL {detail}"])
        return 1
    if verdict == "unknown":
        annotate("warning", "Cloudflare auth preflight inconclusive", f"{detail}; continuing, the deploy step retries.")
        write_summary(summary + [f"- WARNING {detail}"])
        return 0

    print(f"cloudflare auth ok: {detail}")
    write_summary(summary + [f"- OK {detail}"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
