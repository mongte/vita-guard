# 환경 설정

## 키

모든 서비스가 **동일 인증키**를 사용한다.

```bash
FOODSAFETYKOREA_KEY=발급키
```

### 이 프로젝트에서의 위치 (우선순위)

1. `mobile/.env` — 현재 키 보관 위치
2. 리포 루트 `.env`
3. 현재 작업 디렉터리 `.env`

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
    root = Path(__file__).resolve()
    candidates = []
    for p in [root, *root.parents]:
        candidates += [p / "mobile" / ".env", p / ".env"]
    for env in candidates:
        if env.is_file():
            load_dotenv(env)
            key = os.getenv("FOODSAFETYKOREA_KEY")
            if key:
                return key
    raise ValueError("FOODSAFETYKOREA_KEY not found in mobile/.env or .env")
```
