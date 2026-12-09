from fastapi import APIRouter, Response

from ..auth import (
    BearerCredentials,
    CurrentSession,
    StoreDep,
    authenticate,
    issue_token,
    revoke_token,
    session_for,
    unauthorized,
)
from ..models import Credentials, LoginResult, Session
from .common import UNAUTHORIZED

router = APIRouter()


@router.post("/auth/login", tags=["auth"], responses=UNAUTHORIZED)
async def sign_in(credentials: Credentials, store: StoreDep) -> LoginResult:
    user = await authenticate(store, credentials.email, credentials.password)
    if user is None:
        raise unauthorized("Wrong email or password.")
    session = await session_for(store, user)
    return LoginResult(access_token=await issue_token(store, user.id), session=session)


@router.post("/auth/logout", tags=["auth"], status_code=204)
async def sign_out(store: StoreDep, credentials: BearerCredentials) -> Response:
    if credentials:
        await revoke_token(store, credentials.credentials)
    return Response(status_code=204)


@router.get("/me", tags=["session"], responses=UNAUTHORIZED)
async def get_session(session: CurrentSession) -> Session:
    return session
