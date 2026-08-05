# QA checklist — Local dose alarms + Model A check-in (PR7)

**Target:** EAS dev/production build (not Expo Go alone for exact-alarm / channel behavior).  
**Contract:** wiki [[알람-체크인]] · [[키-결정-KD]] — Local notification reliability, KD26 device wall clock, KD30 interval, Model A.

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
- [ ] Edit times (e.g. `09:00, 21:00`) → pending IDs `dose:{stackItemId}:{weekday}:{HHMM}` (or rolling `:dN` suffix)
- [ ] Edit days (weekdays only) → weekend does not fire
- [ ] Two stack items × 3 times each → both product names in notification body
- [ ] Deactivate item → all `dose:{id}:*` cancelled
- [ ] Cold start after edit → reconcile matches desired set
- [ ] App background → alarm still fires (device wall clock)

## Reliability / OS

- [ ] Reboot → OS restores; open app once → reconcile
- [ ] Force-stop (Android) → known limitation; FAQ copy visible in Settings
- [ ] Doze / battery restriction → may delay; Settings shows reliability copy
- [ ] iOS Focus: dose is default interruption (no Critical Alert)

## KD30 interval guard

- [ ] `min_interval_hours=8` + times `09:00, 12:00` → clash warn on save; second save “이대로 저장” keeps
- [ ] `suppress_alarms_within_interval=true` + check-in **taken** → remaining fires inside interval suppressed until window ends
- [ ] Suppress default **off** → taken does not silently cancel other daily times

## Model A check-in

- [ ] Confirm copy visible: multi alarms / one check-in per day
- [ ] Taken / skip / undo on Home and Stack rows
- [ ] One row per item per local day (second taken updates, no multi-dose count) even with multi `schedule_times`
- [ ] Off-schedule day (not in `schedule_days`) → check-in still available; no alarms that day
- [ ] Undo deletes intake for that day
- [ ] Suppress not shown on confirm (always off); edit sheet can still enable

## Offline LWW

- [ ] Airplane mode → taken → UI optimistic; queue stored
- [ ] Back online / foreground → flush; server row present with `client_id`
- [ ] Conflicting offline skip then taken → last local write wins after flush

## Negative / copy

- [ ] Product copy visible: OS 절전으로 지연·누락 가능
- [ ] No medical dosing claims in clash / interval UI
