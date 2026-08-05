# Phase 0 — Counsel notes checklist (MFDS / 식품안전나라)

Short list for legal review before **production catalog seed** and any Trust store marketing beyond KD31 narrow copy.

**Project:** Vita Guard · Supabase `fxmxhcyfkokagplitdgi`  
**Product posture:** 건강 정보 + 습관 가드 (not medical device / diagnosis / treatment)  
**Engineering doc:** `docs/phase0-mfds-audit.md`

---

## Must-answer before live seed

1. **Commercial cache OK?** May we store OpenAPI fields in our DB and serve a subset via authenticated RPC (`match_products`, `get_product_detail`)?
2. **Which fields are redistributable?** Name, manufacturer, brand, report_no (품목제조신고번호), claims (기능성), ingredients, dose/how-to text, barcode — yes/no per field.
3. **Source attribution** required in UI, store listing, and/or legal page?
4. **Raw JSON retention** (90 days, server-only, not client-exposed) acceptable?
5. **Issue notices:** store title + summary + official URL only, or full body? Any ban on re-publishing 회수/판매중지/부적합 text?
6. **Scraping:** OpenAPI only, or are documented HTML feeds allowed?
7. **PII in notices:** strip officer names / phones before persist?
8. **Cross-border:** if Supabase region is non-KR, is PIPA transfer notice required for this public data + user stacks?
9. **Marketing:** confirm KD31 language is OK: “공표 모니터링 + 가능 매칭 안내”; forbid “모든 회수 즉시 알림”.
10. **No medical claims** in app copy — any extra disclaimers required when showing Confirmed recalls?

## Engineering commitments (for counsel awareness)

| Commitment | Detail |
|------------|--------|
| Auth | Email OTP primary; catalog search only after login (`ff_anon_search` OFF) |
| Catalog exposure | RPC-only; no direct `products` SELECT for clients |
| Trust push | Confirmed links only (`exact_report_no` / `exact_barcode` / `manual`) |
| Possible matches | In-app only; muted copy + `source_url` |
| Rate limits | Per-user RPC buckets; polite upstream pacing |
| Medical | No interaction “safety scores”, no clinical dosing advice |

## Sign-off

| Role | Name | Date | Result |
|------|------|------|--------|
| Counsel | | | ☐ Go / ☐ No-go / ☐ Conditional |
| PO | | | ☐ Go / ☐ No-go / ☐ Conditional |
| Eng lead | | | ☐ Fixtures only / ☐ Live seed unlocked |

**Conditional notes:** _attach ToS version URLs and field allowlist._
