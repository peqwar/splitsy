"""Error responses shared by the routers, so the generated docs list them."""

from ..models import Error

UNAUTHORIZED = {401: {"model": Error, "description": "No valid token, or wrong credentials"}}
NOT_FOUND = {404: {"model": Error, "description": "Not found, or not in the caller's group"}}
