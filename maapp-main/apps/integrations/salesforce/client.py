# apps/integrations/salesforce/client.py
from __future__ import annotations

from dataclasses import dataclass
from django.conf import settings
from simple_salesforce import Salesforce

from .auth import SalesforceJwtConfig
from .token_provider import SalesforceTokenProvider
from .session import build_requests_session

from typing import Any


@dataclass
class SalesforceClient:
    """
    Thin wrapper that vends an authenticated simple-salesforce Salesforce instance.
    """

    token_provider: SalesforceTokenProvider
    api_version: str

    def connect(self) -> Salesforce:
        token = self.token_provider.get()
        session = build_requests_session()

        sf = Salesforce(
            instance_url=token.instance_url,
            session_id=token.access_token,
            version=self.api_version,
            session=session,
        )
        return sf

    def connect_with_auto_reauth(self) -> Salesforce:
        """
        Pattern: connect; if a request fails with INVALID_SESSION_ID / 401,
        invalidate token and reconnect.
        """
        return self.connect()
    
    def get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        return self.request("GET", path, params=params)

    def query(self, soql: str) -> dict[str, Any]:
        return self.get("query", params={"q": soql})

    def sobject_rows(
        self,
        sobject: str,
        record_id: str,
        fields: list[str] | None = None,
    ) -> dict[str, Any]:
        """
        Retrieves a record via:
          /services/data/vXX.X/sobjects/{sobject}/{record_id}

        If fields is None OR [], we OMIT the 'fields' param completely,
        which (per SF docs) returns all standard+custom fields.
        """
        params: dict[str, Any] | None = None

        if fields:
            params = {"fields": ",".join(fields)}
        # else: keep params=None (do NOT send fields="")

        return self.get(f"sobjects/{sobject}/{record_id}", params=params)


def build_salesforce_client() -> SalesforceClient:
    with open(settings.SALESFORCE_PRIVATE_KEY_PATH, "r", encoding="utf-8") as f:
        private_key_pem = f.read()

    cfg = SalesforceJwtConfig(
        login_url=settings.SALESFORCE_LOGIN_URL,
        client_id=settings.SALESFORCE_CLIENT_ID,
        username=settings.SALESFORCE_USERNAME,
        private_key_pem=private_key_pem,
    )

    provider = SalesforceTokenProvider(
        cfg=cfg,
        ttl_seconds=settings.SALESFORCE_TOKEN_CACHE_TTL_SECONDS,
    )

    return SalesforceClient(
        token_provider=provider, api_version=settings.SALESFORCE_API_VERSION
    )
