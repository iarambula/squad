# Recruiter role selection criteria

Qualitative notes on how recruiters decide **which roles to recruit for**, beyond platform matching by role kind. Use this to inform scoring, filters, and product UX. For system architecture (MatchingEngine, bookmarks, events), see [recruiter-role-matching.md](./recruiter-role-matching.md).

---

## Roles a recruiter might be interested in

- Software engineers
- Data engineers
- ML engineers
- AI engineers

---

## Selection criteria

When choosing which roles to work, recruiters weigh:

### Company and sellability

- Companies they are personally interested in.
- The company the role is for (employer brand / name recognition).
- How **sellable** the opportunity is to candidates — e.g. “I want companies that are easy to talk about.”

### Location

- **US-based** roles.
- **New York** (or NY metro) where relevant.
- **Hybrid** arrangements (vs. fully remote or on-site).

### Payout

- Prefer **highest payout** (recruiter compensation / fee for the placement).

### Interview funnel health

- Avoid **saturated** funnels.
- Want a clear **indicator** of load — e.g. number of candidates currently interviewing.
- On Squad: use **pipeline visibility** per role to show funnel state.

### Supply and client behavior

- **How many roles are open** (at the company or in a related set of reqs).
- Companies that are **fast to respond**.

### Relevancy and freshness

- **Date posted** and how old the role is — stale reqs are deprioritized.

---

## Pain points

### Candidate write-ups

Recruiters spend time on **candidate write-ups** for clients. Typical content:

- Why is this person a good fit for your company?
- Compensation
- Location
- Why they are looking for a new role

**Current workaround:** throw context into Claude and edit the result.

### CRM and pipeline visibility

- Hard to see **where candidates sit** across multiple open jobs.
- Want a **built-in CRM** (or Squad-native view) that makes pipeline state easy to visualize.

---

## Mapping to platform capabilities

| Recruiter need | Possible Squad surface |
|----------------|-------------------------|
| Role-kind fit | MatchingEngine + bookmarks ([recruiter-role-matching.md](./recruiter-role-matching.md)) |
| Funnel saturation | Pipeline per role (candidates in active stages / count interviewing) |
| Payout / sellability / location | Role metadata + recruiter preferences → scored bookmarks |
| Freshness | Posted date / role age on feed |
| Write-ups | AI-assisted or templated submission per candidate × role |
| Cross-job candidate state | Built-in CRM / pipeline board across open jobs |
| Company responsiveness | Recruiter feedback → company signals; match boost or feed filter ([v2 plan](./recruiter-role-matching.md#v2-future-work-and-improvements)) |
| Weighted preferences / placement learning | Per-tag weights; placed roles boost preference tags ([v2 plan](./recruiter-role-matching.md#v2-future-work-and-improvements)) |
| “Roles you’re likely to place” | Profile-based discovery from placement success ([longer-term plan](./recruiter-role-matching.md#longer-term-profile-based-discovery-engine)) |
