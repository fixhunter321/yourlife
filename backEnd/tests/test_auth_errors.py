# pyright: reportMissingImports=false
"""Error-matrix tests for the Create Account API and /auth/me.

Run from backEnd/:  python tests/test_auth_errors.py
"""

import asyncio
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

import httpx  # noqa: E402
import main  # noqa: E402
from config import get_settings  # noqa: E402

REAL_ASYNC_CLIENT = httpx.AsyncClient
PASSED = 0
FAILED = 0


def mock_supabase(handler):
    def factory(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(handler)
        return REAL_ASYNC_CLIENT(*args, **kwargs)
    httpx.AsyncClient = factory


def restore_httpx():
    httpx.AsyncClient = REAL_ASYNC_CLIENT


def check(label, condition, detail=""):
    global PASSED, FAILED
    if condition:
        PASSED += 1
        print(f"PASS  {label}")
    else:
        FAILED += 1
        print(f"FAIL  {label}  -> {detail}")


VALID = {"email": "new.user@example.com", "password": "abcd1234", "confirm_password": "abcd1234"}


def fail_handler(request):
    raise httpx.ConnectError("connection refused")


async def run():
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:

        # ---------- A. Backend validation (422) ----------
        validation_cases = [
            ("missing email", {"password": "abcd1234"}),
            ("empty email", {**VALID, "email": ""}),
            ("bad email no @", {**VALID, "email": "abc"}),
            ("bad email with space", {**VALID, "email": "a b@c.com"}),
            ("email too long", {**VALID, "email": ("a" * 250) + "@b.com"}),
            ("missing password", {"email": "a@b.com"}),
            ("empty password", {**VALID, "password": "", "confirm_password": ""}),
            ("short password", {**VALID, "password": "abc1", "confirm_password": "abc1"}),
            ("password no digit", {**VALID, "password": "abcdefgh", "confirm_password": "abcdefgh"}),
            ("password no letter", {**VALID, "password": "12345678", "confirm_password": "12345678"}),
            ("password too long", {**VALID, "password": "a1" * 37, "confirm_password": "a1" * 37}),
            ("confirm mismatch", {**VALID, "confirm_password": "abcd12345"}),
            ("display name too long", {**VALID, "display_name": "x" * 51}),
        ]
        for label, payload in validation_cases:
            r = await client.post("/auth/register", json=payload)
            body = r.json()
            check(
                f"validation: {label} -> 422",
                r.status_code == 422 and body.get("error", {}).get("code") == "VALIDATION_ERROR",
                f"{r.status_code} {body}",
            )

        # ---------- B. Supabase error mapping ----------
        upstream_cases = [
            ("user_already_exists", 422, {"error_code": "user_already_exists"}, 409, "EMAIL_ALREADY_REGISTERED"),
            ("email_exists", 422, {"error_code": "email_exists"}, 409, "EMAIL_ALREADY_REGISTERED"),
            ("status 409", 409, {}, 409, "EMAIL_ALREADY_REGISTERED"),
            ("weak_password", 422, {"error_code": "weak_password"}, 422, "WEAK_PASSWORD"),
            ("email_address_invalid", 422, {"error_code": "email_address_invalid"}, 422, "INVALID_EMAIL"),
            ("signup_disabled", 403, {"error_code": "signup_disabled"}, 403, "SIGNUP_DISABLED"),
            ("over_email_send_rate_limit", 429, {"error_code": "over_email_send_rate_limit"}, 429, "RATE_LIMITED"),
            ("over_request_rate_limit", 429, {"error_code": "over_request_rate_limit"}, 429, "RATE_LIMITED"),
            ("generic 429", 429, {}, 429, "RATE_LIMITED"),
            ("unknown 500", 500, {"msg": "boom"}, 502, "AUTH_SERVER_ERROR"),
            ("unknown 400", 400, {"msg": "whatever"}, 502, "AUTH_SERVER_ERROR"),
            ("obfuscated existing user", 200, {"id": "u-x", "email": "x", "identities": [], "email_confirmed_at": None}, 409, "EMAIL_ALREADY_REGISTERED"),
            ("non JSON 200", 200, "not-json", 502, "AUTH_BAD_RESPONSE"),
            ("empty JSON 200", 200, {}, 502, "AUTH_BAD_RESPONSE"),
        ]
        for label, upstream_status, upstream_body, expected_status, expected_code in upstream_cases:
            def handler(request, s=upstream_status, b=upstream_body):
                if isinstance(b, str):
                    return httpx.Response(s, content=b.encode())
                return httpx.Response(s, json=b)

            mock_supabase(handler)
            try:
                r = await client.post("/auth/register", json=VALID)
            finally:
                restore_httpx()
            body = r.json()
            check(
                f"supabase: {label} -> {expected_status} {expected_code}",
                r.status_code == expected_status and body.get("error", {}).get("code") == expected_code,
                f"{r.status_code} {body}",
            )

        # ---------- C. Supabase unreachable ----------
        mock_supabase(fail_handler)
        try:
            r = await client.post("/auth/register", json=VALID)
        finally:
            restore_httpx()
        check(
            "supabase unreachable -> 503 AUTH_SERVER_UNREACHABLE",
            r.status_code == 503 and r.json()["error"]["code"] == "AUTH_SERVER_UNREACHABLE",
            r.text,
        )

        # ---------- D. Success shapes (email confirmation required / autoconfirm) ----------
        captured = {}

        def pending_handler(request):
            captured["payload"] = request.read().decode()
            return httpx.Response(200, json={
                "id": "uuid-pending", "email": "new.user@example.com",
                "identities": [{"id": "i1"}], "email_confirmed_at": None,
            })

        mock_supabase(pending_handler)
        try:
            r = await client.post("/auth/register", json={**VALID, "email": " New.User@Example.com ", "display_name": "  Sam  "})
        finally:
            restore_httpx()
        body = r.json()
        check(
            "success: confirmation required -> 201 needs confirmation",
            r.status_code == 201 and body.get("user_id") == "uuid-pending"
            and body.get("needs_email_confirmation") is True and body.get("display_name") == "Sam",
            r.text,
        )
        check(
            "success: email normalized + display_name forwarded",
            "new.user@example.com" in captured.get("payload", "") and "Sam" in captured.get("payload", ""),
            captured.get("payload", ""),
        )

        def autoconfirm_handler(request):
            return httpx.Response(200, json={
                "access_token": "t",
                "user": {"id": "uuid-auto", "email": "new.user@example.com", "email_confirmed_at": "2026-12-18T00:00:00Z"},
            })

        mock_supabase(autoconfirm_handler)
        try:
            r = await client.post("/auth/register", json={"email": "new.user@example.com", "password": "abcd1234"})
        finally:
            restore_httpx()
        body = r.json()
        check(
            "success: autoconfirm + no confirm_password -> 201 confirmed",
            r.status_code == 201 and body.get("user_id") == "uuid-auto" and body.get("needs_email_confirmation") is False,
            r.text,
        )

        # ---------- E. Admin path (when service role key is set) ----------
        settings = get_settings()
        original_key = settings.supabase_service_role_key
        settings.supabase_service_role_key = "service-role-test"

        admin_captured = {}

        def admin_ok(request):
            admin_captured["url"] = str(request.url)
            admin_captured["payload"] = request.read().decode()
            admin_captured["auth"] = request.headers.get("authorization", "")
            return httpx.Response(201, json={
                "id": "uuid-admin", "email": "new.user@example.com",
                "email_confirmed_at": "2026-12-18T00:00:00Z",
            })

        mock_supabase(admin_ok)
        try:
            r = await client.post("/auth/register", json=VALID)
        finally:
            restore_httpx()
            settings.supabase_service_role_key = original_key
        body = r.json()
        check(
            "admin: creates confirmed user -> 201 confirmed",
            r.status_code == 201 and body.get("user_id") == "uuid-admin"
            and body.get("needs_email_confirmation") is False,
            r.text,
        )
        admin_payload = json.loads(admin_captured.get("payload", "{}") or "{}")
        check(
            "admin: calls /auth/v1/admin/users with email_confirm",
            admin_captured.get("url", "").endswith("/auth/v1/admin/users")
            and admin_payload.get("email_confirm") is True
            and admin_captured.get("auth", "").startswith("Bearer "),
            str(admin_captured),
        )

        def admin_dup(request):
            return httpx.Response(422, json={"error_code": "email_exists", "msg": "A user with this email address has already been registered"})

        settings.supabase_service_role_key = "service-role-test"
        mock_supabase(admin_dup)
        try:
            r = await client.post("/auth/register", json=VALID)
        finally:
            restore_httpx()
            settings.supabase_service_role_key = original_key
        check(
            "admin: duplicate email -> 409 EMAIL_ALREADY_REGISTERED",
            r.status_code == 409 and r.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED",
            r.text,
        )

        settings.supabase_service_role_key = "service-role-test"
        mock_supabase(fail_handler)
        try:
            r = await client.post("/auth/register", json=VALID)
        finally:
            restore_httpx()
            settings.supabase_service_role_key = original_key
        check(
            "admin: unreachable -> 503 AUTH_SERVER_UNREACHABLE",
            r.status_code == 503 and r.json()["error"]["code"] == "AUTH_SERVER_UNREACHABLE",
            r.text,
        )

        # ---------- F. /auth/me ----------
        r = await client.get("/auth/me")
        check("me: no header -> 401 MISSING_TOKEN", r.status_code == 401 and r.json()["error"]["code"] == "MISSING_TOKEN", r.text)

        r = await client.get("/auth/me", headers={"Authorization": "Bearer "})
        check("me: empty bearer -> 401 MISSING_TOKEN", r.status_code == 401 and r.json()["error"]["code"] == "MISSING_TOKEN", r.text)

        r = await client.get("/auth/me", headers={"Authorization": "Basic abc"})
        check("me: wrong scheme -> 401 MISSING_TOKEN", r.status_code == 401 and r.json()["error"]["code"] == "MISSING_TOKEN", r.text)

        r = await client.get("/auth/me", headers={"Authorization": "Bearer invalid-token-xyz"})
        check("me: fake token (live supabase) -> 401 INVALID_TOKEN", r.status_code == 401 and r.json()["error"]["code"] == "INVALID_TOKEN", r.text)

        mock_supabase(lambda request: httpx.Response(200, json={"id": "uuid-me", "email": "me@example.com", "user_metadata": {"display_name": "Me"}}))
        try:
            r = await client.get("/auth/me", headers={"Authorization": "Bearer good-token"})
        finally:
            restore_httpx()
        body = r.json()
        check(
            "me: valid token -> 200 with user bits",
            r.status_code == 200 and body.get("user_id") == "uuid-me" and body.get("display_name") == "Me",
            r.text,
        )

        mock_supabase(lambda request: httpx.Response(500, json={"msg": "boom"}))
        try:
            r = await client.get("/auth/me", headers={"Authorization": "Bearer good-token"})
        finally:
            restore_httpx()
        check("me: upstream 500 -> 502 AUTH_SERVER_ERROR", r.status_code == 502 and r.json()["error"]["code"] == "AUTH_SERVER_ERROR", r.text)

        mock_supabase(fail_handler)
        try:
            r = await client.get("/auth/me", headers={"Authorization": "Bearer good-token"})
        finally:
            restore_httpx()
        check("me: unreachable -> 503 AUTH_SERVER_UNREACHABLE", r.status_code == 503 and r.json()["error"]["code"] == "AUTH_SERVER_UNREACHABLE", r.text)

        # ---------- G. Existing endpoints untouched ----------
        r = await client.get("/")
        check("existing: GET / unchanged", r.status_code == 200 and r.json() == {"message": "YourLife Backend is running!"}, r.text)

        r = await client.post("/auth/login", json={"email": "a@b.com", "password": "x"})
        check("existing: POST /auth/login unchanged", r.status_code == 200 and r.json().get("email") == "a@b.com", r.text)

        print(f"\nTOTAL: {PASSED} passed, {FAILED} failed")
        return FAILED


if __name__ == "__main__":
    sys.exit(1 if asyncio.run(run()) else 0)
