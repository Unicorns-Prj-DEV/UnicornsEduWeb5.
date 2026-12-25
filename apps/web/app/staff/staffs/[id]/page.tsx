"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import AdminStaffDetailPage from "@/app/admin/staffs/[id]/page";
import StaffSectionTabs, {
  type StaffSectionTab,
} from "@/components/staff/StaffSectionTabs";
import HeadStaffDetailPage from "@/components/staff/detail/HeadStaffDetailPage";
import StaffDetailSkeleton from "@/components/staff/detail/StaffDetailSkeleton";
import { getFullProfile } from "@/lib/apis/auth.api";
import { resolveAdminShellAccess } from "@/lib/admin-shell-access";
import { AUTH_FULL_PROFILE_QUERY_KEY } from "@/lib/profile-full-query";
import {
  STAFF_DETAIL_SECTION_LABELS,
  resolveStaffDetailSections,
  type StaffDetailSection,
} from "@/lib/staff-directory-sections";

/**
 * `/staff/staffs/:id` — một route hồ sơ nhân sự cho mọi người xem trong staff
 * shell, **hợp quyền từng chức năng** (mục 20 — 12/2026):
 * - Admin: trang admin đầy đủ (`/admin/staffs/:id`, `routeBase` `/staff`);
 * - Kế toán chi: trang admin theo phạm vi Kế toán chi (thu nhập, thanh toán);
 * - các trưởng (Trưởng phòng Sale & CSKH, Ban Đào Tạo, Trưởng ban Chuyên môn):
 *   `HeadStaffDetailPage` — chỉ dữ liệu trong phạm vi quản lý (#270, mục 26);
 * - Kế toán chi kiêm trưởng: cả hai khối (tab), mỗi khối theo phạm vi role của
 *   nó — trước 12/2026 khối của role trưởng bị mất.
 * Người không phải Kế toán chi tự xem chính mình → `/staff/profile` (trang cá
 * nhân có thu nhập); Kế toán chi tự xem chỉ còn khối Kế toán chi (luật «không
 * tự sửa»).
 */
export default function StaffStaffDetailRoute() {
  const params = useParams<{ id: string }>();
  const staffId = decodeURIComponent(params.id ?? "");
  const router = useRouter();
  const { data: profile, isLoading } = useQuery({
    queryKey: AUTH_FULL_PROFILE_QUERY_KEY,
    queryFn: getFullProfile,
    retry: false,
    staleTime: 60_000,
  });
  const access = resolveAdminShellAccess(profile);
  const viewerStaffId = profile?.staffInfo?.id ?? null;
  const isSelf = viewerStaffId != null && viewerStaffId === staffId;
  const sections = resolveStaffDetailSections(access, { isSelf });
  const redirectToProfile = !isLoading && isSelf && sections.length === 0;

  useEffect(() => {
    if (redirectToProfile) router.replace("/staff/profile");
  }, [redirectToProfile, router]);

  if (isLoading || redirectToProfile) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4 bg-bg-primary p-4 pb-8 sm:p-6">
        <StaffDetailSkeleton />
      </div>
    );
  }

  const content: Record<StaffDetailSection, () => ReactNode> = {
    admin: () => <AdminStaffDetailPage />,
    head: () => (
      <HeadStaffDetailPage staffId={staffId} viewerRoles={access.staffRoles} />
    ),
  };
  const tabs: StaffSectionTab<StaffDetailSection>[] = sections.map((key) => ({
    key,
    label: STAFF_DETAIL_SECTION_LABELS[key],
    content: content[key](),
  }));
  if (tabs.length === 0) return null;

  return (
    <Suspense fallback={null}>
      <StaffSectionTabs tabs={tabs} ariaLabel="Khối hồ sơ nhân sự" />
    </Suspense>
  );
}
