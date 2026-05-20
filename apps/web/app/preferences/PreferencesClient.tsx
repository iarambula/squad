"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { savePreferences } from "./actions";
import type { Category } from "./page";
import styles from "./preferences.module.css";

type Recruiter = {
  id: string;
  name: string | null;
  email: string | null;
  userType: string | null;
};

type Props = {
  recruiters: Recruiter[];
  categories: Category[];
  initialSelected: string[];
  currentRecruiterId: string | null;
};

export function PreferencesClient({
  recruiters,
  categories,
  initialSelected,
  currentRecruiterId,
}: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(
    new Set(initialSelected)
  );
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle"
  );
  const [, startTransition] = useTransition();

  const toggle = (value: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
    if (saveState === "saved") setSaveState("idle");
  };

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRecruiterChange = (id: string) => {
    startTransition(() =>
      router.push(id ? `/preferences?recruiter=${id}` : "/preferences")
    );
  };

  const handleSave = async () => {
    if (!currentRecruiterId) return;
    setSaveState("saving");
    await savePreferences(currentRecruiterId, [...selected]);
    setSaveState("saved");
  };

  const totalSelected = selected.size;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Recruiter Preferences</h1>
          <p className={styles.subtitle}>
            Tag the kinds of roles and signals that matter to this recruiter.
          </p>
        </div>

        <div className={styles.headerActions}>
          <select
            className={styles.recruiterSelect}
            value={currentRecruiterId ?? ""}
            onChange={(e) => handleRecruiterChange(e.target.value)}
          >
            <option value="">Select a recruiter…</option>
            {recruiters.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name ?? r.email ?? r.id}
              </option>
            ))}
          </select>

          {currentRecruiterId && (
            <button
              onClick={handleSave}
              disabled={saveState === "saving"}
              className={`${styles.saveBtn} ${saveState === "saved" ? styles.saveBtnSaved : ""}`}
            >
              {saveState === "saving"
                ? "Saving…"
                : saveState === "saved"
                  ? "Saved ✓"
                  : totalSelected > 0
                    ? `Save ${totalSelected} preference${totalSelected !== 1 ? "s" : ""}`
                    : "Save"}
            </button>
          )}
        </div>
      </div>

      {!currentRecruiterId && (
        <div className={styles.emptyState}>
          Select a recruiter above to view or edit their preferences.
        </div>
      )}

      {currentRecruiterId && (
        <div className={styles.categories}>
          {categories.map((cat) => {
            const isExpanded = expanded.has(cat.id);
            const visible = isExpanded
              ? cat.tags
              : cat.tags.slice(0, cat.popularCount);
            const hiddenCount = cat.tags.length - cat.popularCount;
            const selectedInCat = cat.tags.filter((t) =>
              selected.has(t.value)
            ).length;

            return (
              <section key={cat.id} className={styles.category}>
                <div className={styles.categoryHeader}>
                  <h2 className={styles.categoryLabel}>
                    {cat.label}
                    {selectedInCat > 0 && (
                      <span className={styles.selectedCount}>
                        {selectedInCat}
                      </span>
                    )}
                  </h2>
                  {selectedInCat > 0 && (
                    <button
                      className={styles.clearCat}
                      onClick={() => {
                        setSelected((prev) => {
                          const next = new Set(prev);
                          cat.tags.forEach((t) => next.delete(t.value));
                          return next;
                        });
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className={styles.tags}>
                  {visible.map((tag) => {
                    const isSelected = selected.has(tag.value);
                    return (
                      <button
                        key={tag.value}
                        onClick={() => toggle(tag.value)}
                        className={`${styles.tag} ${isSelected ? styles.tagSelected : ""}`}
                      >
                        {tag.label}
                      </button>
                    );
                  })}

                  {hiddenCount > 0 && (
                    <button
                      className={styles.showMore}
                      onClick={() => toggleExpand(cat.id)}
                    >
                      {isExpanded
                        ? "Show less"
                        : `+${hiddenCount} more`}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {currentRecruiterId && totalSelected > 0 && (
        <div className={styles.summary}>
          <div className={styles.summaryTags}>
            {[...selected].map((v) => {
              const label =
                categories
                  .flatMap((c) => c.tags)
                  .find((t) => t.value === v)?.label ?? v;
              return (
                <span key={v} className={styles.summaryTag}>
                  {label}
                  <button
                    className={styles.summaryTagRemove}
                    onClick={() => toggle(v)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
          <button
            onClick={() => setSelected(new Set())}
            className={styles.clearAll}
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}
