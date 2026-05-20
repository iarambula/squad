"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useTransition } from "react";
import styles from "./roles.module.css";

const ARRANGEMENTS = [
  { value: "REMOTE", label: "Remote" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "ONSITE", label: "On-site" },
];

const PRIORITIES = [
  { value: "Critical", label: "Critical" },
  { value: "High", label: "High" },
  { value: "Medium", label: "Medium" },
  { value: "Low", label: "Low" },
];

export function FilterPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const update = useCallback(
    (updates: Record<string, string | string[] | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        params.delete(key);
        if (Array.isArray(value)) {
          value.forEach((v) => params.append(key, v));
        } else if (value !== null && value !== "") {
          params.set(key, value);
        }
      }
      startTransition(() => router.push(`/roles?${params.toString()}`));
    },
    [router, searchParams]
  );

  const toggleMulti = (key: string, value: string) => {
    const current = searchParams.getAll(key);
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    update({ [key]: next });
  };

  const arrangements = searchParams.getAll("arrangement");
  const priorities = searchParams.getAll("priority");
  const us = searchParams.get("us") === "1";
  const funnel = searchParams.get("funnel") ?? "";
  const posted = searchParams.get("posted") ?? "";
  const sort = searchParams.get("sort") ?? "";

  const hasFilters =
    arrangements.length > 0 ||
    priorities.length > 0 ||
    us ||
    funnel ||
    posted;

  return (
    <div className={styles.filterPanel}>
      <div className={styles.filterGroups}>
        <div className={styles.filterGroup}>
          <span className={styles.filterGroupLabel}>Arrangement</span>
          {ARRANGEMENTS.map(({ value, label }) => (
            <label key={value} className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={arrangements.includes(value)}
                onChange={() => toggleMulti("arrangement", value)}
                className={styles.checkbox}
              />
              {label}
            </label>
          ))}
        </div>

        <div className={styles.filterDivider} />

        <div className={styles.filterGroup}>
          <span className={styles.filterGroupLabel}>Priority</span>
          {PRIORITIES.map(({ value, label }) => (
            <label key={value} className={styles.checkLabel}>
              <input
                type="checkbox"
                checked={priorities.includes(value)}
                onChange={() => toggleMulti("priority", value)}
                className={styles.checkbox}
              />
              {label}
            </label>
          ))}
        </div>

        <div className={styles.filterDivider} />

        <div className={styles.filterGroup}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              checked={us}
              onChange={() => update({ us: us ? null : "1" })}
              className={styles.checkbox}
            />
            <span className={styles.filterGroupLabel}>US only</span>
          </label>
        </div>

        <div className={styles.filterDivider} />

        <div className={styles.filterGroup}>
          <span className={styles.filterGroupLabel}>Funnel load</span>
          <select
            value={funnel}
            onChange={(e) => update({ funnel: e.target.value || null })}
            className={styles.selectFilter}
          >
            <option value="">Any</option>
            <option value="light">Light (&lt;5 active)</option>
            <option value="moderate">Moderate (5–15)</option>
            <option value="heavy">Heavy (15+)</option>
          </select>
        </div>

        <div className={styles.filterDivider} />

        <div className={styles.filterGroup}>
          <span className={styles.filterGroupLabel}>Posted</span>
          <select
            value={posted}
            onChange={(e) => update({ posted: e.target.value || null })}
            className={styles.selectFilter}
          >
            <option value="">Any time</option>
            <option value="3m">Last 3 months</option>
            <option value="6m">Last 6 months</option>
          </select>
        </div>
      </div>

      <div className={styles.filterRight}>
        <div className={styles.filterGroup}>
          <span className={styles.filterGroupLabel}>Sort</span>
          <select
            value={sort}
            onChange={(e) => update({ sort: e.target.value || null })}
            className={styles.selectFilter}
          >
            <option value="">Priority</option>
            <option value="newest">Newest</option>
            <option value="funnel">Least saturated</option>
          </select>
        </div>

        {hasFilters && (
          <button
            onClick={() =>
              startTransition(() => {
                const params = new URLSearchParams(searchParams.toString());
                ["arrangement", "priority", "us", "funnel", "posted"].forEach(
                  (k) => params.delete(k)
                );
                router.push(`/roles?${params.toString()}`);
              })
            }
            className={styles.clearBtn}
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
