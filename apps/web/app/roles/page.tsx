import { prisma } from "@repo/db";
import { Prisma, WorkArrangement } from "@repo/db";
import Link from "next/link";
import { FilterPanel } from "./FilterPanel";
import styles from "./roles.module.css";

const ACTIVE_STATUSES = ["Matchmaking", "Draft", "On hold"];

const STATUS_COLORS: Record<string, string> = {
  Matchmaking: "badge-green",
  Draft: "badge-gray",
  "On hold": "badge-yellow",
};

const PRIORITY_COLORS: Record<string, string> = {
  High: "priority-high",
  Medium: "priority-medium",
  Low: "priority-low",
  Critical: "priority-critical",
  Urgent: "priority-urgent",
};

const PRIORITY_ORDER: Record<string, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

const TERMINAL_STATUSES = [
  "Rejected by client",
  "Accepted by client",
  "Placed",
  "Duplicate",
  "Left process in between",
  "Didn't accept the offer",
  "Accepted another offer",
  "Role already closed",
  "Not accepting offer",
  "Fake profile",
  "Already shared for other role",
  "Already in process/shared outside Squad",
  "Removed (Not fully fit for role)",
  "Role is a mismatch",
  "Role put on pause",
  "Shared for same role by another recruiter",
  "Another recruiter shared for same role",
];

type SearchParams = {
  status?: string;
  q?: string;
  arrangement?: string | string[];
  priority?: string | string[];
  us?: string;
  funnel?: string;
  posted?: string;
  sort?: string;
};

