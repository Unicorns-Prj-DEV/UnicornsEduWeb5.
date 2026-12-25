"use client";

import { Suspense, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import AdminStaffPage from "@/app/admin/staffs/page";
import { StaffListTableSkeleton } from "@/components/admin/staff";
import StaffSectionTabs, {
  type StaffSectionTab,
} from "@/components/staff/StaffSectionTabs";
import LessonPlanHeadStaffPanel from "@/components/staff/lesson-plan-head/LessonPlanHeadStaffPanel";
import SaleCsTeamStaffList from "@/components/staff/sale-cs-team/SaleCsTeamStaffList";
import TrainingStaffList from "@/components/staff/tutors/TrainingStaffList";
import { getFullProfile } from "@/lib/apis/auth.api";
import { resolveAdminShellAccess } from "@/lib/admin-shell-access";
import { AUTH_FULL_PROFILE_QUERY_KEY } from "@/lib/profile-full-query";
import {
  STAFF_DIRECTORY_SECTION_LABELS,
  resolveStaffDirectorySections,
  type StaffDirectorySection,
} from "@/lib/staff-directory-sections";

const SECTION_CONTENT: Record<StaffDirectorySection, () => ReactNode> = {
  admin: () => <AdminStaffPage />,
  saleCsTeam: () => <SaleCsTeamStaffList />,
  training: () => <TrainingStaffList />,
  lessonPlanTeam: () => <LessonPlanHeadStaffPanel />,
};

/**
 * `/staff/staffs` — danh sách nhân sự trong staff shell, **hợp quyền từng chức
 * năng** (ADR staff-role-union, mục 20 — 12/2026): mỗi role đem một khối, người
 * kiêm nhiều role thấy đủ các khối (tab), mỗi khối theo phạm vi của role đó:
 * - Admin: trang `/admin/staffs` đầy đủ (`routeBase` `/staff`);
 * - Kế toán chi: trang `/admin/staffs` theo phạm vi Kế toán chi;
 * - Trưởng phòng Sale & CSKH: đội Sale & CSKH, dữ liệu giới hạn (#270, #271);
 * - Ban Đào Tạo: gia sư; Trưởng ban Đào tạo thêm Ban Chuyên môn / Đào tạo;
 * - Trưởng ban Chuyên môn: cấp dưới Ban Chuyên môn + «Tạo nhân sự» (mục 26).
 * Trước 12/2026 Kế toán chi kiêm trưởng mất danh sách của role trưởng, Trưởng
 * phòng kiêm Ban Đào Tạo mất danh sách gia sư.
 * Gate (`staff-shell-access.ts`) chặn các role khác trước khi tới đây.
 */
export default function StaffStaffsRoute() {
  const { data: profile, isLoading } = useQuery({
    queryKey: AUTH_FULL_PROFILE_QUERY_KEY,
    queryFn: getFullProfile,
    retry: false,
    staleTime: 60_000,
  });
  const access = resolveAdminShellAccess(profile);

  if (isLoading) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-bg-primary p-3 pb-8 sm:p-6">
        <StaffListTableSkeleton rows={5} />
      </div>
    );
  }

  const tabs: StaffSectionTab<StaffDirectorySection>[] =
    resolveStaffDirectorySections(access).map((key) => ({
      key,
      label: STAFF_DIRECTORY_SECTION_LABELS[key],
      content: SECTION_CONTENT[key](),
    }));
  if (tabs.length === 0) return null;

  return (
    <Suspense fallback={null}>
      <StaffSectionTabs tabs={tabs} ariaLabel="Khối danh sách nhân sự" />
    </Suspense>
  );
}
