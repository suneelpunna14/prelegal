"""Accounts and sign-in: POST /api/auth/signup, /signin, /signout and GET /api/auth/me.

Passwords are hashed with scrypt (stdlib). Signing in starts a server-side session:
the browser gets a random token in an HttpOnly, SameSite=Lax cookie and the
database keeps only the token's SHA-256, so a leaked database holds no usable
tokens. The database (and so every account and session) is recreated each time
the app starts; a cookie from before a restart simply no longer signs anyone in.

`current_user` is the dependency that protects the other API routes (401 when
signed out). SameSite=Lax keeps the cookie off cross-site POST/PUT/DELETE
requests, and the API only accepts JSON bodies, so no CSRF token is needed.
"""

import base64
import hashlib
import hmac
import re
import secrets
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from app.db import NOW, connect

SESSION_COOKIE = "prelegal_session"
SESSION_DAYS = 14
MIN_PASSWORD = 8
MAX_PASSWORD = 128  # scrypt hashes any length, but there is no reason to accept megabytes
MAX_NAME = 100
MAX_EMAIL = 254

SIGN_IN_REQUIRED = "Sign in to continue."
BAD_CREDENTIALS = "Incorrect email or password."
EMAIL_TAKEN = "An account with this email already exists. Sign in instead."

# The same simple check as the sign-up form (frontend/lib/session.ts).
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# --- Passwords and tokens ---

_SCRYPT_N, _SCRYPT_R, _SCRYPT_P = 2**14, 8, 1


def _b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def hash_password(password: str) -> str:
    """A salted scrypt hash, stored as scrypt$n$r$p$salt$hash (base64)."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P)
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    """True if `password` matches `stored`; False for a wrong password or a malformed hash."""
    try:
        scheme, n, r, p, salt, expected = stored.split("$")
        if scheme != "scrypt":
            return False
        expected_bytes = base64.b64decode(expected, validate=True)
        digest = hashlib.scrypt(
            password.encode(), salt=base64.b64decode(salt, validate=True), n=int(n), r=int(r), p=int(p), dklen=len(expected_bytes)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest, expected_bytes)


# Checked when the email is unknown, so a sign-in takes as long whether or not the account exists.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _timestamp(moment: datetime) -> str:
    """The database's timestamp format (app/db.py), so stored times compare as text."""
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


# --- Sessions ---


@dataclass(frozen=True)
class User:
    id: int
    name: str
    email: str


def start_session(connection: sqlite3.Connection, user_id: int) -> str:
    """Stores a new session for the user (clearing their expired ones) and returns its token for the cookie."""
    token = secrets.token_urlsafe(32)
    expires = _timestamp(datetime.now(UTC) + timedelta(days=SESSION_DAYS))
    connection.execute(f"DELETE FROM sessions WHERE user_id = ? AND expires_at <= {NOW}", (user_id,))
    connection.execute(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", (hash_token(token), user_id, expires)
    )
    return token


def user_for_token(connection: sqlite3.Connection, token: str) -> User | None:
    row = connection.execute(
        f"""SELECT users.id, users.name, users.email FROM sessions JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = ? AND sessions.expires_at > {NOW}""",
        (hash_token(token),),
    ).fetchone()
    return User(row["id"], row["name"], row["email"]) if row else None


def end_session(connection: sqlite3.Connection, token: str) -> None:
    connection.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))


def signed_in_user(request: Request) -> User | None:
    """The user the request's session cookie belongs to, if it is a live session."""
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    with connect(request.app.state.settings.db_path) as connection:
        return user_for_token(connection, token)


def current_user(request: Request) -> User:
    """FastAPI dependency for routes that need a signed-in user: 401 otherwise."""
    user = signed_in_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail=SIGN_IN_REQUIRED)
    return user


CurrentUser = Annotated[User, Depends(current_user)]

# --- Routes ---


def _clean_email(value: str) -> str:
    value = value.strip()
    if len(value) > MAX_EMAIL or not EMAIL_PATTERN.match(value):
        raise ValueError("enter a valid email address")
    return value


class SignUpRequest(BaseModel):
    name: str = Field(max_length=MAX_NAME)
    email: str
    password: str = Field(min_length=MIN_PASSWORD, max_length=MAX_PASSWORD)

    @field_validator("name")
    @classmethod
    def name_given(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("enter your name")
        return value.strip()

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        return _clean_email(value)


class SignInRequest(BaseModel):
    email: str = Field(max_length=MAX_EMAIL)
    password: str = Field(max_length=MAX_PASSWORD)


class UserOut(BaseModel):
    name: str
    email: str


class SessionOut(BaseModel):
    # Null when signed out: /me answers 200 either way, so a signed-out visitor causes no error.
    user: UserOut | None


def _session_out(user: User | None) -> SessionOut:
    return SessionOut(user=UserOut(name=user.name, email=user.email) if user else None)


def create_auth_router() -> APIRouter:
    router = APIRouter(prefix="/auth")

    def sign_in_as(request: Request, response: Response, connection: sqlite3.Connection, user: User) -> SessionOut:
        """Starts a session for `user` (ending the browser's previous one) and sets the cookie."""
        old_token = request.cookies.get(SESSION_COOKIE)
        if old_token:
            end_session(connection, old_token)
        token = start_session(connection, user.id)
        response.set_cookie(
            SESSION_COOKIE,
            token,
            max_age=SESSION_DAYS * 24 * 60 * 60,
            path="/",
            httponly=True,
            samesite="lax",
            secure=request.app.state.settings.cookie_secure,
        )
        return _session_out(user)

    # Sync defs: FastAPI runs them in worker threads, so scrypt and SQLite do not stall the server.
    @router.post("/signup", status_code=201)
    def sign_up(body: SignUpRequest, request: Request, response: Response) -> SessionOut:
        password_hash = hash_password(body.password)
        with connect(request.app.state.settings.db_path) as connection:
            try:
                cursor = connection.execute(
                    "INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)", (body.email, body.name, password_hash)
                )
            except sqlite3.IntegrityError:
                raise HTTPException(status_code=409, detail=EMAIL_TAKEN) from None
            assert cursor.lastrowid is not None
            user = User(cursor.lastrowid, body.name, body.email)
            return sign_in_as(request, response, connection, user)

    @router.post("/signin")
    def sign_in(body: SignInRequest, request: Request, response: Response) -> SessionOut:
        with connect(request.app.state.settings.db_path) as connection:
            row = connection.execute(
                "SELECT id, name, email, password_hash FROM users WHERE email = ?", (body.email.strip(),)
            ).fetchone()
            # Checked even for an unknown email (against a dummy hash), so the timing gives nothing away.
            password_ok = verify_password(body.password, row["password_hash"] if row else _DUMMY_HASH)
            if row is None or not password_ok:
                raise HTTPException(status_code=401, detail=BAD_CREDENTIALS)
            return sign_in_as(request, response, connection, User(row["id"], row["name"], row["email"]))

    @router.post("/signout", status_code=204)
    def sign_out(request: Request, response: Response) -> None:
        token = request.cookies.get(SESSION_COOKIE)
        if token:
            with connect(request.app.state.settings.db_path) as connection:
                end_session(connection, token)
        response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="lax")

    @router.get("/me")
    def me(request: Request) -> SessionOut:
        return _session_out(signed_in_user(request))

    return router
