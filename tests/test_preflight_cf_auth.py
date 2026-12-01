"""Fence for scripts/ops/preflight_cf_auth.py: auth failures stop the run before the build."""
from pathlib import Path
import importlib.util
import sys
import urllib.error

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("preflight_cf_auth", REPO_ROOT / "scripts" / "ops" / "preflight_cf_auth.py")
pf = importlib.util.module_from_spec(_spec)
sys.modules["preflight_cf_auth"] = pf
_spec.loader.exec_module(pf)

ENV = {"CLOUDFLARE_API_TOKEN": "tok-secret-123", "CLOUDFLARE_ACCOUNT_ID": "acct", "TG_BOT_TOKEN": "b", "TG_CHAT_ID": "c", "INDEXNOW_KEY": "k", "HC_URL_OTT": "u"}
ACTIVE = (200, {"success": True, "result": {"status": "active"}})
PROJECT_OK = (200, {"success": True, "result": {"name": "bollyai-in"}})
AUTH_10000 = (403, {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]})


def router(table):
    def get(path, token, timeout=20):
        for key, value in table.items():
            if path.endswith(key):
                return value
        raise AssertionError(path)
    return get


def run(table, env=None, capsys=None):
    code = pf.main(["--healthcheck-env", "HC_URL_OTT"], get=router(table), env=env or ENV)
    return code, capsys.readouterr() if capsys else None


def test_passes_when_token_active_and_project_readable(capsys):
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": PROJECT_OK}, capsys=capsys)
    assert code == 0 and "auth ok" in out.out


def test_error_10000_fails_before_build_and_never_leaks_token(capsys):
    code, out = run({"/accounts/acct/tokens/verify": AUTH_10000, "/user/tokens/verify": AUTH_10000}, capsys=capsys)
    assert code == 1
    assert "::error" in out.err and "10000" in out.err and "dash.cloudflare.com" in out.err
    assert "tok-secret-123" not in out.out + out.err


def test_expired_token_fails(capsys):
    code, out = run({"/tokens/verify": (200, {"success": True, "result": {"status": "expired"}})}, capsys=capsys)
    assert code == 1 and "expired" in out.err


def test_token_valid_but_cannot_read_pages_project_fails(capsys):
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": AUTH_10000}, capsys=capsys)
    assert code == 1 and "cannot read Pages project" in out.err


def test_missing_project_fails(capsys):
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": (404, {"success": False, "errors": [{"code": 8000007}]})}, capsys=capsys)
    assert code == 1 and "not found" in out.err


def test_cloudflare_5xx_warns_but_does_not_block(capsys):
    code, out = run({"/tokens/verify": (503, {})}, capsys=capsys)
    assert code == 0 and "::warning" in out.out


def test_network_error_warns_but_does_not_block(capsys):
    def get(path, token, timeout=20):
        raise urllib.error.URLError("down")
    assert pf.main([], get=get, env=ENV) == 0
    assert "::warning" in capsys.readouterr().out


def test_missing_secrets_fail():
    assert pf.main([], get=router({}), env={}) == 1


def test_empty_alert_secrets_are_flagged_but_do_not_fail(capsys):
    env = dict(ENV, TG_BOT_TOKEN="", INDEXNOW_KEY="", HC_URL_OTT="")
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": PROJECT_OK}, env=env, capsys=capsys)
    assert code == 0
    for name in ("TG_BOT_TOKEN / TG_CHAT_ID", "INDEXNOW_KEY", "HC_URL_OTT"):
        assert name in out.out


def test_every_deploy_workflow_runs_auth_preflight_before_build():
    for path in sorted((REPO_ROOT / ".github" / "workflows").glob("*.yml")):
        text = path.read_text(encoding="utf-8")
        if "cloudflare/wrangler-action" not in text:
            continue
        steps = [s for job in yaml.safe_load(text)["jobs"].values() for s in job["steps"]]
        names = [s.get("name") for s in steps]
        assert "Preflight Cloudflare auth" in names, path.name
        step = steps[names.index("Preflight Cloudflare auth")]
        assert "scripts/ops/preflight_cf_auth.py" in step["run"]
        assert "|| true" not in step["run"]
        assert "dry_run != 'true'" in step["if"]
        assert names.index("Preflight Cloudflare auth") < names.index("Build static site"), path.name


def test_rate_limit_429_is_inconclusive_not_a_failure(capsys):
    code, out = run({"/tokens/verify": (429, {}), }, capsys=capsys)
    assert code == 0 and "::warning" in out.out
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": (429, {})}, capsys=capsys)
    assert code == 0 and "::warning" in out.out


def test_failure_text_says_read_access_only():
    assert "READ" in pf.MINT_HINT and "Edit" in pf.MINT_HINT


def test_non_json_403_is_unknown_not_a_bad_token(capsys):
    code, out = run({"/tokens/verify": (403, {})}, capsys=capsys)
    assert code == 0 and "::warning" in out.out
    code, out = run({"/tokens/verify": ACTIVE, "/projects/bollyai-in": (403, {})}, capsys=capsys)
    assert code == 0 and "::warning" in out.out


def test_json_refusal_without_error_codes_is_unknown(capsys):
    code, out = run({"/tokens/verify": (403, {"success": False})}, capsys=capsys)
    assert code == 0
