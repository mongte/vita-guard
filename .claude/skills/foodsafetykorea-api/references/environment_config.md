# 환경 설정

## 키

모든 서비스가 **동일 인증키**를 사용한다.

```bash
FOODSAFETYKOREA_KEY=발급키
```

### 이 프로젝트에서의 위치 (우선순위) — **서버 전용**

| 순위 | 위치 | 용도 |
|------|------|------|
| 1 | **Supabase Edge secrets** | `catalog-resolve`, `catalog-sync`, `issues-sync` 등 프로덕션 호출 |
| 2 | **리포 루트 `.env`** 또는 셸 `export` | 로컬 `scripts/` 시드·스모크 (커밋 금지) |
| 3 | CI secrets | 서버 잡 전용 |

**금지**

- `apps/mobile/.env` / `mobile/.env`
- `EXPO_PUBLIC_*` 또는 클라이언트 번들에 포함되는 모든 경로
- 키 값을 로그·커밋·채팅·summary에 출력

```bash
# Edge
supabase secrets set FOODSAFETYKOREA_KEY=...

# 로컬 스크립트 (루트 .env)
# FOODSAFETYKOREA_KEY=...
```

> **Legacy warning:** 예전 스킬 문구에 `mobile/.env` 가 키 보관 위치로 적혀 있을 수 있다.  
> **제품·프로덕션에서는 무시.** 로컬 일회성 실험도 모바일 앱 트리에는 두지 말 것.  
> 정책 원문: `.claude/skills/_shared/hard-constraints.md`, `vita-catalog` Key placement override.

키 값을 로그·커밋·채팅에 출력하지 말 것.

## 발급

1. https://www.foodsafetykorea.go.kr/apiMain.do 회원가입·로그인  
2. 인증키 신청  
3. 사용할 서비스 활용신청: **C003, C005, I0490, I2570, I0760**

## Base URL

```text
http://openapi.foodsafetykorea.go.kr/api
```

(HTTPS 리다이렉트가 될 수 있음. 클라이언트는 동일 호스트 유지.)

## Python에서 로드 예

```python
from pathlib import Path
from dotenv import load_dotenv
import os

def load_fsk_key() -> str:
    """서버/스크립트 전용. apps/mobile 은 탐색하지 않는다."""
    root = Path(__file__).resolve()
    candidates = []
    for p in [root, *root.parents]:
        candidates += [p / "scripts" / ".env", p / ".env"]
    for env in candidates:
        if env.is_file():
            load_dotenv(env)
            key = os.getenv("FOODSAFETYKOREA_KEY")
            if key:
                return key
    # process env (Edge / CI / export)
    key = os.getenv("FOODSAFETYKOREA_KEY")
    if key:
        return key
    raise ValueError(
        "FOODSAFETYKOREA_KEY not found. "
        "Set Edge secret, scripts env, or repo-root .env — never apps/mobile."
    )
```
