# apps/integrations/salesforce/token_provider.py
from __future__ import annotations

from dataclasses import dataclass
from django.core.cache import cache

from .auth import SalesforceJwtConfig, jwt_bearer_token


@dataclass
class SalesforceToken:
    access_token: str
    instance_url: str
    id_url: str | None = None


class SalesforceTokenProvider:
    """
    JWT bearer flow doesn't give us a refresh token; we just mint new access tokens when needed.
    """

    def __init__(
        self,
        cfg: SalesforceJwtConfig,
        cache_key: str = "sf:access_token",
        ttl_seconds: int = 900,
    ):
        self.cfg = cfg
        self.cache_key = cache_key
        self.ttl_seconds = ttl_seconds

    def get(self) -> SalesforceToken:
        cached = cache.get(self.cache_key)
        if cached:
            return SalesforceToken(**cached)

        data = jwt_bearer_token(self.cfg)
        token = SalesforceToken(
            access_token=data["access_token"],
            instance_url=data["instance_url"],
            id_url=data.get("id"),
        )
        cache.set(self.cache_key, token.__dict__, timeout=self.ttl_seconds)
        return token

    def invalidate(self) -> None:
        cache.delete(self.cache_key)
