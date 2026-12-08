"""Password hashing, opaque bearer tokens and the dependencies that protect routes."""

import hashlib
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash

from .models import Session, User
from .store import MemoryStore, TokenRecord, UserRecord, utcnow

TOKEN_LIFETIME = timedelta(days=30)

_hasher = PasswordHash.recommended()  # Argon2id
# Checked when the email is unknown, so both failures take about the same time.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))

bearer = HTTPBearer(auto_error=False, scheme_name="bearerAuth")
BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def get_store(request: Request) -> MemoryStore:
    return request.app.state.store


Store = Annotated[MemoryStore, Depends(get_store)]


def unauthorized(detail: str = "Not signed in.") -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


def authenticate(store: MemoryStore, email: str, password: str) -> UserRecord | None:
    user = store.user_by_email(email)
    valid = _hasher.verify(password, user.password_hash if user else _DUMMY_HASH)
    return user if valid else None


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_token(store: MemoryStore, user: UserRecord) -> str:
    token = secrets.token_urlsafe(32)
    store.tokens[_digest(token)] = TokenRecord(user.id, utcnow() + TOKEN_LIFETIME)
    return token


def revoke_token(store: MemoryStore, token: str) -> None:
    store.tokens.pop(_digest(token), None)


def session_for(store: MemoryStore, user: UserRecord) -> Session:
    member = next(m for m in store.group.members if m.user_id == user.id)
    return Session(
        user=User(id=user.id, email=user.email, name=user.name),
        group=store.group,
        member_id=member.id,
    )


async def current_session(store: Store, credentials: BearerCredentials) -> Session:
    if credentials is None:
        raise unauthorized()
    record = store.tokens.get(_digest(credentials.credentials))
    if record is None or record.expires_at <= utcnow():
        raise unauthorized()
    return session_for(store, store.users[record.user_id])


CurrentSession = Annotated[Session, Depends(current_session)]


async def group_session(groupId: str, session: CurrentSession) -> Session:
    """The session, provided the group in the path is the caller's."""
    if groupId != session.group.id:
        raise HTTPException(404, "Group not found.")
    return session


GroupSession = Annotated[Session, Depends(group_session)]
