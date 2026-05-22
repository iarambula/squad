import { prisma, Prisma } from "@repo/db";
import Link from "next/link";
import { RecruiterSelect } from "./RecruiterSelect";
import { deriveRoleTags, computeMatch, tagLabel } from "./tags";
import styles from "./matches.module.css";

const ACTIVE_STATUSES = ["Matchmaking", "Draft", "On hold"];

const TERMINAL_STATUSES = [
  "Rejected by client", "Accepted by client", "Placed", "Duplicate",
  "Left process in between", "Didn't accept the offer", "Accepted another offer",
  "Role already closed", "Not accepting offer", "Fake profile",
  "Already shared for other role", "Already in process/shared outside Squad",
  "Removed (Not fully fit for role)", "Role is a mismatch", "Role put on pause",
  "Shared for same role by another recruiter", "Another recruiter shared for same role",
];

const PRIORITY_ORDER: Record<string, number> = {
  Critical: 0, High: 1, Medium: 2, Low: 3,
};

function scoreColor(score: number, max: number): string {
  if (score === 0) return styles.scoreLow ?? "";
  const ratio = score / max;
  if (ratio >= 0.5) return styles.scoreHigh ?? "";
  if (ratio >= 0.25) return styles.scoreMid ?? "";
  return styles.scoreLow ?? "";
}

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ recruiter?: string }>;
}) {
  const { recruiter: recruiterId } = await searchParams;

  const recruiters = await prisma.user.findMany({
    where: { deletedAt: null, active: true },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });

  if (!recruiterId) {
    return (
      <div className={styles.page}>
        <div className={styles.header}>
          <div>
            <h1 className={styles.title}>Role Matches</h1>
            <p className={styles.subtitle}>
              Tag-overlap recommendations for each recruiter.
            </p>
          </div>
          <RecruiterSelect recruiters={recruiters} currentId={null} />
        </div>
        <div className={styles.emptyState}>
          Select a recruiter above to see their matched roles.
        </div>
      </div>
    );
  }

  const [user, allSkills, roles, appCountRows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: recruiterId },
      select: {
        name: true,
        locationPreference: true,
        rolePreferences: true,
        otherPreferences: true,
      },
    }),
    prisma.skill.findMany({
      where: { deletedAt: null, name: { not: null } },
      select: { id: true, name: true },
    }),
    prisma.role.findMany({
      where: { deletedAt: null, statusInternal: { in: ACTIVE_STATUSES } },
      include: {
        Company: { select: { name: true } },
        RoleLocation: {
          include: {
            Location: { select: { countryCode: true, city: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.$queryRaw<{ role_id: string; cnt: bigint }[]>`
      SELECT "roleId" AS role_id, COUNT(*) AS cnt
      FROM "CandidateApplication"
      WHERE "deletedAt" IS NULL
        AND "internalStatus" NOT IN (${Prisma.join(TERMINAL_STATUSES)})
      GROUP BY "roleId"
    `,
  ]);

  const skillMap = new Map(allSkills.map((s) => [s.id, s.name!]));
  const activeCountMap = new Map(
    appCountRows.map((r) => [r.role_id, Number(r.cnt)])
  );

  const recruiterTags = user
    ? [
        ...user.locationPreference,
        ...user.rolePreferences,
        ...user.otherPreferences,
      ]
    : [];

  const hasPreferences = recruiterTags.length > 0;

  // Score every role
  const scored = roles.map((role) => {
    const roleTags = deriveRoleTags(
      role,
      skillMap,
      activeCountMap.get(role.id) ?? 0
    );
    const match = computeMatch(recruiterTags, roleTags);
    return { role, roleTags, ...match };
  });

  // Sort: score desc → priority → newest
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const pa = PRIORITY_ORDER[a.role.rolePriority ?? ""] ?? 99;
    const pb = PRIORITY_ORDER[b.role.rolePriority ?? ""] ?? 99;
    if (pa !== pb) return pa - pb;
    return (
      (b.role.createdAt?.getTime() ?? 0) - (a.role.createdAt?.getTime() ?? 0)
    );
  });

  const maxScore = scored[0]?.score ?? 0;
  const matchedRoles = scored.filter((r) => r.score > 0);
  const unmatchedRoles = scored.filter((r) => r.score === 0);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Role Matches</h1>
          <p className={styles.subtitle}>
            {hasPreferences
              ? `${matchedRoles.length} role${matchedRoles.length !== 1 ? "s" : ""} overlap with ${user?.name ?? "this recruiter"}'s ${recruiterTags.length} preferences`
              : `${user?.name ?? "This recruiter"} has no preferences set`}
          </p>
        </div>
        <RecruiterSelect recruiters={recruiters} currentId={recruiterId} />
      </div>

      {!hasPreferences && (
        <div className={styles.noPrefs}>
          <p>No preferences have been set for this recruiter yet.</p>
          <Link href={`/preferences?recruiter=${recruiterId}`} className={styles.setPrefsLink}>
            Set preferences →
          </Link>
        </div>
      )}

      {hasPreferences && (
        <>
          <div className={styles.recruiterTags}>
            <span className={styles.recruiterTagsLabel}>Matching against:</span>
            {recruiterTags.map((t) => (
              <span key={t} className={styles.recruiterTag}>
                {tagLabel(t)}
              </span>
            ))}
          </div>

          <div className={styles.list}>
            {matchedRoles.map(({ role, score, matched, unmatched }) => (
              <Link
                key={role.id}
                href={`/roles/${role.id}?recruiter=${recruiterId}`}
                className={styles.card}
              >
                <div className={styles.cardLeft}>
                  <p className={styles.company}>
                    {role.Company?.name ?? "—"}
                  </p>
                  <h2 className={styles.roleName}>
                    {role.role ?? "Untitled"}
                  </h2>
                  <div className={styles.cardMeta}>
                    {role.comp && (
                      <span>
                        {role.comp.length > 50
                          ? role.comp.slice(0, 50) + "…"
                          : role.comp}
                      </span>
                    )}
                    {role.requiredLocation && (
                      <span>📍 {role.requiredLocation}</span>
                    )}
                  </div>
                </div>

                <div className={styles.cardRight}>
                  <div className={`${styles.score} ${scoreColor(score, maxScore)}`}>
                    <span className={styles.scoreNum}>{score}</span>
                    <span className={styles.scoreLabel}>
                      {score === 1 ? "match" : "matches"}
                    </span>
                  </div>

                  <div className={styles.tagRows}>
                    <div className={styles.matchedTags}>
                      {matched.map((t) => (
                        <span key={t} className={styles.tagMatched}>
                          {tagLabel(t)}
                        </span>
                      ))}
                    </div>
                    {unmatched.length > 0 && (
                      <div className={styles.unmatchedTags}>
                        {unmatched.slice(0, 4).map((t) => (
                          <span key={t} className={styles.tagUnmatched}>
                            {tagLabel(t)}
                          </span>
                        ))}
                        {unmatched.length > 4 && (
                          <span className={styles.tagUnmatched}>
                            +{unmatched.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {unmatchedRoles.length > 0 && (
            <details className={styles.unmatchedSection}>
              <summary className={styles.unmatchedSummary}>
                {unmatchedRoles.length} roles with no tag overlap
              </summary>
              <div className={styles.list}>
                {unmatchedRoles.slice(0, 20).map(({ role }) => (
                  <Link
                    key={role.id}
                    href={`/roles/${role.id}?recruiter=${recruiterId}`}
                    className={`${styles.card} ${styles.cardDim}`}
                  >
                    <div className={styles.cardLeft}>
                      <p className={styles.company}>
                        {role.Company?.name ?? "—"}
                      </p>
                      <h2 className={styles.roleName}>
                        {role.role ?? "Untitled"}
                      </h2>
                    </div>
                    <div className={styles.cardRight}>
                      <div className={`${styles.score} ${styles.scoreLow}`}>
                        <span className={styles.scoreNum}>0</span>
                        <span className={styles.scoreLabel}>matches</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
