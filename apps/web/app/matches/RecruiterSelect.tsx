"use client";

import { useRouter } from "next/navigation";
import styles from "./matches.module.css";

type Recruiter = { id: string; name: string | null; email: string | null };

export function RecruiterSelect({
  recruiters,
  currentId,
}: {
  recruiters: Recruiter[];
  currentId: string | null;
}) {
  const router = useRouter();
  return (
    <select
      className={styles.recruiterSelect}
      value={currentId ?? ""}
      onChange={(e) =>
        router.push(
          e.target.value ? `/matches?recruiter=${e.target.value}` : "/matches"
        )
      }
    >
      <option value="">Select a recruiter…</option>
      {recruiters.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name ?? r.email ?? r.id}
        </option>
      ))}
    </select>
  );
}
