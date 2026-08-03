# Store privacy labels map (App Store / Play)

Draft mapping for **App Privacy** (Apple) and **Data safety** (Google Play).  
Update when SDKs change. No medical claims.

## Data types collected (MVP)

| Category | Examples in Vita Guard | Linked to user | App functionality | Analytics | Third-party advertising |
|----------|------------------------|----------------|-------------------|-----------|-------------------------|
| **Contact info** | Email | Yes | Yes (auth) | No | No |
| **Identifiers** | User id (auth), device push token | Yes | Yes | No* | No |
| **Health & fitness** | Supplement stack, intake check-ins, schedules (habit / health-adjacent) | Yes | Yes | No | No |
| **Photos or videos** | Optional label photo for match pending | Yes | Yes (optional) | No | No |
| **Product interaction** | Search queries, barcode scans (as product usage) | Yes | Yes | No* | No |
| **Diagnostics** | Crash logs (Sentry if enabled) | No / pseudonymous | Yes (stability) | No* | No |
| **Other usage data** | Feature funnels (if enabled, no full OCR/raw) | Optional | Improve product | Optional | No |

\* If product analytics vendor is added later, re-classify and disclose.

## Not collected (MVP intent)

- Precise location  
- Payment info  
- Contacts / phone book  
- Browsing history outside app  
- Advertising ID for ads (no ads MVP)

## Apple App Privacy — suggested entries

| Data type | Purpose | Linked to User | Used for Tracking |
|-----------|---------|----------------|-------------------|
| Email Address | App Functionality | Yes | No |
| User ID | App Functionality | Yes | No |
| Product Interaction | App Functionality | Yes | No |
| Other Health & Fitness (habits / supplements list) | App Functionality | Yes | No |
| Photos (optional) | App Functionality | Yes | No |
| Crash Data (if Sentry on) | App Functionality | No | No |
| Performance Data (if any) | App Functionality | No | No |

**Tracking:** No ATT tracking for ads MVP → **No** tracking.

## Google Play Data safety — suggested

| Data type | Collected | Shared | Optional | Purpose |
|-----------|-----------|--------|----------|---------|
| Email | Yes | No* | No | Account management |
| User IDs | Yes | No* | No | Account management |
| Health info (app-defined habits) | Yes | No* | No | App functionality |
| Photos | Yes | No* | Yes | App functionality |
| App interactions | Yes | No* | No | App functionality |
| Crash logs | Yes (if Sentry) | With Sentry as processor | Yes (config) | Analytics / stability |

\* “Shared” = sold or used by third parties for their own purposes. Processors (Supabase, Expo, Sentry) are service providers — describe in privacy policy; mark shared only if required by console definitions.

## Encryption & deletion

| Console question | Answer |
|------------------|--------|
| Data encrypted in transit | Yes (TLS) |
| Users can request deletion | Yes — in-app account delete + policy contact |
| Account deletion | Settings → 계정 삭제 → Edge purge |

## Review notes

- Health category is **habit/supplement tracking**, not clinical records.  
- Align store text with KD31 Trust copy.  
- Confirm Supabase region for **data location** answers (국외 이전).

---

*Counsel + PO approve before submit.*
