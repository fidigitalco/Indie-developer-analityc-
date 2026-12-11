"""Registration, sign-in, sign-out and the current session.

The session token is set as an HttpOnly cookie and is never returned in a response body.
API clients that cannot use cookies send the same token as ``Authorization: Bearer``; they
get it from the ``Set-Cookie`` header of the register or login response.
"""

from datetime import datetime

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.admin import is_superadmin
from app.api.deps import DB, CurrentSessionDep
from app.auth.passwords import burn_time, hash_password, verify_password
from app.auth.ratelimit import login_limiter
from app.auth.sessions import COOKIE_NAME, COOKIE_PATH, create_session, revoke_session
from app.config import get_settings
from app.models import User, Workspace, WorkspaceMember
from app.schemas import AuthOut, LoginIn, MembershipOut, RegisterIn, UserOut
from app.services.workspaces import DEFAULT_NOTIFICATION_PREFS, create_workspace_for_user

router = APIRouter(prefix="/api/auth", tags=["auth"])

INVALID_CREDENTIALS = "Invalid email or password"


def _set_cookie(response: Response, token: str) -> None:
    cfg = get_settings()
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=cfg.session_ttl_days * 86400,
        path=COOKIE_PATH,
        httponly=True,
        secure=cfg.cookie_secure,
        samesite="lax",
    )


def _clear_cookie(response: Response) -> None:
    cfg = get_settings()
    response.delete_cookie(
        COOKIE_NAME, path=COOKIE_PATH, httponly=True, secure=cfg.cookie_secure, samesite="lax"
    )


def _auth_out(db, user: User) -> AuthOut:
    rows = db.execute(
        select(Workspace.id, Workspace.name, WorkspaceMember.role)
        .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
        .where(WorkspaceMember.user_id == user.id)
        .order_by(WorkspaceMember.id)
    ).all()
    return AuthOut(
        user=UserOut.model_validate(user).model_copy(update={"is_superadmin": is_superadmin(user)}),
        workspaces=[MembershipOut(id=i, name=n, role=r) for i, n, r in rows],
    )


def _client_key(request: Request, email: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{email}|{host}"


@router.post("/register", response_model=AuthOut, status_code=201)
def register(db: DB, body: RegisterIn, response: Response):
    cfg = get_settings()
    if not cfg.allow_registration:
        raise HTTPException(403, "Registration is disabled.")
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Name must not be blank")
    email = body.email.strip().lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise HTTPException(409, "An account with this email already exists.")
    user = User(
        name=name,
        email=email,
        theme="dark",
        notification_prefs=dict(DEFAULT_NOTIFICATION_PREFS),
        password_hash=hash_password(body.password),
        is_active=True,
        last_login_at=datetime.now(),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:  # two registrations for the same email at once
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.") from None
    create_workspace_for_user(db, user, seed_demo=cfg.seed_demo_data)  # commits
    token = create_session(db, user)
    db.commit()
    _set_cookie(response, token)
    return _auth_out(db, user)


@router.post("/login", response_model=AuthOut)
def login(db: DB, body: LoginIn, request: Request, response: Response):
    email = body.email.strip().lower()
    key = _client_key(request, email)
    if login_limiter.is_blocked(key):
        raise HTTPException(429, "Too many failed sign-in attempts. Try again in a few minutes.")
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is None:
        burn_time(body.password)
        ok = False
    else:
        ok = verify_password(body.password, user.password_hash) and user.is_active
    if not ok:
        login_limiter.record_failure(key)
        raise HTTPException(401, INVALID_CREDENTIALS)
    login_limiter.reset(key)
    user.last_login_at = datetime.now()
    token = create_session(db, user)
    db.commit()
    _set_cookie(response, token)
    return _auth_out(db, user)


@router.post("/logout", status_code=204)
def logout(db: DB, current: CurrentSessionDep, response: Response):
    revoke_session(db, current.session)
    _clear_cookie(response)
    response.status_code = 204
    return response


@router.get("/me", response_model=AuthOut)
def me(db: DB, current: CurrentSessionDep):
    return _auth_out(db, current.user)
