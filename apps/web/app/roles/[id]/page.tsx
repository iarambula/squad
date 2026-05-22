import { prisma } from "@repo/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import OpenAI from "openai";
import { deriveRoleTags, computeMatch, tagLabel } from "../../matches/tags";
import styles from "./role.module.css";

async function generateMatchExplanation(
  recruiterName: string | null,
  recruiterPrefs: string,
  roleName: string | null,
  companyName: string | null,
  location: string | null,
  comp: string | null,
  jdSnippet: string,
  matched: string[],
  score: number,
): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const openai = new OpenAI({ apiKey });
  const firstName = recruiterName?.split(" ")[0] ?? "this recruiter";

  const prompt = `You are a recruiting assistant for Squad, a hiring marketplace.

Recruiter: ${recruiterName ?? "Unknown"}
Their stated preferences: ${recruiterPrefs || "none specified"}

Role: ${roleName ?? "Untitled"} at ${companyName ?? "Unknown Company"}
Location: ${location ?? "Not specified"}
Compensation: ${comp ?? "Not specified"}
${jdSnippet ? `Role overview: ${jdSnippet}` : ""}

The tag-matching system found ${score} overlapping signal${score !== 1 ? "s" : ""}: ${matched.map(tagLabel).join(", ")}

Write exactly 2 sentences explaining why this role is a good match for ${firstName}. Be specific — reference their preferences and the role details directly. Do not use generic filler phrases.`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 150,
      temperature: 0.4,
    });
    return completion.choices[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

function parseRequirements(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {}
  return raw
    .split(/,\s*(?=Must have:|Nice to have:)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default async function RolePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ recruiter?: string }>;
}) {
  const [{ id }, { recruiter: recruiterId }] = await Promise.all([
    params,
    searchParams,
  ]);

  const [role, recruiterData] = await Promise.all([
    prisma.role.findUnique({
      where: { id },
      include: {
        Company: true,
        CandidateApplication: {
          where: { deletedAt: null },
          select: { internalStatus: true, stageWithClient: true },
        },
        RoleLocation: {
          include: {
            Location: { select: { countryCode: true, city: true } },
          },
        },
      },
    }),
    recruiterId
      ? prisma.user.findUnique({
          where: { id: recruiterId },
          select: {
            name: true,
            locationPreference: true,
            rolePreferences: true,
            otherPreferences: true,
          },
        })
      : Promise.resolve(null),
  ]);

  if (!role || role.deletedAt) notFound();

  const requirements = parseRequirements(role.requirementsStructured);
  const mustHave = requirements.filter((r) => r.startsWith("Must have:"));
  const niceToHave = requirements.filter((r) => r.startsWith("Nice to have:"));

  const applicationCount = role.CandidateApplication.length;
  const activeApps = role.CandidateApplication.filter(
    (a) =>
      a.internalStatus &&
      !["Rejected", "Withdrawn", "Closed"].includes(a.internalStatus)
  ).length;

  // AI match explanation — only when viewing as a specific recruiter
  let matchExplanation: string | null = null;
  let matchedTags: string[] = [];
  let matchScore = 0;

  if (recruiterId && recruiterData) {
    const allSkills = await prisma.skill.findMany({
      where: { deletedAt: null, name: { not: null } },
      select: { id: true, name: true },
    });
    const skillMap = new Map(allSkills.map((s) => [s.id, s.name!]));
    const roleTags = deriveRoleTags(role, skillMap, activeApps);
    const recruiterTags = [
      ...recruiterData.locationPreference,
      ...recruiterData.rolePreferences,
      ...recruiterData.otherPreferences,
    ];
    const match = computeMatch(recruiterTags, roleTags);
    matchedTags = match.matched;
    matchScore = match.score;

    if (matchScore > 0) {
      matchExplanation = await generateMatchExplanation(
        recruiterData.name,
        recruiterTags.join(", "),
        role.role,
        role.Company?.name ?? null,
        role.requiredLocation,
        role.comp,
        role.enhancedJd?.slice(0, 400) ?? "",
        matchedTags,
        matchScore,
      );
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.nav}>
        <Link
          href={recruiterId ? `/matches?recruiter=${recruiterId}` : "/roles"}
          className={styles.back}
        >
          ← {recruiterId ? "Back to matches" : "Back to roles"}
        </Link>
      </div>

      <div className={styles.layout}>
        <main className={styles.main}>
          <div className={styles.titleBlock}>
            <p className={styles.company}>{role.Company?.name ?? "—"}</p>
            <h1 className={styles.title}>{role.role ?? "Untitled Role"}</h1>
            <div className={styles.topBadges}>
              {role.statusInternal && (
                <span className={`${styles.badge} ${getStatusClass(role.statusInternal, styles)}`}>
                  {role.statusInternal}
                </span>
              )}
              {role.rolePriority && (
                <span className={`${styles.badge} ${styles.badgeGray}`}>
                  {role.rolePriority} Priority
                </span>
              )}
              {role.roleType && (
                <span className={`${styles.badge} ${styles.badgeGray}`}>
                  {role.roleType}
                </span>
              )}
            </div>
          </div>

          {matchExplanation && (
            <div className={styles.matchCallout}>
              <div className={styles.matchCalloutHeader}>
                <span>✦</span>
                <span>Why this matches {recruiterData?.name ?? "you"}</span>
              </div>
              <p className={styles.matchCalloutText}>{matchExplanation}</p>
              <div className={styles.matchCalloutTags}>
                {matchedTags.map((t) => (
                  <span key={t} className={styles.matchCalloutTag}>
                    {tagLabel(t)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(role.enhancedJd ?? role.Company?.companyOverview) && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Overview</h2>
              <p className={styles.prose}>
                {role.enhancedJd ?? role.Company?.companyOverview}
              </p>
            </section>
          )}

          {requirements.length > 0 && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Requirements</h2>
              {mustHave.length > 0 && (
                <div className={styles.reqGroup}>
                  <h3 className={styles.reqLabel}>Must Have</h3>
                  <ul className={styles.reqList}>
                    {mustHave.map((r, i) => (
                      <li key={i} className={styles.reqItem}>
                        {r.replace(/^Must have:\s*/i, "").replace(/\.\s*Priority:\s*\w+/i, "")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {niceToHave.length > 0 && (
                <div className={styles.reqGroup}>
                  <h3 className={styles.reqLabel}>Nice to Have</h3>
                  <ul className={`${styles.reqList} ${styles.reqListMuted}`}>
                    {niceToHave.map((r, i) => (
                      <li key={i} className={styles.reqItem}>
                        {r.replace(/^Nice to have:\s*/i, "").replace(/\.\s*Priority:\s*\w+/i, "")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {role.internalEvaluation && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Internal Notes</h2>
              <p className={styles.prose}>{role.internalEvaluation}</p>
            </section>
          )}
        </main>

        <aside className={styles.sidebar}>
          <div className={styles.sideCard}>
            <h3 className={styles.sideTitle}>Details</h3>
            <dl className={styles.dl}>
              {role.comp && (
                <>
                  <dt>Compensation</dt>
                  <dd>{role.comp}</dd>
                </>
              )}
              {role.maxCompensation && (
                <>
                  <dt>Max Comp</dt>
                  <dd>{role.maxCompensation}</dd>
                </>
              )}
              {role.requiredLocation && (
                <>
                  <dt>Location</dt>
                  <dd>{role.requiredLocation}</dd>
                </>
              )}
              {role.continents && (
                <>
                  <dt>Continents</dt>
                  <dd>{role.continents}</dd>
                </>
              )}
              {role.requiredOverlap && (
                <>
                  <dt>Overlap</dt>
                  <dd>{role.requiredOverlap}</dd>
                </>
              )}
              {role.ref && (
                <>
                  <dt>Ref</dt>
                  <dd>{role.ref}</dd>
                </>
              )}
              {role.internalId && (
                <>
                  <dt>Internal ID</dt>
                  <dd>#{role.internalId}</dd>
                </>
              )}
            </dl>
          </div>

          <div className={styles.sideCard}>
            <h3 className={styles.sideTitle}>Pipeline</h3>
            <dl className={styles.dl}>
              <dt>Total Applications</dt>
              <dd>{applicationCount}</dd>
              <dt>Active</dt>
              <dd>{activeApps}</dd>
              {role.totalSharedWithClient != null && (
                <>
                  <dt>Shared with Client</dt>
                  <dd>{role.totalSharedWithClient}</dd>
                </>
              )}
            </dl>
          </div>

          {role.Company && (
            <div className={styles.sideCard}>
              <h3 className={styles.sideTitle}>Company</h3>
              <dl className={styles.dl}>
                {role.Company.name && (
                  <>
                    <dt>Name</dt>
                    <dd>{role.Company.name}</dd>
                  </>
                )}
                {role.Company.segment && (
                  <>
                    <dt>Segment</dt>
                    <dd>{role.Company.segment}</dd>
                  </>
                )}
                {role.Company.clientPriority && (
                  <>
                    <dt>Client Priority</dt>
                    <dd>{role.Company.clientPriority}</dd>
                  </>
                )}
                {role.Company.companyUrl && (
                  <>
                    <dt>Website</dt>
                    <dd>
                      <a
                        href={role.Company.companyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.link}
                      >
                        {role.Company.companyUrl.replace(/^https?:\/\//, "")}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function getStatusClass(status: string, styles: Record<string, string>) {
  if (status === "Matchmaking") return styles.badgeGreen ?? "";
  if (status === "On hold") return styles.badgeYellow ?? "";
  return styles.badgeGray ?? "";
}
