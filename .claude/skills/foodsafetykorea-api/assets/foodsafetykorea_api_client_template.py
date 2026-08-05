"""
식품안전나라 OpenAPI 클라이언트 템플릿

사용법:
    1. Edge secrets / process env / 리포 루트 .env (또는 scripts/.env) 에
       FOODSAFETYKOREA_KEY 설정 — **apps/mobile 금지**
    2. 이 파일을 import 하거나 복사해 사용

필수 환경 변수:
    FOODSAFETYKOREA_KEY=...

서비스 ID:
    C003  품목제조신고(원재료)
    C005  바코드연계
    I0490 회수·판매중지
    I2570 유통바코드
    I0760 건강기능식품 영양DB
"""

from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional
from urllib.parse import quote

import httpx
from dotenv import load_dotenv

BASE_URL = "http://openapi.foodsafetykorea.go.kr/api"
DEFAULT_PAGE_SIZE = 1000
DEFAULT_DELAY_SEC = 0.6

def find_env_file() -> Optional[Path]:
    """scripts/.env 또는 리포 루트 .env 탐색. apps/mobile 은 제외."""
    cwd = Path.cwd().resolve()
    start_points = [cwd, *cwd.parents, Path(__file__).resolve().parent]

    seen = set()
    for start in start_points:
        for p in [start, *start.parents]:
            if p in seen:
                continue
            seen.add(p)
            # Prefer scripts/.env then repo-root .env; never mobile client env.
            for rel in ("scripts/.env", ".env"):
                env = p / rel
                if not env.is_file():
                    continue
                # Reject if path is under .../apps/mobile/ or .../mobile/
                parts = {part.lower() for part in env.parts}
                if "mobile" in parts and "apps" in parts:
                    continue
                if env.parent.name == "mobile":
                    continue
                return env
            if len(seen) > 40:
                break
    return None


def load_api_key() -> str:
    env_path = find_env_file()
    if env_path is not None:
        load_dotenv(env_path)
    else:
        load_dotenv()

    key = os.getenv("FOODSAFETYKOREA_KEY", "").strip()
    if not key:
        raise ValueError(
            "FOODSAFETYKOREA_KEY 가 없습니다.\n"
            "Edge secret, 리포 루트 .env, 또는 scripts/.env 에 설정하세요.\n"
            "apps/mobile/.env 에는 두지 마세요.\n"
            "예: FOODSAFETYKOREA_KEY=발급키"
        )
    return key


class FoodSafetyKoreaClient:
    """식품안전나라 OpenAPI 클라이언트 (단일 키, 다중 서비스ID)."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        *,
        delay_sec: float = DEFAULT_DELAY_SEC,
        timeout: float = 60.0,
    ):
        self.api_key = api_key or load_api_key()
        self.delay_sec = delay_sec
        self.timeout = timeout
        self._last_request_at = 0.0
        self._client = httpx.Client(timeout=timeout, follow_redirects=True)

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "FoodSafetyKoreaClient":
        return self

    def __exit__(self, *args: Any) -> None:
        self.close()

    def _throttle(self) -> None:
        elapsed = time.time() - self._last_request_at
        if elapsed < self.delay_sec:
            time.sleep(self.delay_sec - elapsed)

    def build_url(
        self,
        service_id: str,
        start: int,
        end: int,
        *,
        fmt: str = "json",
        params: Optional[Dict[str, str]] = None,
    ) -> str:
        if start < 1 or end < start:
            raise ValueError("start/end must satisfy 1 <= start <= end")
        if end - start + 1 > DEFAULT_PAGE_SIZE:
            raise ValueError(f"page size must be <= {DEFAULT_PAGE_SIZE}")

        url = f"{BASE_URL}/{self.api_key}/{service_id}/{fmt}/{start}/{end}"
        if params:
            parts = [f"{quote(str(k), safe='')}={quote(str(v), safe='')}" for k, v in params.items()]
            url = f"{url}/{'&'.join(parts)}"
        return url

    def fetch(
        self,
        service_id: str,
        start: int = 1,
        end: int = 5,
        *,
        fmt: str = "json",
        params: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """
        한 페이지 조회.

        Returns:
            {
              "service_id": "C003",
              "total_count": 123,
              "row": [...],
              "result_code": "INFO-000",
              "result_msg": "...",
              "raw": { ... 원본 서비스 블록 ... }
            }
        """
        self._throttle()
        url = self.build_url(service_id, start, end, fmt=fmt, params=params)
        resp = self._client.get(url)
        self._last_request_at = time.time()
        resp.raise_for_status()
        data = resp.json()

        block = data.get(service_id) or data.get(service_id.upper()) or {}
        if not block and isinstance(data, dict) and len(data) == 1:
            block = next(iter(data.values()))

        result = block.get("RESULT") or {}
        code = result.get("CODE") or result.get("code") or ""
        msg = result.get("MSG") or result.get("msg") or ""

        if code and code not in ("INFO-000", "INFO-200") and not block.get("row"):
            # INFO-200 등 일부 정상 변형 허용; 치명 코드는 예외
            if str(code).startswith("ERROR") or code == "INFO-100":
                raise RuntimeError(f"FoodSafetyKorea API {service_id}: {code} {msg}")

        rows = block.get("row") or []
        if isinstance(rows, dict):
            rows = [rows]

        total_raw = block.get("total_count") or block.get("totalCount") or "0"
        try:
            total_count = int(str(total_raw).replace(",", ""))
        except ValueError:
            total_count = len(rows)

        return {
            "service_id": service_id,
            "total_count": total_count,
            "row": rows,
            "result_code": code,
            "result_msg": msg,
            "raw": block,
        }

    def iter_all(
        self,
        service_id: str,
        *,
        page_size: int = DEFAULT_PAGE_SIZE,
        max_pages: Optional[int] = None,
        params: Optional[Dict[str, str]] = None,
    ) -> Iterator[List[Dict[str, Any]]]:
        """total_count 기준 페이지 순회. max_pages로 캡."""
        page_size = min(max(page_size, 1), DEFAULT_PAGE_SIZE)
        first = self.fetch(service_id, 1, page_size, params=params)
        total = first["total_count"]
        yield first["row"]

        pages = 1
        start = page_size + 1
        while start <= total:
            if max_pages is not None and pages >= max_pages:
                break
            end = min(start + page_size - 1, total)
            page = self.fetch(service_id, start, end, params=params)
            yield page["row"]
            pages += 1
            start = end + 1


if __name__ == "__main__":
    # 스모크: 키 존재 여부만 확인 후 C003 1건 (키 값은 출력하지 않음)
    client = FoodSafetyKoreaClient()
    print("key_loaded=yes")
    try:
        out = client.fetch("C003", 1, 1)
        print(f"C003 total_count={out['total_count']} rows={len(out['row'])} code={out['result_code']}")
    except Exception as e:
        print(f"C003 error: {type(e).__name__}: {e}")
    finally:
        client.close()
