"use server";

import { prisma } from "@repo/db";

export async function savePreferences(userId: string, selected: string[]) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      locationPreference: selected.filter(
        (s) => s.startsWith("arr:") || s.startsWith("loc:")
      ),
      rolePreferences: selected.filter(
        (s) =>
          s.startsWith("tech:") ||
          s.startsWith("role:") ||
          s.startsWith("sen:")
      ),
      otherPreferences: selected.filter(
        (s) => s.startsWith("co:") || s.startsWith("sig:")
      ),
    },
  });
}
