"""
Open Food Facts API client template (read-focused).

Usage:
    from openfoodfacts_api_client_template import OpenFoodFactsClient
    client = OpenFoodFactsClient()
    p = client.get_product("898440001165")

Env (optional):
    OPENFOODFACTS_USER_AGENT=VitaGuard/0.1 (dev@example.com)
    OPENFOODFACTS_BASE_URL=https://world.openfoodfacts.org
    # staging: https://world.openfoodfacts.net + basic off:off
"""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Sequence
from urllib.parse import urlencode

import httpx
from dotenv import load_dotenv

DEFAULT_UA = "VitaGuard/0.1 (openfoodfacts-api-skill@local)"
DEFAULT_BASE = "https://world.openfoodfacts.org"
PRODUCT_MIN_INTERVAL = 60.0 / 15.0  # 15/min
SEARCH_MIN_INTERVAL = 60.0 / 10.0  # 10/min


def find_env_file() -> Optional[Path]:
    cwd = Path.cwd().resolve()
    seen = set()
    for start in [cwd, *cwd.parents, Path(__file__).resolve().parent]:
        for p in [start, *start.parents]:
            if p in seen:
                continue
            seen.add(p)
            # Prefer scripts / repo root. Never load apps/mobile (no product secrets).
            for rel in ("scripts/.env", ".env"):
                env = p / rel
                if not env.is_file():
                    continue
                if env.parent.name == "mobile":
                    continue
                return env
            if len(seen) > 40:
                break
    return None


def _load_env() -> None:
    path = find_env_file()
    if path is not None:
        load_dotenv(path)
    else:
        load_dotenv()


class OpenFoodFactsClient:
    """Read-only OFF client with basic rate limiting."""

    def __init__(
        self,
        *,
        base_url: Optional[str] = None,
        user_agent: Optional[str] = None,
        staging: bool = False,
        timeout: float = 45.0,
    ) -> None:
        _load_env()
        if staging:
            self.base_url = "https://world.openfoodfacts.net"
            self._basic = ("off", "off")
        else:
            self.base_url = (
                base_url
                or os.getenv("OPENFOODFACTS_BASE_URL", DEFAULT_BASE)
            ).rstrip("/")
            self._basic = None
        self.user_agent = (
            user_agent
            or os.getenv("OPENFOODFACTS_USER_AGENT", DEFAULT_UA)
        ).strip()
        self.timeout = timeout
        self._last_product_ts = 0.0
        self._last_search_ts = 0.0

    def _headers(self) -> Dict[str, str]:
        return {
            "User-Agent": self.user_agent,
            "Accept": "application/json",
        }

    def _throttle(self, kind: str) -> None:
        now = time.monotonic()
        if kind == "product":
            wait = PRODUCT_MIN_INTERVAL - (now - self._last_product_ts)
            self._last_product_ts = max(now, self._last_product_ts + PRODUCT_MIN_INTERVAL)
        else:
            wait = SEARCH_MIN_INTERVAL - (now - self._last_search_ts)
            self._last_search_ts = max(now, self._last_search_ts + SEARCH_MIN_INTERVAL)
        if wait > 0:
            time.sleep(wait)

    def _get(self, path: str, *, kind: str = "product") -> Dict[str, Any]:
        self._throttle(kind)
        url = f"{self.base_url}{path}"
        with httpx.Client(
            timeout=self.timeout,
            headers=self._headers(),
            auth=self._basic,
            follow_redirects=True,
        ) as client:
            r = client.get(url)
            r.raise_for_status()
            return r.json()

    def get_product(
        self,
        barcode: str,
        fields: Optional[Sequence[str]] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        GET /api/v2/product/{barcode}.json
        Returns product dict or None if not found.
        """
        code = "".join(c for c in str(barcode) if c.isdigit())
        if not code:
            return None
        q = ""
        if fields:
            q = "?" + urlencode({"fields": ",".join(fields)})
        data = self._get(f"/api/v2/product/{code}.json{q}", kind="product")
        if data.get("status") != 1:
            # try zero-pad common UPC-A
            if len(code) == 12:
                data = self._get(f"/api/v2/product/0{code}.json{q}", kind="product")
            if data.get("status") != 1:
                return None
        product = data.get("product")
        return product if isinstance(product, dict) else None

    def search(
        self,
        *,
        code: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
        fields: Optional[Sequence[str]] = None,
        **tag_filters: str,
    ) -> Dict[str, Any]:
        """
        GET /api/v2/search — structured filters only.
        Example: search(brands_tags="nutella", fields=["code","product_name"])
        """
        params: Dict[str, Any] = {"page": page, "page_size": page_size}
        if code:
            params["code"] = code
        if fields:
            params["fields"] = ",".join(fields)
        params.update(tag_filters)
        qs = urlencode(params)
        return self._get(f"/api/v2/search?{qs}", kind="search")

    def iter_search_pages(
        self,
        *,
        max_pages: int = 5,
        page_size: int = 50,
        fields: Optional[Sequence[str]] = None,
        **tag_filters: str,
    ) -> Iterator[List[Dict[str, Any]]]:
        for page in range(1, max_pages + 1):
            data = self.search(
                page=page, page_size=page_size, fields=fields, **tag_filters
            )
            products = data.get("products") or []
            if not products:
                break
            yield products
            if page >= int(data.get("page_count") or page):
                break


if __name__ == "__main__":
    client = OpenFoodFactsClient()
    p = client.get_product(
        "898440001165",
        fields=["product_name", "brands", "quantity", "countries", "code"],
    )
    if p:
        print("found:", p.get("product_name"), p.get("brands"), p.get("quantity"))
    else:
        print("not found")
