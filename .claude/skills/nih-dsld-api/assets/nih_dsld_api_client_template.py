#!/usr/bin/env python3
"""NIH DSLD API v9 client template for Vita Guard research / scripts."""

from __future__ import annotations

import re
import time
import urllib.parse
import urllib.request
from typing import Any

DEFAULT_BASE = "https://api.ods.od.nih.gov/dsld"
DEFAULT_UA = "VitaGuard/0.1 (nih-dsld-api; local-dev)"


def digits_only(s: str | None) -> str:
    if not s:
        return ""
    return re.sub(r"\D", "", str(s))


class NihDsldClient:
    def __init__(
        self,
        base_url: str = DEFAULT_BASE,
        user_agent: str = DEFAULT_UA,
        sleep_s: float = 0.15,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.user_agent = user_agent
        self.sleep_s = sleep_s

    def _get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url}{path}"
        if params:
            q = urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
            url = f"{url}?{q}"
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": self.user_agent,
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=30) as res:
            import json

            data = json.loads(res.read().decode("utf-8"))
        if self.sleep_s:
            time.sleep(self.sleep_s)
        return data

    def version(self) -> dict[str, Any]:
        return self._get("/version")

    def search(
        self,
        q: str,
        *,
        size: int = 10,
        status: int = 2,
        from_: int = 0,
    ) -> dict[str, Any]:
        return self._get(
            "/v9/search-filter",
            {"q": q, "size": size, "status": status, "from": from_},
        )

    def get_label(self, label_id: str | int) -> dict[str, Any]:
        return self._get(f"/v9/label/{label_id}")

    def find_by_barcode(
        self,
        barcode: str,
        *,
        name_hint: str | None = None,
        brand_hint: str | None = None,
        max_candidates: int = 8,
    ) -> dict[str, Any] | None:
        """Resolve full label whose upcSku digits match barcode."""
        target = digits_only(barcode)
        if len(target) < 8:
            return None

        queries: list[str] = [target]
        if name_hint and brand_hint:
            queries.insert(0, f'{brand_hint} {name_hint}')
        elif name_hint:
            queries.insert(0, name_hint)
        if brand_hint and name_hint:
            queries.append(f'"{name_hint}"')

        seen_ids: set[str] = set()
        for q in queries:
            data = self.search(q, size=max_candidates, status=2)
            for hit in data.get("hits") or []:
                lid = str(hit.get("_id") or "")
                if not lid or lid in seen_ids:
                    continue
                seen_ids.add(lid)
                label = self.get_label(lid)
                if digits_only(label.get("upcSku")) == target:
                    return label
                # also try without leading 0
                u = digits_only(label.get("upcSku"))
                if u == target.lstrip("0") or target == u.lstrip("0"):
                    if len(u) >= 8 and len(target) >= 8:
                        return label
        return None


if __name__ == "__main__":
    c = NihDsldClient()
    print("version", c.version().get("version"))
    lab = c.find_by_barcode(
        "733739024107",
        name_hint="Brewer's Yeast",
        brand_hint="NOW",
    )
    if lab:
        print("HIT", lab.get("id"), lab.get("fullName"), lab.get("upcSku"))
    else:
        print("no label")
