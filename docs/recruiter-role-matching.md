# Recruiter–Role Matching Platform

## Overview

The platform connects **recruiters** with **open roles**. Recruiters declare which **kinds of roles** they specialize in (e.g. engineering leadership, fintech sales, healthcare nursing). A **MatchingEngine** continuously pairs recruiters with relevant roles and records those pairings as **bookmarks** on the recruiter’s profile.

The system is event-driven at its core: recruiter lifecycle changes and new role ingestion both trigger matching runs that produce bookmarks.

**Related:** [Recruiter role selection criteria](./recruiter-role-selection-criteria.md) — roles recruiters target, selection criteria (company, location, payout, funnel load), and pain points. Informs future scoring and product UX beyond v1 role-kind matching.

**Roadmap:** [v2](#v2-future-work-and-improvements) (weighted tags, LLM tagging, company feedback, placement learning) → [longer term](#longer-term-profile-based-discovery-engine) (profile-based discovery from placement success).

---

## Goals

| Goal | Description |
|------|-------------|
| Relevance | Only surface roles that fit a recruiter’s declared specializations |
| Timeliness | New roles and new recruiters should receive matches quickly |
| Traceability | Every bookmark should be explainable (which rule, which role kind) |
| Idempotency | Re-running matching must not create duplicate bookmarks |

---

## Core Components

### Recruiters

A recruiter is a user of the platform who sources candidates for client companies.

**Responsibilities**

- Onboarding and profile completion
- Selecting one or more **role kinds** they specialize in
- Viewing and managing **bookmarked** roles

**Lifecycle**

```
created → onboarding → active → (optional) paused / deactivated
```

During onboarding, the recruiter must choose at least one role kind before the MatchingEngine considers them for matching.

---

### Roles

A role represents an open position sourced from clients, job boards, ATS integrations, or manual entry.

**Key attributes (conceptual)**

| Field | Purpose |
|-------|---------|
| `id` | Stable identifier |
| `title`, `company`, `location` | Display and search |
| `role_kind` | Taxonomy bucket used for matching (required) |
| `status` | e.g. `open`, `filled`, `closed` |
| `discovered_at` | When the role entered the system |

Only roles in `open` status participate in matching.

---

### MatchingEngine

A domain service (not a user-facing UI) that:

1. Accepts **match requests** triggered by domain events
2. Resolves **eligible recruiters** (or **eligible roles**, depending on trigger direction)
3. Evaluates match rules (primarily role-kind equality; extensible later)
4. Emits **bookmark** commands for each (recruiter, role) pair that passes

The engine is **stateless** with respect to business logic: all durable state lives in Recruiter and Role stores plus a Bookmark store.

**Match rule (v1)**

```
match(recruiter, role) :=
  recruiter.status = active
  AND role.status = open
  AND role.role_kind ∈ recruiter.role_kinds
  AND NOT exists(bookmark(recruiter.id, role.id))
```

Future versions may add scoring (seniority, geography, industry) while keeping v1 as a hard filter.

---

## Supporting Concepts

### Role kinds

A controlled vocabulary (taxonomy) shared across recruiters and roles. Examples: `engineering_manager`, `account_executive`, `registered_nurse`.

- Recruiters attach **many** role kinds (their specializations).
- Each role has **exactly one** role kind for matching purposes.

Role kinds are managed centrally so matching stays deterministic.

### Bookmarks

A bookmark is an association `(recruiter_id, role_id)` created by the MatchingEngine. It means “this role is relevant to this recruiter.”

| Property | Notes |
|----------|-------|
| Uniqueness | One bookmark per (recruiter, role) pair |
| Provenance | `source`: `onboarding_backfill` \| `new_role` \| `specialization_change` |
| Timestamps | `created_at`, optional `viewed_at` / `dismissed_at` for UX |

Bookmarks are the primary output of matching; recruiters interact with the product through bookmark lists.

---

## Workflows

### Workflow A: Recruiter onboarding

**Trigger:** Recruiter completes onboarding and saves role-kind specializations.

```mermaid
sequenceDiagram
    participant R as Recruiter (client)
    participant API as API / Recruiter Service
    participant DB as Data store
    participant Q as Event bus
    participant ME as MatchingEngine
    participant BS as Bookmark Service

    R->>API: Complete onboarding + select role kinds
    API->>DB: Persist recruiter + role_kinds
    API->>Q: RecruiterSpecializationsUpdated
    Q->>ME: Handle event
    ME->>DB: Query open roles where role_kind ∈ recruiter.role_kinds
    loop For each matching role
        ME->>BS: CreateBookmark(recruiter_id, role_id)
        BS->>DB: Insert bookmark (idempotent)
    end
    BS-->>R: Bookmarks available in feed (async or poll)
```

**Steps**

1. Recruiter is created and enters onboarding.
2. Recruiter selects role kinds they specialize in.
3. Recruiter service persists profile and publishes `RecruiterSpecializationsUpdated`.
4. MatchingEngine loads all **open** roles whose `role_kind` is in the recruiter’s set.
5. For each match, Bookmark service creates a bookmark (skip if already exists).
6. Recruiter sees bookmarked roles in their dashboard.

**Characteristics**

- Batch-oriented: one recruiter matched against many existing roles.
- Safe to run asynchronously; onboarding UX can show “finding roles for you.”

---

### Workflow B: New role discovered

**Trigger:** A new open role is ingested into the system.

```mermaid
sequenceDiagram
    participant Src as Role source (ATS / admin / scrape)
    participant RS as Role Service
    participant DB as Data store
    participant Q as Event bus
    participant ME as MatchingEngine
    participant BS as Bookmark Service

    Src->>RS: Ingest new role
    RS->>DB: Persist role (status=open, role_kind set)
    RS->>Q: RoleCreated
    Q->>ME: Handle event
    ME->>DB: Query active recruiters where role_kind ∈ recruiter.role_kinds
    loop For each matching recruiter
        ME->>BS: CreateBookmark(recruiter_id, role_id)
        BS->>DB: Insert bookmark (idempotent)
    end
```

**Steps**

1. Role enters the system with a valid `role_kind` and `open` status.
2. Role service publishes `RoleCreated` (or `RoleOpened` if previously closed).
3. MatchingEngine loads all **active** recruiters whose specializations include the role’s kind.
4. For each match, create bookmark idempotently.
5. Each affected recruiter’s bookmark feed updates.

**Characteristics**

- Fan-out: one role matched against many recruiters.
- Latency-sensitive: recruiters competing on hot roles benefit from fast matching.

---

### Workflow C: Specialization change (extension)

When an active recruiter adds or removes role kinds, re-run Workflow A logic:

- **Added kinds:** backfill bookmarks for open roles in new kinds.
- **Removed kinds:** optionally stop creating new bookmarks; existing bookmarks may remain or be archived (product decision).

Event: `RecruiterSpecializationsUpdated` (same as onboarding).

---

## Logical Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Client applications                       │
│              (recruiter onboarding, role feed, admin)            │
└────────────────────────────┬────────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────┐
│                         API / BFF layer                          │
└─┬──────────────────────┬──────────────────────┬─────────────────┘
  │                      │                      │
  ▼                      ▼                      ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────────┐
│  Recruiter   │  │    Role      │  │    Bookmark      │
│   Service    │  │   Service    │  │    Service       │
└──────┬───────┘  └──────┬───────┘  └────────▲─────────┘
       │                 │                     │
       │    publish      │    publish          │ commands
       └────────┬────────┴─────────┬───────────┘
                ▼                  ▼
         ┌─────────────────────────────────┐
         │         Event bus / queue        │
         │  RecruiterSpecializationsUpdated │
         │  RoleCreated / RoleOpened          │
         └─────────────────┬───────────────┘
                           ▼
                 ┌──────────────────┐
                 │  MatchingEngine   │
                 │  (worker / consumer)│
                 └──────────────────┘
```

**Service boundaries**

| Service | Owns | Publishes |
|---------|------|-----------|
| Recruiter | Recruiter profile, role-kind associations | `RecruiterSpecializationsUpdated` |
| Role | Role catalog, ingestion, status | `RoleCreated`, `RoleStatusChanged` |
| Bookmark | `(recruiter_id, role_id)` rows | — (downstream of matching) |
| MatchingEngine | Match rules, orchestration | Bookmark create commands (internal) |

---

## Data Model

```mermaid
erDiagram
    RECRUITER ||--o{ RECRUITER_ROLE_KIND : specializes_in
    ROLE_KIND ||--o{ RECRUITER_ROLE_KIND : ""
    ROLE_KIND ||--o{ ROLE : classifies
    RECRUITER ||--o{ BOOKMARK : has
    ROLE ||--o{ BOOKMARK : referenced_by

    RECRUITER {
        uuid id PK
        string status
        timestamp created_at
    }
    ROLE_KIND {
        string code PK
        string display_name
    }
    RECRUITER_ROLE_KIND {
        uuid recruiter_id FK
        string role_kind_code FK
    }
    ROLE {
        uuid id PK
        string role_kind_code FK
        string status
        string title
        timestamp discovered_at
    }
    BOOKMARK {
        uuid id PK
        uuid recruiter_id FK
        uuid role_id FK
        string source
        timestamp created_at
    }
```

**Indexes (recommended)**

- `role(role_kind_code, status)` — onboarding backfill queries
- `recruiter_role_kind(role_kind_code)` — new-role fan-out
- `bookmark(recruiter_id, role_id)` UNIQUE — idempotency
- `bookmark(recruiter_id, created_at DESC)` — recruiter feed

---

## MatchingEngine Implementation Notes

### Trigger matrix

| Event | Query direction | Filter |
|-------|-----------------|--------|
| `RecruiterSpecializationsUpdated` | Roles → recruiter | `role.status = open` AND `role.role_kind IN recruiter.role_kinds` |
| `RoleCreated` | Recruiters → role | `recruiter.status = active` AND `role.role_kind IN recruiter.role_kinds` |

### Idempotency

Bookmark creation uses `INSERT ... ON CONFLICT DO NOTHING` on `(recruiter_id, role_id)` or an application-level check. Retries and duplicate events must not create duplicate bookmarks.

### Ordering and concurrency

- Events for the same recruiter can be processed serially per partition key (`recruiter_id`).
- Events for the same role can be processed serially per `role_id`.
- Cross-entity parallelism is safe because bookmarks are uniquely keyed.

### Failure handling

| Failure | Behavior |
|---------|----------|
| Transient DB error | Retry with backoff; event remains in queue |
| Invalid role (missing kind) | Dead-letter; alert ops |
| Recruiter inactive | Skip silently |
| Bookmark service unavailable | Retry; do not ack event |

### Observability

- Counter: `matches_produced` by event type and role kind
- Histogram: matching latency per event
- Log: recruiter_id, role_id, rule version for each bookmark created

---

## API Sketch (internal)

**Recruiter service**

```
POST   /recruiters                    # create
PATCH  /recruiters/:id/specializations  # set role kinds → emits event
GET    /recruiters/:id/bookmarks      # list bookmarks (may delegate)
```

**Role service**

```
POST   /roles                         # ingest → emits RoleCreated
GET    /roles/:id
PATCH  /roles/:id/status
```

**Bookmark service**

```
POST   /bookmarks                     # internal; called by MatchingEngine
GET    /recruiters/:id/bookmarks
DELETE /bookmarks/:id                 # recruiter dismisses (optional)
```

---

## Non-Functional Considerations

| Concern | Approach |
|---------|----------|
| Scale (many roles) | Paginate backfill on onboarding; cursor-based role scan |
| Scale (many recruiters) | Partition `RoleCreated` handlers; batch bookmark inserts |
| Consistency | Eventual consistency between match and feed is acceptable (seconds) |
| Privacy | Recruiters only see bookmarks assigned to them |
| Taxonomy drift | Role kind changes require migration + optional re-match job |

---

## Future Extensions (near-term)

See [recruiter-role-selection-criteria.md](./recruiter-role-selection-criteria.md) for recruiter-reported signals (payout, funnel saturation, sellability, write-ups, CRM).

- **Role kind hierarchy:** Match `engineering` parent kind to all child kinds.
- **Scheduled re-match:** Nightly job for roles/recruiters that missed events during outages.
- **Notifications:** Push/email when new bookmarks arrive from Workflow B.

The items below are scoped for **v2** — tag-weighted scoring, LLM enrichment, company feedback, and learning from recruiter history. See [v2: Future work](#v2-future-work-and-improvements). **Longer term:** profile-based discovery from placement success — [Discovery engine](#longer-term-profile-based-discovery-engine).

---

## v2: Future work and improvements

v1 matches recruiters to roles primarily by **role kind** (hard filter) and, in the product prototype, by **tag overlap** (count of shared tags between recruiter preferences and role-derived tags). v2 evolves matching into a **weighted, explainable scoring system** fed by richer role metadata, recruiter feedback, and behavioral signals from saved and placed roles.

### Design principles

| Principle | v2 direction |
|-----------|----------------|
| Customizability | Per-recruiter weights on tags (and tag groups), not one global score |
| Explainability | Every bookmark/rank shows matched tags, weights applied, and contributing signals |
| Data quality | LLM-assisted tagging at ingest; human review optional for high-stakes roles |
| Learning | Saved and **placed** roles reinforce preference weights over time |
| Feedback loop | Company-level responsiveness from recruiters improves match and filter UX |

### 1. Weighted tags (customizable matching)

**Today:** `computeMatch` treats every recruiter preference tag equally (binary present/absent on the role).

**v2:** Each recruiter preference tag carries a **weight** (default 1.0; recruiter-adjustable in preferences UI). Optional **group weights** (e.g. all `tech:*` tags share a “stack importance” multiplier).

**Scoring sketch**

```
score(recruiter, role) =
  Σ (weight(tag) × match(tag, role.tags))     # preference overlap
  + Σ (signal_weight(sig) × role.has(sig))    # platform signals, e.g. sig:fast-client
  + company_responsiveness_bonus(role.company)
  - penalties (dismissed similar, stale role, saturated funnel)
```

- **Hard filters** remain for out-of-scope roles (wrong role kind, closed role, explicit blocklist).
- **Soft scoring** ranks open roles within the eligible set; feed shows top-N by score with breakdown.
- Store weights in `recruiter_tag_preference(recruiter_id, tag, weight)` (or JSON blob on profile with versioned schema).

**Product:** Preferences page sliders or presets (“Prioritize payout”, “Prioritize light funnel”) map to weight bundles; advanced users edit per-tag weights.

### 2. LLM-assisted role tagging

**Today:** Tags are derived heuristically from title, skills, locations, and company name (`deriveRoleTags` in the web app).

**v2:** On role ingest (or async after `RoleCreated`), an **LLM tagging pipeline** reads the job description, structured fields (comp, level, team), and company context, then proposes tags from the controlled vocabulary (and optionally suggests new tags for taxonomy review).

```mermaid
flowchart LR
    subgraph ingest [Role ingest]
        JD[Job description + metadata]
        RS[Role Service]
    end

    subgraph tagger [LLM tagger]
        P[Prompt + taxonomy schema]
        LLM[LLM]
        V[Validator / dedupe]
    end

    subgraph store [Data]
        RT[(role_tags)]
        REV[Optional human review queue]
    end

    JD --> RS
    RS --> P
    P --> LLM
    LLM --> V
    V --> RT
    V -.->|low confidence| REV
    REV --> RT
```

**Implementation notes**

- **Controlled vocabulary:** Same prefixes as today (`tech:`, `sen:`, `role:`, `arr:`, `loc:`, `co:`, `sig:`) so matching stays deterministic; LLM outputs must map to allowed codes or land in a review queue.
- **Hybrid tags:** Keep rule-based tags for cheap, reliable fields (location codes, arrangement); LLM adds nuance (sellability, domain, “staff-plus IC”, industry).
- **Versioning:** `role_tags_source: heuristic | llm | merged` and `tagging_model_version` for re-run jobs when the taxonomy or model changes.
- **Idempotency:** Re-tag on JD update (`RoleUpdated`); diff tags and re-score affected bookmarks.

### 3. Company responsiveness feedback

Recruiters report whether a **company** (not just a role) is responsive — e.g. fast to review submissions, clear process, or slow / ghosting. This addresses a pain point in [selection criteria](./recruiter-role-selection-criteria.md) (“companies that are fast to respond”).

**Data model (conceptual)**

| Entity | Fields |
|--------|--------|
| `company_responsiveness_feedback` | `recruiter_id`, `company_id`, `rating` (responsive / neutral / unresponsive), `note`, `created_at` |
| Aggregated `company_signal` | Rolling score, sample size, last_updated |

**Uses**

1. **Matching engine:** Emit or boost `sig:fast-client` (and future `sig:slow-client`) from aggregated feedback; weight in recruiter preferences if they care about responsiveness.
2. **Filters:** Recruiter feed filter “Only responsive companies” independent of match score.
3. **Explainability:** “Matched because you prefer fast clients; 12 recruiters rated this company responsive.”

**Guardrails:** Require minimum feedback count before affecting global signals; decay old feedback; handle conflicting ratings.

### 4. Learning from saved and placed roles

Use recruiter **behavior** to refine preference weights without manual slider tuning.

| Signal | Meaning | v2 use |
|--------|---------|--------|
| **Saved / bookmarked** role | Interest, may place later | Mild positive boost to overlapping preference tags |
| **Placed** role (successful hire) | Strongest positive signal | **Higher** boost to tags shared with that role |
| **Dismissed** bookmark | Negative interest | Down-weight similar tags or companies (future) |

**Placed roles are stronger than saved:** Tags from roles the recruiter **placed** should increase weights on matching recruiter preference tags more than tags from roles they only saved. Example: three placed roles tagged `tech:Go` and `sen:Senior` → nudge weights for those tags upward on next preference sync or nightly job.

```mermaid
flowchart TB
    subgraph behavior [Recruiter behavior]
        SAVE[Saved / bookmarked roles]
        PLACE[Placed roles]
        PREF[Explicit preference tags + weights]
    end

    subgraph learn [Preference learning job]
        EX[Extract tags from role history]
        BL[Blend: explicit weights + learned deltas]
        CAP[Clamp / normalize weights]
    end

    subgraph match [MatchingEngine v2]
        SC[Weighted tag score]
        CO[Company responsiveness]
        OUT[Ranked bookmarks]
    end

    PREF --> BL
    SAVE --> EX
    PLACE --> EX
    EX --> BL
    BL --> CAP
    CAP --> SC
    PREF --> SC
    CO --> SC
    SC --> OUT
```

**Jobs**

- **On placement event:** `PlacementRecorded` → extract role tags → apply placement boost to recruiter tag weights (configurable cap per week).
- **Periodic reconcile:** Nightly job merges explicit preferences with learned weights; recruiter can reset to “manual only.”

### v2 logical architecture

End-to-end view of how v2 components connect to v1 services:

```mermaid
flowchart TB
    subgraph events [Domain events]
        E1[RecruiterSpecializationsUpdated]
        E2[RoleCreated / RoleUpdated]
        E3[PlacementRecorded]
        E4[CompanyFeedbackSubmitted]
    end

    subgraph services [Services]
        REC[Recruiter Service]
        ROLE[Role Service]
        TAG[Tagging Service - LLM + rules]
        FB[Company Feedback Service]
        LEARN[Preference Learning Worker]
        ME[MatchingEngine v2]
        BK[Bookmark Service]
    end

    subgraph data [Stores]
        RT[(role_tags)]
        RW[(recruiter_tag_weights)]
        CS[(company_signals)]
    end

    E2 --> ROLE
    ROLE --> TAG
    TAG --> RT

    E1 --> REC
    E3 --> LEARN
    E4 --> FB
    FB --> CS

    LEARN --> RW
    REC --> RW

    E1 --> ME
    E2 --> ME
    E3 --> ME
    RT --> ME
    RW --> ME
    CS --> ME
    ME --> BK
```

### v2 roadmap (suggested phasing)

| Phase | Deliverable | Depends on |
|-------|-------------|------------|
| **2a** | Per-tag weights in preferences + weighted `computeMatch` | Tag vocabulary stable |
| **2b** | LLM role tagger async on ingest + merge with heuristics | Tagging service, prompt/taxonomy |
| **2c** | Company responsiveness feedback UI + aggregation | Company entity on roles |
| **2d** | Placement/save → weight learning job | Placement events in data model |
| **2e** | Ranked feed, filters (responsiveness), score breakdown in UI | 2a–2d |

### Open questions

- **Taxonomy governance:** Who approves LLM-suggested tags outside the vocabulary?
- **Cold start:** New recruiters rely on explicit preferences until placement/save history exists.
- **Privacy / bias:** Aggregated company scores need enough volume; show uncertainty when sample size is low.
- **Re-match scope:** JD or tag change triggers full re-score vs. incremental bookmark updates.

### Related docs

- [Recruiter role selection criteria](./recruiter-role-selection-criteria.md) — qualitative signals that map to tags and weights (payout, funnel, location, responsiveness).
- Prototype tag derivation: `apps/web/app/matches/tags.ts` (`deriveRoleTags`, `computeMatch`).

---

## Longer term: Profile-based discovery engine

Beyond v2’s **explicit preferences + weighted tags**, Squad can learn **which kinds of roles each recruiter actually wins on** and use that to **discover** new opportunities—not only roles that match stated preferences, but roles whose **profile** resembles roles this recruiter (or similar recruiters) has placed successfully.

This is a shift from **declared fit** (“I want senior Go in NYC”) to **demonstrated fit** (“this recruiter closes staff-level backend roles at growth-stage fintechs”).

### Matching vs discovery

| | Matching (v1–v2) | Discovery (longer term) |
|--|------------------|-------------------------|
| **Question** | Does this role satisfy filters and preferences? | Is this recruiter likely to **place** this role, given history? |
| **Inputs** | Role kinds, tags, weights, signals | **Recruiter profile** × **role profile** from outcomes |
| **Output** | Eligible bookmarks, ranked by preference overlap | **Suggestions** with confidence and rationale (“similar to 3 placements”) |
| **Cold start** | Role kinds + manual preferences | Weak until placement volume exists; falls back to v2 matching |

Matching remains the **safety net** (hard filters, taxonomy). Discovery **ranks and expands** the candidate set inside—or slightly outside—those bounds.

### Profiles

A **profile** is a compact representation of “what this recruiter is good at” or “what this role is like,” built from structured tags and richer features accumulated over time.

**Recruiter profile** (examples of features)

- Tag distribution from **placed** roles (weighted higher than saves)
- Companies and industries with placements
- Seniority band, stack, arrangement, geography histograms
- Velocity metrics: time-to-place, submit-to-offer rate by segment
- Explicit preferences from v2 (merged, not replaced)

**Role profile** (examples of features)

- Role tags (heuristic + LLM from v2)
- Company stage, size, brand signals
- Comp band, funnel load, responsiveness signals
- JD embedding or summary facets (domain, team shape, sellability)

Profiles can start as **tag histograms + aggregates** (interpretable, explainable) and evolve toward **embeddings** stored in a vector index when volume and quality justify it.

```mermaid
flowchart LR
    subgraph history [Historical outcomes]
        PL[Placements]
        SV[Saves / bookmarks]
        DIS[Dismissals / no-go]
    end

    subgraph profiles [Profile builder]
        RP[Recruiter profile]
        ROP[Role profile]
    end

    subgraph index [Discovery index]
        VEC[(Similarity index)]
        AFF[Affinities recruiter ↔ role cluster]
    end

    subgraph suggest [Discovery engine]
        Q[New open role]
        SIM[Similarity + success prior]
        SUG[Suggestions for recruiter]
    end

    PL --> RP
    SV --> RP
    PL --> ROP
    Q --> ROP
    RP --> AFF
    ROP --> VEC
    ROP --> AFF
    AFF --> SIM
    VEC --> SIM
    SIM --> SUG
```

### Core idea: success-conditioned similarity

If recruiter **R** has a strong track record placing roles with profile **P** (e.g. `sen:Staff`, `tech:Go`, `co:Series-B-Fintech`, hybrid NYC), then a **new** role whose profile is near **P** should surface as a **discovery suggestion** even when:

- R never explicitly tagged `sen:Staff`, or
- The role is a novel company name but similar facet vector.

**Affinity score (conceptual)**

```
discovery_score(R, role) =
  similarity(recruiter_profile(R), role_profile(role))
  × placement_success_prior(R, cluster(role))   # how often R wins in this neighborhood
  × global_placeability(role)                    # optional: role is placeable on platform
```

- **similarity:** cosine / Jaccard on tag weights, or embedding distance.
- **placement_success_prior:** fraction of R’s placements in the same cluster vs. attempts; boosts clusters where R actually closes.
- Combine with v2 **preference score** for a single ranked feed, or separate tabs: “Matches your preferences” vs. “Recommended from your wins.”

### Cross-recruiter signal (optional)

With enough data and privacy guardrails, **collaborative** discovery helps cold start and sparse segments:

- “Recruiters with a similar placement profile to you also placed roles like this.”
- Use only aggregated clusters, minimum k-anonymity, and opt-out for competitive segments.

Individual demonstrated fit stays primary; cross-recruiter signal is a **boost**, not the only story.

### Discovery workflows

**Workflow D: New role → discovery fan-out**

After v2 tagging, compute `role_profile`. Query recruiters whose profile affinity exceeds a threshold (not only role-kind equality). Emit **discovery suggestions** (distinct from rule-based bookmarks if product wants separate provenance: `source: discovery`).

**Workflow E: Recruiter placement → profile refresh**

On `PlacementRecorded`, rebuild recruiter profile and update affinities. Re-score open roles for that recruiter asynchronously (“new roles you might win”).

**Workflow F: Periodic discovery sweep**

Nightly job: for each active recruiter with sufficient placement history, find open roles in top affinity clusters not yet bookmarked; cap suggestions per day to avoid noise.

```mermaid
sequenceDiagram
    participant PL as Placement / behavior events
    participant PB as Profile Builder
    participant DE as Discovery Engine
    participant FE as Feed / notifications

    PL->>PB: PlacementRecorded
    PB->>PB: Update recruiter + role profiles
    PB->>DE: Refresh affinities
    DE->>DE: Score open roles vs profile
    DE->>FE: discovery_suggestions (ranked, explainable)
    Note over FE: "Similar to your Staff Go placements at 2 fintechs"
```

### Explainability (required for trust)

Each discovery suggestion should cite **evidence**, not a black box:

- “Similar to roles you placed: [Role A], [Role B]”
- Shared facets: tags or clusters with highest overlap
- Confidence band when sample size is small (“limited history in this segment”)

Recruiters can **accept** (save), **dismiss**, or **not for me**—feeding back into profile learning and negative filters (same dismiss pipeline as v2).

### Dependencies on v2

| v2 capability | Why discovery needs it |
|---------------|-------------------------|
| Rich role tags (LLM + rules) | Stable `role_profile` features |
| Placement events + history | Ground truth for success-conditioned scoring |
| Weighted preferences | Fallback ranking and hybrid feeds |
| Company signals | Features in role profile; filters |

Discovery is not a substitute for taxonomy and tags—it **compresses placement history** on top of them.

### Suggested phasing (longer term)

| Phase | Deliverable |
|-------|-------------|
| **3a** | Profile builder from placements (tag histograms per recruiter) |
| **3b** | Role–recruiter similarity + “similar to your placements” in feed |
| **3c** | Cluster-level success priors + discovery fan-out on `RoleCreated` |
| **3d** | Embeddings + vector index for JD-level similarity (optional) |
| **3e** | Cross-recruiter collaborative suggestions with privacy controls |

### Open questions

- **Minimum placements** before discovery overrides preference-only matching for a recruiter.
- **Outside preference box:** How far can discovery suggest roles outside declared tags (explore vs. annoy)?
- **Fairness:** Ensure discovery does not starve new recruiters or niche specialists without history.
- **Client confidentiality:** Placement-derived profiles must not leak one client’s hiring patterns to competing recruiters inappropriately.
- **Evaluation:** Offline metrics (precision@k on held-out placements) vs. online save/place rate on discovery suggestions.

---

## Summary

| Component | Role |
|-----------|------|
| **Recruiters** | Users with role-kind specializations; consume bookmarks |
| **Roles** | Open positions classified by role kind; matching input |
| **MatchingEngine** | Reacts to recruiter and role events; applies role-kind rules; drives bookmark creation |

Two symmetric workflows—**recruiter onboarded** and **new role found**—share the same matching rule and bookmark output, differing only in query direction and triggering event.
