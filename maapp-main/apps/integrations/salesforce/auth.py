# apps/integrations/salesforce/auth.py
from __future__ import annotations

import time
from dataclasses import dataclass

import jwt
import requests


@dataclass(frozen=True)
class SalesforceJwtConfig:
    login_url: str  # https://login.salesforce.com OR https://test.salesforce.com
    client_id: str  # Connected App consumer key
    username: str  # Integration user username
    private_key_pem: str  # contents of the private key (PEM)


class SalesforceAuthError(RuntimeError):
    pass


def jwt_bearer_token(cfg: SalesforceJwtConfig, timeout_s: int = 20) -> dict:
    """
    Calls Salesforce OAuth token endpoint using JWT bearer flow.
    Returns dict with access_token, instance_url, id, issued_at, token_type, signature...
    """
    now = int(time.time())
    assertion_payload = {
        "iss": cfg.client_id,
        "sub": cfg.username,
        # Salesforce expects aud to be the login URL for the org (prod vs sandbox). :contentReference[oaicite:5]{index=5}
        "aud": cfg.login_url,
        "exp": now + 180,  # short expiration for the assertion itself
    }
    assertion = jwt.encode(assertion_payload, cfg.private_key_pem, algorithm="RS256")

    resp = requests.post(
        f"{cfg.login_url}/services/oauth2/token",
        data={
            "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
            "assertion": assertion,
        },
        timeout=timeout_s,
    )

    if resp.status_code >= 400:
        raise SalesforceAuthError(
            f"Salesforce auth failed ({resp.status_code}): {resp.text}"
        )

    return resp.json()
