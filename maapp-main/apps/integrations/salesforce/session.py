# apps/integrations/salesforce/session.py
from __future__ import annotations

import random
import time
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


def build_requests_session() -> requests.Session:
    s = requests.Session()

    retry = Retry(
        total=5,
        backoff_factor=0.5,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=("GET", "POST", "PATCH", "DELETE"),
        respect_retry_after_header=True,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=20, pool_maxsize=20)
    s.mount("https://", adapter)
    s.mount("http://", adapter)

    # Optional: hook to inspect Sforce-Limit-Info header (api usage) :contentReference[oaicite:7]{index=7}
    def _hook(resp: requests.Response, *args, **kwargs):
        limit_info = resp.headers.get("Sforce-Limit-Info")
        if limit_info:
            # You’ll likely pipe this to structured logs instead of print.
            # Example format often includes api-usage=18/5000 :contentReference[oaicite:8]{index=8}
            pass
        return resp

    s.hooks["response"].append(_hook)
    return s