function toArray(val: string | string[] | undefined): string[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

async function getFunnelRoleIds(
  bucket: string
): Promise<string[] | null> {
  const [min, max] =
    bucket === "light"
      ? [0, 5]
      : bucket === "moderate"
        ? [5, 15]
        : bucket === "heavy"
          ? [15, 999999]
          : [null, null];

  if (min === null) return null;

  const rows = await prisma.$queryRaw<{ id: string; active_count: bigint }[]>`
    SELECT r.id, COALESCE(apps.cnt, 0) AS active_count
    FROM "Role" r
    LEFT JOIN (
      SELECT "roleId", COUNT(*) AS cnt
      FROM "CandidateApplication"
      WHERE "deletedAt" IS NULL
        AND "internalStatus" NOT IN (${Prisma.join(TERMINAL_STATUSES)})
      GROUP BY "roleId"
    ) apps ON apps."roleId" = r.id
    WHERE r."deletedAt" IS NULL
      AND COALESCE(apps.cnt, 0) >= ${min}
      AND COALESCE(apps.cnt, 0) < ${max}
  `;

  return rows.map((r) => r.id);
}

async function getActiveCounts(
  roleIds: string[]
): Promise<Map<string, number>> {
  if (roleIds.length === 0) return new Map();

  const rows = await prisma.$queryRaw<{ role_id: string; cnt: bigint }[]>`
    SELECT "roleId" AS role_id, COUNT(*) AS cnt
    FROM "CandidateApplication"
    WHERE "deletedAt" IS NULL
      AND "roleId" IN (${Prisma.join(roleIds)})
      AND "internalStatus" NOT IN (${Prisma.join(TERMINAL_STATUSES)})
    GROUP BY "roleId"
  `;

  return new Map(rows.map((r) => [r.role_id, Number(r.cnt)]));
}

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  const status = params.status;
  const q = params.q;
  const arrangements = toArray(params.arrangement) as WorkArrangement[];
  const priorities = toArray(params.priority);
  const usOnly = params.us === "1";
  const funnelBucket = params.funnel ?? "";
  const posted = params.posted ?? "";
  const sort = params.sort ?? "";

  const postedDate =
    posted === "3m"
      ? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
      : posted === "6m"
        ? new Date(Date.now() - 180 * 24 * 60 * 60 * 1000)
        : null;

  const funnelIds = funnelBucket
    ? await getFunnelRoleIds(funnelBucket)
    : null;

  const where: Prisma.RoleWhereInput = {
    deletedAt: null,
    statusInternal: status ? status : { in: ACTIVE_STATUSES },
    ...(q
      ? {
          OR: [
            { role: { contains: q, mode: "insensitive" } },
            { Company: { name: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
    ...(arrangements.length > 0
      ? { RoleLocation: { some: { workArrangement: { in: arrangements } } } }
      : {}),
    ...(usOnly
      ? { RoleLocation: { some: { Location: { countryCode: "US" } } } }
      : {}),
    ...(priorities.length > 0 ? { rolePriority: { in: priorities } } : {}),
    ...(postedDate ? { createdAt: { gte: postedDate } } : {}),
    ...(funnelIds !== null ? { id: { in: funnelIds } } : {}),
  };

  const orderBy: Prisma.RoleOrderByWithRelationInput[] =
    sort === "newest"
      ? [{ createdAt: "desc" }]
      : [{ createdAt: "desc" }];

  const roles = await prisma.role.findMany({
    where,
    include: {
      Company: { select: { name: true } },
      RoleLocation: {
        select: { workArrangement: true, remoteScope: true },
        take: 1,
      },
    },
    orderBy,
    take: 200,
  });

  // client-side sort for priority and funnel (needs computed values)
  let activeCountMap: Map<string, number> = new Map();
  if (sort === "funnel") {
    activeCountMap = await getActiveCounts(roles.map((r) => r.id));
  }

  const sorted = [...roles].sort((a, b) => {
    if (sort === "funnel") {
      return (activeCountMap.get(a.id) ?? 0) - (activeCountMap.get(b.id) ?? 0);
    }
    if (sort === "newest") return 0; // already ordered by db
    // default: priority then newest
    const pa = PRIORITY_ORDER[a.rolePriority ?? ""] ?? 99;
    const pb = PRIORITY_ORDER[b.rolePriority ?? ""] ?? 99;
    if (pa !== pb) return pa - pb;
    return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  });

  const counts = await prisma.role.groupBy({
    by: ["statusInternal"],
    where: { deletedAt: null, statusInternal: { in: ACTIVE_STATUSES } },
    _count: true,
  });

  const countByStatus = Object.fromEntries(
    counts.map((c) => [c.statusInternal ?? "", c._count])
  );
  const total = Object.values(countByStatus).reduce((a, b) => a + b, 0);

  const arrangementLabel: Record<string, string> = {
    REMOTE: "Remote",
    HYBRID: "Hybrid",
    ONSITE: "On-site",
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Open Roles</h1>
        <p className={styles.subtitle}>{total} active roles</p>
      </header>

      <div className={styles.toolbar}>
        <form className={styles.searchForm}>
          <input
            name="q"
            defaultValue={q}
            placeholder="Search roles or companies…"
            className={styles.search}
          />
          {status && <input type="hidden" name="status" value={status} />}
          {arrangements.map((a) => (
            <input key={a} type="hidden" name="arrangement" value={a} />
          ))}
          {priorities.map((p) => (
            <input key={p} type="hidden" name="priority" value={p} />
          ))}
          {usOnly && <input type="hidden" name="us" value="1" />}
          {funnelBucket && (
            <input type="hidden" name="funnel" value={funnelBucket} />
          )}
          {posted && <input type="hidden" name="posted" value={posted} />}
          {sort && <input type="hidden" name="sort" value={sort} />}
        </form>

        <nav className={styles.filters}>
          <Link
            href="/roles"
            className={`${styles.filter} ${!status ? styles.filterActive : ""}`}
          >
            All <span className={styles.count}>{total}</span>
          </Link>
          {ACTIVE_STATUSES.map((s) => (
            <Link
              key={s}
              href={`/roles?status=${encodeURIComponent(s)}`}
              className={`${styles.filter} ${status === s ? styles.filterActive : ""}`}
            >
              {s}{" "}
              <span className={styles.count}>{countByStatus[s] ?? 0}</span>
            </Link>
          ))}
        </nav>
      </div>

      <FilterPanel />

      <p className={styles.resultCount}>
        {sorted.length === 200 ? "200+" : sorted.length} role
        {sorted.length !== 1 ? "s" : ""}
      </p>

      <div className={styles.grid}>
        {sorted.length === 0 && (
          <p className={styles.empty}>No roles match these filters.</p>
        )}
        {sorted.map((role) => {
          const loc = role.RoleLocation[0];
          const activeCount = activeCountMap.get(role.id);
          return (
            <Link
              key={role.id}
              href={`/roles/${role.id}`}
              className={styles.card}
            >
              <div className={styles.cardTop}>
                <div>
                  <p className={styles.company}>
                    {role.Company?.name ?? "—"}
                  </p>
                  <h2 className={styles.roleName}>
                    {role.role ?? "Untitled"}
                  </h2>
                </div>
                <div className={styles.badges}>
                  {role.statusInternal && (
                    <span
                      className={`${styles.badge} ${styles[STATUS_COLORS[role.statusInternal] ?? "badge-gray"]}`}
                    >
                      {role.statusInternal}
                    </span>
                  )}
                  {role.rolePriority && (
                    <span
                      className={`${styles.priority} ${styles[PRIORITY_COLORS[role.rolePriority] ?? ""]}`}
                    >
                      {role.rolePriority}
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.meta}>
                {role.comp && (
                  <span className={styles.metaItem}>
                    <span className={styles.metaIcon}>$</span>
                    {role.comp.length > 60
                      ? role.comp.slice(0, 60) + "…"
                      : role.comp}
                  </span>
                )}
                {role.requiredLocation && (
                  <span className={styles.metaItem}>
                    <span className={styles.metaIcon}>📍</span>
                    {role.requiredLocation}
                  </span>
                )}
                {loc && (
                  <span className={styles.metaItem}>
                    <span className={styles.metaIcon}>🏢</span>
                    {arrangementLabel[loc.workArrangement]}
                    {loc.remoteScope !== "NONE" &&
                      ` · ${loc.remoteScope === "WORLDWIDE" ? "Worldwide" : "Limited"}`}
                  </span>
                )}
                {sort === "funnel" && activeCount !== undefined && (
                  <span className={styles.metaItem}>
                    <span className={styles.metaIcon}>👥</span>
                    {activeCount} active in funnel
                  </span>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
