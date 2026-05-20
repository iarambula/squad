import { prisma } from "@repo/db";
import { Prisma } from "@repo/db";
import { PreferencesClient } from "./PreferencesClient";

export type Tag = { value: string; label: string };
export type Category = {
  id: string;
  label: string;
  popularCount: number;
  tags: Tag[];
};

const STATIC_CATEGORIES: Category[] = [
  {
    id: "arrangement",
    label: "Work Arrangement",
    popularCount: 3,
    tags: [
      { value: "arr:Remote", label: "Remote" },
      { value: "arr:Hybrid", label: "Hybrid" },
      { value: "arr:On-site", label: "On-site" },
    ],
  },
  {
    id: "location",
    label: "Location",
    popularCount: 5,
    tags: [
      { value: "loc:US", label: "United States" },
      { value: "loc:CA", label: "Canada" },
      { value: "loc:GB", label: "United Kingdom" },
      { value: "loc:SG", label: "Singapore" },
      { value: "loc:EU", label: "Europe" },
      { value: "loc:BR", label: "Brazil" },
      { value: "loc:DE", label: "Germany" },
      { value: "loc:FR", label: "France" },
      { value: "loc:MX", label: "Mexico" },
      { value: "loc:ES", label: "Spain" },
      { value: "loc:AR", label: "Argentina" },
      { value: "loc:HK", label: "Hong Kong" },
      { value: "loc:TW", label: "Taiwan" },
      { value: "loc:PL", label: "Poland" },
      { value: "loc:IN", label: "India" },
    ],
  },
  {
    id: "seniority",
    label: "Seniority",
    popularCount: 4,
    tags: [
      { value: "sen:Junior", label: "Junior" },
      { value: "sen:Mid-level", label: "Mid-level" },
      { value: "sen:Senior", label: "Senior" },
      { value: "sen:Staff", label: "Staff" },
      { value: "sen:Principal", label: "Principal" },
      { value: "sen:Tech Lead", label: "Tech Lead" },
    ],
  },
  {
    id: "role",
    label: "Role Type",
    popularCount: 5,
    tags: [
      { value: "role:Fullstack", label: "Fullstack" },
      { value: "role:Backend", label: "Backend" },
      { value: "role:Frontend", label: "Frontend" },
      { value: "role:AI/ML", label: "AI / ML" },
      { value: "role:Data Engineering", label: "Data Engineering" },
      { value: "role:DevOps/SRE", label: "DevOps / SRE" },
      { value: "role:Blockchain/Web3", label: "Blockchain / Web3" },
      { value: "role:Mobile", label: "Mobile" },
      { value: "role:Security", label: "Security" },
      { value: "role:Platform", label: "Platform" },
    ],
  },
  {
    id: "signals",
    label: "Signals",
    popularCount: 4,
    tags: [
      { value: "sig:high-payout", label: "High payout" },
      { value: "sig:light-funnel", label: "Light funnel" },
      { value: "sig:recently-posted", label: "Recently posted" },
      { value: "sig:new-york", label: "New York area" },
      { value: "sig:fast-client", label: "Fast-responding client" },
    ],
  },
];

async function buildCategories(): Promise<Category[]> {
  const [skillRows, companyRows] = await Promise.all([
    prisma.$queryRaw<{ name: string; freq: bigint }[]>`
      SELECT s.name, COUNT(*) AS freq
      FROM "Role" r
      JOIN LATERAL UNNEST(r."skills_fk_Skill") AS skill_id ON true
      JOIN "Skill" s ON s.id = skill_id
      WHERE r."deletedAt" IS NULL
        AND r."statusInternal" NOT IN ('Closed Won', 'Closed Lost')
        AND s.name IS NOT NULL
        AND s."deletedAt" IS NULL
      GROUP BY s.name
      ORDER BY freq DESC
      LIMIT 50
    `,
    prisma.$queryRaw<{ name: string; roles: bigint }[]>`
      SELECT c.name, COUNT(r.id) AS roles
      FROM "Company" c
      JOIN "Role" r ON r."companyId" = c.id
      WHERE r."deletedAt" IS NULL
        AND r."statusInternal" NOT IN ('Closed Won', 'Closed Lost')
        AND c.name IS NOT NULL
        AND c."deletedAt" IS NULL
      GROUP BY c.id, c.name
      ORDER BY roles DESC
      LIMIT 40
    `,
  ]);

  const techTags: Tag[] = skillRows.map((r) => ({
    value: `tech:${r.name}`,
    label: r.name,
  }));

  const companyTags: Tag[] = companyRows.map((r) => ({
    value: `co:${r.name}`,
    label: r.name,
  }));

  return [
    ...STATIC_CATEGORIES.slice(0, 2), // arrangement, location
    {
      id: "tech",
      label: "Tech Stack",
      popularCount: 8,
      tags: techTags,
    },
    ...STATIC_CATEGORIES.slice(2), // seniority, role, signals
    {
      id: "company",
      label: "Companies",
      popularCount: 8,
      tags: companyTags,
    },
  ];
}

export default async function PreferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ recruiter?: string }>;
}) {
  const { recruiter: recruiterId } = await searchParams;

  const [recruiters, categories] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null, active: true },
      select: { id: true, name: true, email: true, userType: true },
      orderBy: { name: "asc" },
    }),
    buildCategories(),
  ]);

  let initialSelected: string[] = [];
  if (recruiterId) {
    const user = await prisma.user.findUnique({
      where: { id: recruiterId },
      select: {
        locationPreference: true,
        rolePreferences: true,
        otherPreferences: true,
      },
    });
    if (user) {
      initialSelected = [
        ...user.locationPreference,
        ...user.rolePreferences,
        ...user.otherPreferences,
      ];
    }
  }

  return (
    <PreferencesClient
      recruiters={recruiters}
      categories={categories}
      initialSelected={initialSelected}
      currentRecruiterId={recruiterId ?? null}
    />
  );
}
