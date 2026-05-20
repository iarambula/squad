export const SIG_LABELS: Record<string, string> = {
  "sig:high-payout": "High payout",
  "sig:light-funnel": "Light funnel",
  "sig:recently-posted": "Recently posted",
  "sig:new-york": "New York area",
  "sig:fast-client": "Fast-responding client",
};

export function tagLabel(tag: string): string {
  if (tag in SIG_LABELS) return SIG_LABELS[tag]!;
  const colon = tag.indexOf(":");
  return colon === -1 ? tag : tag.slice(colon + 1);
}

type RoleInput = {
  role: string | null;
  requiredLocation: string | null;
  createdAt: Date | null;
  skills_fk_Skill: string[];
  Company: { name: string | null } | null;
  RoleLocation: {
    workArrangement: string;
    Location: { countryCode: string | null; city: string | null } | null;
  }[];
};

export function deriveRoleTags(
  role: RoleInput,
  skillMap: Map<string, string>,
  activeAppCount: number
): string[] {
  const tags = new Set<string>();
  const title = (role.role ?? "").toLowerCase();
  const locationText = (role.requiredLocation ?? "").toLowerCase();

  // ── Work arrangement + geography ──────────────────────────────────────────
  for (const rl of role.RoleLocation) {
    if (rl.workArrangement === "REMOTE") tags.add("arr:Remote");
    else if (rl.workArrangement === "HYBRID") tags.add("arr:Hybrid");
    else if (rl.workArrangement === "ONSITE") tags.add("arr:On-site");

    const cc = rl.Location?.countryCode;
    if (cc) tags.add(`loc:${cc}`);
  }

  // ── Tech stack from skills array ──────────────────────────────────────────
  for (const skillId of role.skills_fk_Skill) {
    const name = skillMap.get(skillId);
    if (name) tags.add(`tech:${name}`);
  }

  // Tech hints from title (catches roles with no skills linked yet)
  if (title.includes("golang") || title.includes("go ") || title.includes(" go,"))
    tags.add("tech:Go (Golang)");
  if (title.includes("solidity")) tags.add("tech:Solidity");
  if (title.includes("rust")) tags.add("tech:Rust");
  if (title.includes("python")) tags.add("tech:Python");
  if (title.includes("react native")) tags.add("tech:React Native");
  if (title.includes("react")) tags.add("tech:React");
  if (title.includes("typescript")) tags.add("tech:Typescript");
  if (title.includes("node")) tags.add("tech:Node.js");
  if (title.includes("solana")) tags.add("tech:Solana");

  // ── Seniority ─────────────────────────────────────────────────────────────
  if (title.includes("junior") || title.includes("jr.")) tags.add("sen:Junior");
  if (title.includes("senior") || title.includes("sr.")) tags.add("sen:Senior");
  if (title.includes("staff")) tags.add("sen:Staff");
  if (title.includes("principal")) tags.add("sen:Principal");
  if (
    title.includes("tech lead") ||
    title.includes("technical lead") ||
    title.includes("engineering lead") ||
    title.includes("team lead") ||
    title.includes("vp eng") ||
    title.includes("cto")
  )
    tags.add("sen:Tech Lead");
  if (title.includes("mid-level") || title.includes("mid level"))
    tags.add("sen:Mid-level");

  // ── Role type ─────────────────────────────────────────────────────────────
  if (
    title.includes("frontend") ||
    title.includes("front-end") ||
    title.includes("front end") ||
    title.includes("ui engineer")
  )
    tags.add("role:Frontend");

  if (
    title.includes("backend") ||
    title.includes("back-end") ||
    title.includes("back end")
  )
    tags.add("role:Backend");

  if (
    title.includes("fullstack") ||
    title.includes("full-stack") ||
    title.includes("full stack")
  )
    tags.add("role:Fullstack");

  if (
    title.includes("machine learning") ||
    title.includes("ml engineer") ||
    title.includes("ai engineer") ||
    title.includes("data scientist") ||
    title.includes("llm") ||
    title.includes("ai agent")
  )
    tags.add("role:AI/ML");

  if (title.includes("data engineer")) tags.add("role:Data Engineering");

  if (
    title.includes("devops") ||
    title.includes("sre") ||
    title.includes("site reliability") ||
    title.includes("platform engineer") ||
    title.includes("cloud engineer") ||
    title.includes("infrastructure")
  )
    tags.add("role:DevOps/SRE");

  if (
    title.includes("blockchain") ||
    title.includes("web3") ||
    title.includes("defi") ||
    title.includes("solidity") ||
    title.includes("crypto") ||
    title.includes("protocol engineer") ||
    title.includes("smart contract")
  )
    tags.add("role:Blockchain/Web3");

  if (
    title.includes("mobile") ||
    title.includes("ios") ||
    title.includes("android") ||
    title.includes("react native")
  )
    tags.add("role:Mobile");

  if (title.includes("security")) tags.add("role:Security");
  if (title.includes("platform")) tags.add("role:Platform");

  // ── Company ───────────────────────────────────────────────────────────────
  if (role.Company?.name) tags.add(`co:${role.Company.name}`);

  // ── Signals ───────────────────────────────────────────────────────────────
  const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
  if (role.createdAt && role.createdAt > sixMonthsAgo)
    tags.add("sig:recently-posted");

  if (
    locationText.includes("new york") ||
    locationText.includes(" nyc") ||
    locationText.includes(", ny") ||
    title.includes("nyc") ||
    title.includes("new york")
  )
    tags.add("sig:new-york");

  if (activeAppCount < 5) tags.add("sig:light-funnel");

  return [...tags];
}

export function computeMatch(
  recruiterTags: string[],
  roleTags: string[]
): { score: number; matched: string[]; unmatched: string[] } {
  const roleSet = new Set(roleTags);
  const matched = recruiterTags.filter((t) => roleSet.has(t));
  const unmatched = recruiterTags.filter((t) => !roleSet.has(t));
  return { score: matched.length, matched, unmatched };
}
