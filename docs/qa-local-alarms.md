# QA checklist — Local dose alarms + Model A check-in (PR7 / PR-S12)

**Target:** EAS dev/production build (not Expo Go alone for exact-alarm / channel behavior).  
**Contract:** wiki [[알람-체크인]] · [[키-결정-KD]] — Local notification reliability, KD26 device wall clock, KD30 interval, Model A.  
**Multi-dose / soft-cap:** KD-S3, KD-S11, KD-S16, KD-S17 · design `docs/design-scan-rich-alarm-community.md` §B · code `IOS_PENDING_SOFT_CAP = 56`.

## Devices

- [ ] iOS recent (Focus modes available)
- [ ] Android 13+ (runtime `POST_NOTIFICATIONS`)
- [ ] Android 12+ OEM with aggressive battery (Samsung/Xiaomi if available)

## Permissions

- [ ] First stack add / first alarm enable → system prompt (alert, not silent-only)
- [ ] Deny → Home/Settings Korean banner “알람이 꺼져 있어요” + open Settings
- [ ] Grant from Settings → cold start / foreground reconciles alarms
- [ ] Android: channel `dose-reminders` (DEFAULT) present

## Scheduling (`schedule_times` × `schedule_days`)

- [ ] Default add (no catalog frequency) schedules ~09:00 all days
- [ ] Confirm step 2: multi-select prefilled from catalog (`1일 2회` 등) → multi times on `user_stack_items`
- [ ] Confirm “알람 끄기” → `schedule_times=[]` (not coerced to 09:00) · no local dose IDs
- [ ] Swap path: step 2 picker shown; new row has chosen times (re-parsed from new product)
- [ ] Post-add: stack tab + toast · **no** forced `?edit=` sheet (open edit manually if needed)
- [ ] Edit times (e.g. `09:00, 21:00`) → pending IDs `dose:{stackItemId}:{weekday}:{HHMM}` when under soft-cap (weekly mode)
- [ ] Edit days (weekdays only) → weekend does not fire
- [ ] Two stack items × 3 times each → both product names in notification body
- [ ] Deactivate item → all `dose:{id}:*` cancelled (weekly **and** rolling `:dN` suffixes)
- [ ] Cold start after edit → reconcile matches desired set
- [ ] App background → alarm still fires (device wall clock)

## Soft-cap multi-item (KD-S17)

Weekly desired size ≈ `sum over items (times × days)`. Cap constant: `IOS_PENDING_SOFT_CAP = 56` in `notification-ids.ts`.  
**Hard max 6 times/item does not alone protect multi-item stacks** — multi-select makes rolling7 common.

| Example | Weekly count | Expected mode |
|---------|--------------|---------------|
| 1 item × 6 × 7 | 42 | weekly OK |
| 3 items × 3 × 7 | 63 | **>56 → rolling7** |
| 5 items × 2 × 7 | 70 | rolling7 + may truncate to 56 fires |

- [ ] 1 item × 6 times × 7 days (42) → weekly mode; IDs `dose:{id}:{weekday}:{HHMM}` **without** `:dN`
- [ ] 3 items × 3 times × 7 days (63) → reconcile `mode: 'rolling7'`; pending IDs end with `:d{offset}`
- [ ] 5 items × 2 × 7 (70) → rolling7; **scheduled count ≤ 56**; nearer wall-clock fires preferred (slice after sort)
- [ ] Picker: projected weekly `times × days × stackItemCount` (or `weeklySlotEstimate`) **> 56** → Korean soft-cap warning copy visible
- [ ] Soft-cap warning is **advisory only** — save still succeeds; does not block multi-dose selection
- [ ] “알람 끄기” → soft-cap warning hidden (projected slots not counted while disabled)
- [ ] Deactivate one of several multi-dose items → cancel-by-prefix clears that item’s weekly **and** rolling IDs; other items keep firing

## Rolling `:dN` cases

Rolling IDs: `dose:{stackItemId}:{weekday0to6}:{HHMM}:d{offset}` where `offset` is 0..6 from **device-local today** (KD26).  
Cancel-by-prefix `dose:{stackItemId}:` still works. Same weekday twice in a 7-day window → distinct offsets (no collision).

