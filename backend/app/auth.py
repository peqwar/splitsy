"""Password hashing, opaque bearer tokens and the dependencies that protect routes."""

import hashlib
import secrets
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash

from .models import Session, User
from .store import Store, utcnow
from .tables import UserRow

TOKEN_LIFETIME = timedelta(days=30)

_hasher = PasswordHash.recommended()  # Argon2id
# Checked when the email is unknown, so both failures take about the same time.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))

bearer = HTTPBearer(auto_error=False, scheme_name="bearerAuth")
BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


async def get_store(request: Request) -> AsyncIterator[Store]:
    """One database session per request."""
    async with request.app.state.sessions() as db:
        yield Store(db)


StoreDep = Annotated[Store, Depends(get_store)]


def unauthorized(detail: str = "Not signed in.") -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


async def authenticate(store: Store, email: str, password: str) -> UserRow | None:
    user = await store.user_by_email(email)
    # Hashing is slow on purpose, so keep it off the event loop.
    hashed = user.password_hash if user else _DUMMY_HASH
    valid = await run_in_threadpool(_hasher.verify, password, hashed)
    return user if valid else None


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def issue_token(store: Store, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    await store.add_token(_digest(token), user_id, utcnow() + TOKEN_LIFETIME)
    return token


async def revoke_token(store: Store, token: str) -> None:
    await store.delete_token(_digest(token))


async def session_for(store: Store, user: UserRow) -> Session:
    group = await store.default_group_for(user.id)
    if group is None:
        raise unauthorized("This account has no group.")
    return Session(
        user=User(id=user.id, email=user.email, name=user.name),
        group=group,
        member_id=next(m.id for m in group.members if m.user_id == user.id),
    )


async def current_session(store: StoreDep, credentials: BearerCredentials) -> Session:
    if credentials is None:
        raise unauthorized()
    user = await store.user_by_token(_digest(credentials.credentials))
    if user is None:
        raise unauthorized()
    return await session_for(store, user)


CurrentSession = Annotated[Session, Depends(current_session)]


async def group_session(groupId: str, session: CurrentSession) -> Session:
    """The session, provided the group in the path is the caller's."""
    if groupId != session.group.id:
        raise HTTPException(404, "Group not found.")
    return session


GroupSession = Annotated[Session, Depends(group_session)]
