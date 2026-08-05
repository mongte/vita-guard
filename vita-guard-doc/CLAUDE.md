# CLAUDE.md — vita-guard-doc (LLM Wiki)

이 폴더는 지식 위키이자 Obsidian 보관함입니다. LLM Wiki + Graphify 방식으로 운영합니다.

## 질문에 답하기 전 (가장 중요)
1. `../graphify-out/GRAPH_REPORT.md`를 먼저 읽는다.
2. 더 깊은 탐색은 `graphify query "<질문>"` 또는 `../graphify-out/graph.json`.
3. 원본(`raw/`)과 전체 노트를 처음부터 다 읽지 않는다. 그래프로 먼저 탐색한다.
4. 답변 시 관계 신뢰도를 구분 (EXTRACTED=확실 / INFERRED=추론 / AMBIGUOUS=검토).
> graph가 없으면 `wiki/인덱스 (MOC).md`를 시작점으로 위키링크를 따른다.

## 폴더 구조 (raw + wiki)
- `raw/`  : 변환된 원본 자료. 수정 금지.
- `wiki/` : 가공한 지식 노트 + 인덱스(MOC).
- `../graphify-out/` : Graphify 생성물. 손으로 편집 금지.

## 새 자료가 들어오면
1. 새 원본을 읽고 관련 `wiki/` 노트를 업데이트하거나 새로 만든다.
2. `wiki/인덱스 (MOC).md`에 위키링크 추가.
3. 변경 노트의 frontmatter `updated` 갱신.
4. 지도 갱신은 `graphify ./vita-guard-doc --update`에 위임 (수동 편집 금지).

## 노트 작성 규칙
- 모든 노트 최상단 frontmatter (title, tags, status, updated).
- 노트 간 연결은 위키링크 `[[노트제목]]`.
- 한 노트 = 한 주제. 미확인 내용은 `status: review`.
- **길이·분할**: 소프트 ≈120줄 / 하드 ≈200줄, 또는 독립 하위 주제 2개+ 이면
  hub(요약·목차) + child로 나누고 양방향 `[[ ]]` 연결. 원 파일명은 hub로 유지.
  MOC는 hub 중심.
