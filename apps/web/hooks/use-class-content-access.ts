"use client";

import { useQuery } from "@tanstack/react-query";
import { getClassContentAccess } from "@/lib/apis/class.api";
import { classKeys } from "@/lib/query-keys";

/**
 * Quyền của người đang xem trên nội dung lớp (`GET /class/:id/content/access`).
 * `enabled: false` khi role chắc chắn không vào được (xem `mayReachClassContent`)
 * để khỏi gọi API rồi nhận 403/404.
 */
export function useClassContentAccess(classId: string, enabled = true) {
  return useQuery({
    queryKey: classKeys.contentAccess(classId),
    queryFn: () => getClassContentAccess(classId),
    enabled: Boolean(classId) && enabled,
    retry: false,
    staleTime: 60_000,
  });
}
