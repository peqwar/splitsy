from fastapi import APIRouter, Response

from ..auth import (
    BearerCredentials,
    CurrentSession,
    Store,
    authenticate,
    issue_token,
    revoke_token,
    session_for,
    unauthorized,
)
from ..models import Credentials, LoginResult, Session
from .common import UNAUTHORIZED

router = APIRouter()


# A plain function: password hashing is slow on purpose, so it runs in a worker thread.
@router.post("/auth/login", tags=["auth"], responses=UNAUTHORIZED)
def sign_in(credentials: Credentials, store: Store) -> LoginResult:
    user = authenticate(store, credentials.email, credentials.password)
    if user is None:
        raise unauthorized("Wrong email or password.")
    return LoginResult(access_token=issue_token(store, user), session=session_for(store, user))


@router.post("/auth/logout", tags=["auth"], status_code=204)
async def sign_out(store: Store, credentials: BearerCredentials) -> Response:
    if credentials:
        revoke_token(store, credentials.credentials)
    return Response(status_code=204)


@router.get("/me", tags=["session"], responses=UNAUTHORIZED)
async def get_session(session: CurrentSession) -> Session:
    return session