- [ ] Weekly set over soft-cap → mode switches to rolling7 (see multi-item table above)
- [ ] Active interval **suppress** after taken → mode `rolling7` even if weekly count ≤ 56; remaining fires inside window omitted
- [ ] ID shape in OS pending list: `…:d0` … `…:d6` (not bare weekly id when in rolling mode)
- [ ] Offset 0: past-today slots (`fireAt ≤ now`) are **not** scheduled
- [ ] Same weekday appearing twice in the next 7 local days → two different `:dN` suffixes
- [ ] Cold start / foreground reconcile after rolling schedule → desired set matches; no orphaned pure-weekly IDs mixed in for the same items
- [ ] Suppress window ends → next reconcile re-includes eligible slots (or returns to weekly if under cap and no suppress)

## Reliability / OS

- [ ] Reboot → OS restores; open app once → reconcile
- [ ] Force-stop (Android) → known limitation; FAQ copy visible in Settings
- [ ] Doze / battery restriction → may delay; Settings shows reliability copy
- [ ] iOS Focus: dose is default interruption (no Critical Alert)

## KD30 interval guard

- [ ] `min_interval_hours=8` + times `09:00, 12:00` → clash warn on save; second save “이대로 저장” keeps
- [ ] `suppress_alarms_within_interval=true` + check-in **taken** → remaining fires inside interval suppressed until window ends
- [ ] Suppress default **off** → taken does not silently cancel other daily times

## Model A check-in (multi-dose)

**Note (KD21 / KD-S3 / KD-S16):** Multi `schedule_times` multiplies **alarms only**, not check-ins.  
Model A = **one intake row per stack item per local calendar day**. A second “taken” the same day **updates** that row; it does **not** create a multi-dose count. Confirm copy: multi alarms may fire; check-in is once per day.

- [ ] Confirm copy visible: multi alarms / one check-in per day
- [ ] Taken / skip / undo on Home and Stack rows
- [ ] One row per item per local day (second taken updates, no multi-dose count) even with multi `schedule_times` (e.g. 09:00 + 21:00)
- [ ] Off-schedule day (not in `schedule_days`) → check-in still available; no alarms that day
- [ ] Undo deletes intake for that day
- [ ] Suppress not shown on confirm (always off); edit sheet can still enable
- [ ] Edit sheet multi-dose + suppress on: warning that taken may suppress **remaining same-day** alarms for min interval

## Offline LWW

- [ ] Airplane mode → taken → UI optimistic; queue stored
- [ ] Back online / foreground → flush; server row present with `client_id`
- [ ] Conflicting offline skip then taken → last local write wins after flush

## Alarm funnel events (PR-S3 / PR-S12)

Helpers: `apps/mobile/src/shared/observability/funnels.ts` → `alarmFunnel` (no product names / PII).  
Verify in `__DEV__` analytics console (or wired provider).

| Event | When | Key props |
|-------|------|-----------|
| `alarm_defaults_parsed` | Confirm step 2 opens / defaults applied | `source` (`structured` \| `heuristic` \| `fallback_0900`), `times_count`, `frequency_n?` |
| `alarm_schedule_confirmed` | Add/swap schedule save | `times_count`, `days_count`, `alarms_disabled`, `mode` (`add` \| `swap`) |
| `alarm_interval_clash_ack` | User saves after clash “이대로 저장” | — |
| `alarm_soft_cap_warning` | Projected weekly slots > 56 (rising edge) | `projected_weekly` |

- [ ] Multi-dose catalog prefill → `alarm_defaults_parsed` with `times_count` ≥ 2 and non-`fallback_0900` when catalog signals multi-dose
- [ ] Alarms disabled path → `alarm_schedule_confirmed` with `alarms_disabled: true` (and `times_count` 0)
- [ ] Swap confirm → `mode: 'swap'`
- [ ] Clash ack path → `alarm_interval_clash_ack` once on save (not only on first warn)
- [ ] Soft-cap multi-item path → `alarm_soft_cap_warning` **once per rising edge** (no spam on re-render); `projected_weekly` matches UI estimate

## Negative / copy

- [ ] Product copy visible: OS 절전으로 지연·누락 가능
- [ ] No medical dosing claims in clash / interval UI
- [ ] Soft-cap / rolling copy does not claim “all alarms always fire” when over 56 weekly slots
