"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SetAccountHandleDialog } from "@/components/admin/user";
import MonthNav from "@/components/admin/MonthNav";
import StaffIdentityOverview from "@/components/admin/staff/StaffIdentityOverview";
import StaffBonusViewCard from "@/components/staff/detail/StaffBonusViewCard";
import StaffDetailBackLink from "@/components/staff/detail/StaffDetailBackLink";
import StaffDetailHero from "@/components/staff/detail/StaffDetailHero";
import StaffDetailSkeleton from "@/components/staff/detail/StaffDetailSkeleton";
import LessonPlanHeadOutputsCard from "@/components/staff/lesson-plan-head/LessonPlanHeadOutputsCard";
import SaleCsTeamMemberInfoDialog from "@/components/staff/sale-cs-team/SaleCsTeamMemberInfoDialog";
import SaleCsTeamSaleAllowancesSection from "@/components/staff/sale-cs-team/SaleCsTeamSaleAllowancesSection";
import SaleCsTeamWorkCard, {
  SALE_ALLOWANCES_ANCHOR,
} from "@/components/staff/sale-cs-team/SaleCsTeamWorkCard";
import TrainingTutorClassesCard from "@/components/staff/tutors/TrainingTutorClassesCard";
import TrainingTutorInfoDialog from "@/components/staff/tutors/TrainingTutorInfoDialog";
import TrainingTutorSessionsCard from "@/components/staff/tutors/TrainingTutorSessionsCard";
import { Badge } from "@/components/ui/badge";
import { getLessonOutputStatsByStaff } from "@/lib/apis/lesson.api";
import { lessonPlanTeamKeys } from "@/lib/apis/lesson-plan-team.api";
import {
  getSaleCsTeamMember,
  saleCsTeamKeys,
  updateSaleCsTeamAccountHandle,
} from "@/lib/apis/sale-cs-team.api";
import {
  getTrainingTutor,
  trainingTutorKeys,
  updateTrainingTutorAccountHandle,
} from "@/lib/apis/training-tutor.api";
import { resolveHeadStaffDetailFunctions } from "@/lib/head-staff-detail-functions";
import { getDefaultMonthKey } from "@/lib/month-format";
import { formatCustomerCarePercent } from "@/lib/sale-cs-team";
import { hasSaleCsHeadAccess } from "@/lib/sale-cs-head-access";
import { hasTrainingAccess } from "@/lib/training-access";
import { ROLE_LABELS } from "@/lib/staff.constants";

/** Cửa sổ thống kê Sản phẩm cho Trưởng ban Chuyên môn (như `/admin/lesson_plan_detail`). */
const LESSON_OUTPUT_STATS_DAYS = 30;

const PAGE_CLASS =
  "flex min-h-0 flex-1 flex-col gap-4 bg-bg-primary p-4 pb-8 sm:p-6";

/**
 * Hồ sơ nhân sự `/staff/staffs/:id` cho các trưởng (không phải Admin / Kế toán
 * chi — hai nhóm đó thấy trang admin đầy đủ). Bố cục theo `/admin/staffs/:id`,
 * dữ liệu lấy từ API theo phạm vi từng trưởng (backend lọc quyền, #270):
 * - Trưởng phòng Sale & CSKH: thành viên đội Sale/CSKH (`/sale-cs-team`);
 * - Ban Đào Tạo: gia sư, Trưởng ban thêm Ban Chuyên môn / Đào tạo
 *   (`/training/tutors`);
 * - Trưởng ban Chuyên môn (12/2026, mục 26): cấp dưới Ban Chuyên môn — khối
 *   «Sản phẩm» (`/lesson-output-stats/staff/:id`, không tổng chưa thanh toán,
 *   không doanh thu).
 * Mỗi chức năng theo phạm vi role cho phép nó (`resolveHeadStaffDetailFunctions`).
 * Không email, SĐT, CCCD, ngân hàng, thu nhập, lương cứng, thuế, thanh toán.
 * Cấp dưới: trưởng thêm/sửa/xoá thưởng/phạt chờ thanh toán (card «Thưởng tháng»).
 * Bấm avatar / tên mở «Thông tin nhân sự» khi có quyền chỉnh.
 */
export default function HeadStaffDetailPage({
  staffId,
  viewerRoles,
}: {
  staffId: string;
  viewerRoles: readonly string[];
}) {
  const [showInfo, setShowInfo] = useState(false);
  const [accountHandleOpen, setAccountHandleOpen] = useState(false);
  const [month, setMonth] = useState(getDefaultMonthKey);
  const [monthPopupOpen, setMonthPopupOpen] = useState(false);
  const viewerIsSaleHead = hasSaleCsHeadAccess(viewerRoles);
  const viewerIsTraining = hasTrainingAccess(viewerRoles);
  const viewerIsTrainingHead = viewerRoles.includes("training_head");
  const viewerIsLessonPlanHead = viewerRoles.includes("lesson_plan_head");

  // Nhân sự ngoài phạm vi → backend trả 404; không retry, không toast.
  const saleQuery = useQuery({
    queryKey: saleCsTeamKeys.detail(staffId),
    queryFn: () => getSaleCsTeamMember(staffId),
    enabled: Boolean(staffId) && viewerIsSaleHead,
    retry: false,
  });
  const trainingQuery = useQuery({
    queryKey: trainingTutorKeys.detail(staffId),
    queryFn: () => getTrainingTutor(staffId),
    enabled: Boolean(staffId) && viewerIsTraining,
    retry: false,
  });
  // Ngoài cấp dưới của Trưởng ban Chuyên môn → 404 (không retry, không toast).
  const lessonStatsQuery = useQuery({
    queryKey: lessonPlanTeamKeys.outputStats(staffId),
    queryFn: () =>
      getLessonOutputStatsByStaff(staffId, { days: LESSON_OUTPUT_STATS_DAYS }),
    enabled: Boolean(staffId) && viewerIsLessonPlanHead,
    retry: false,
  });

  const member = saleQuery.data;
  const tutor = trainingQuery.data;
  const lessonStats = lessonStatsQuery.data;
  const isLoading =
    saleQuery.isLoading ||
    trainingQuery.isLoading ||
    lessonStatsQuery.isLoading;
  const backLink = member ? (
    <StaffDetailBackLink
      href="/staff/staffs"
      label="Quay lại danh sách nhân sự"
    />
  ) : viewerIsTraining ? (
    <StaffDetailBackLink
      href="/staff/staffs"
      label={viewerIsTrainingHead ? "Danh sách nhân sự" : "Danh sách gia sư"}
    />
  ) : (
    <StaffDetailBackLink
      href="/staff/staffs"
      label="Quay lại danh sách nhân sự"
    />
  );

  if (isLoading || (!member && !tutor && !lessonStats)) {
    return (
      <div className={PAGE_CLASS}>
        {backLink}
        {isLoading ? (
          <StaffDetailSkeleton />
        ) : (
          <p className="py-10 text-center text-sm text-text-muted">
            Không tìm thấy nhân sự trong phạm vi bạn quản lý.
          </p>
        )}
      </div>
    );
  }

  const roles = Array.from(
    new Set([
      ...(member?.roles ?? []),
      ...(viewerIsTrainingHead && tutor ? tutor.roles : []),
      // Trưởng ban Chuyên môn chỉ thấy role thuộc khu giáo án.
      ...(lessonStats?.summary.staff.roles.includes("lesson_plan")
        ? ["lesson_plan"]
        : []),
    ]),
  );
  const isSale = Boolean(member?.roles.includes("sale"));
  const isCustomerCare = Boolean(member?.roles.includes("customer_care"));
  const trainingManagement = tutor?.management?.isSubordinate
    ? tutor.management
    : undefined;
  // Ưu tiên dữ liệu đào tạo cho avatar: dialog đào tạo đổi được ảnh và chỉ
  // làm mới cache `/training/tutors`.
  const avatarUrl = tutor?.avatarUrl ?? member?.avatarUrl ?? null;
  const accountLocked =
    member?.accountLocked ?? trainingManagement?.accountLocked ?? null;
  // Mục 12 + 17: card thưởng và quyền sửa thành tích theo từng chức năng.
  const {
    achievementMode,
    allowAchievementEdit,
    bonusSource,
    canManageBonuses,
  } = resolveHeadStaffDetailFunctions({ member, tutor });
  const hasIdentitySection = Boolean(member || tutor);
  const fullName =
    member?.fullName ??
    tutor?.fullName ??
    lessonStats?.summary.staff.fullName ??
    "";
  const bonusWorkTypeOptions = roles
    .filter((role) => role !== "admin" && ROLE_LABELS[role])
    .map((role) => ROLE_LABELS[role]);
  const hasMonthlySection = Boolean(member) || bonusSource != null;
  const canOpenInfo = Boolean(member) || Boolean(trainingManagement);
  // 16/11: đổi tên đăng nhập — cùng phạm vi khoá tài khoản; ưu tiên route
  // Sale & CSKH nếu người xem là Trưởng phòng và nhân sự thuộc đội.
  const accountHandle =
    member?.accountHandle ?? trainingManagement?.accountHandle ?? null;
  const accountHandleEditor = member?.permissions.canEditAccountHandle
    ? {
        mutationFn: (value: string) =>
          updateSaleCsTeamAccountHandle(staffId, { accountHandle: value }),
        invalidateKeys: [saleCsTeamKeys.all],
      }
    : trainingManagement?.permissions.canEditAccountHandle
      ? {
          mutationFn: (value: string) =>
            updateTrainingTutorAccountHandle(staffId, { accountHandle: value }),
          invalidateKeys: [trainingTutorKeys.all],
        }
      : null;
  const workCard = member ? (
    <SaleCsTeamWorkCard member={member} month={month} />
  ) : null;
  const classesCard = tutor ? (
    <TrainingTutorClassesCard
      currentClasses={tutor.currentClasses}
      pastClasses={tutor.pastClasses}
      linkable={viewerIsTrainingHead}
    />
  ) : null;
  // Ô trái lưới hai cột: «Lớp phụ trách» (như admin) hoặc «Công việc» nếu chỉ
  // có dữ liệu Sale & CSKH; còn lại xuống dòng riêng.
  const gridLeft = classesCard ?? workCard;

  return (
    <div className={PAGE_CLASS}>
      {backLink}

      <StaffDetailHero
        fullName={fullName}
        avatarUrl={avatarUrl}
        status={
          tutor?.status ??
          member?.status ??
          lessonStats?.summary.staff.status ??
          "active"
        }
        roles={roles.length > 0 ? roles : undefined}
        onIdentityClick={canOpenInfo ? () => setShowInfo(true) : undefined}
        badges={
          accountLocked ? (
            <Badge variant="destructive">Đã khoá tài khoản</Badge>
          ) : null
        }
        meta={
          member && isCustomerCare ? (
            <>
              % mặc định CSKH:{" "}
              <span className="font-medium text-text-primary">
                {formatCustomerCarePercent(
                  member.customerCareDefaultProfitPercent,
                )}
              </span>
            </>
          ) : null
        }
      />

      {hasIdentitySection ? (
        <StaffIdentityOverview
          staffId={staffId}
          achievementMode={achievementMode}
          accountHandle={accountHandle}
          onEditAccountHandle={
            accountHandleEditor ? () => setAccountHandleOpen(true) : undefined
          }
          birthDateLabel="—"
          province={member?.province?.trim() || "—"}
          university={tutor?.university ?? member?.university}
          highSchool={tutor?.highSchool ?? member?.highSchool}
          googleMeetLink={
            member?.googleMeetLink ?? trainingManagement?.googleMeetLink
          }
          allowQrEdit={false}
          // Mục 17 (24/12/2026): cờ backend — Trưởng ban Đào tạo chỉ cấp
          // dưới; Ban Đào Tạo thường trừ Admin / người mang role trưởng; Trưởng
          // phòng Sale & CSKH theo phạm vi đội.
          allowAchievementEdit={allowAchievementEdit}
          showPersonalInfo={false}
          showBankInfo={false}
        />
      ) : null}

      {lessonStats ? <LessonPlanHeadOutputsCard stats={lessonStats} /> : null}

      {hasMonthlySection ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-text-primary">
            Công việc & thưởng
          </h2>
          <MonthNav
            value={month}
            onChange={setMonth}
            monthPopupOpen={monthPopupOpen}
            setMonthPopupOpen={setMonthPopupOpen}
          />
        </div>
      ) : null}

      {gridLeft || bonusSource ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {gridLeft}
          {bonusSource ? (
            <StaffBonusViewCard
              source={bonusSource}
              staffId={staffId}
              staffName={fullName}
              month={month}
              canManage={canManageBonuses}
              workTypeOptions={bonusWorkTypeOptions}
            />
          ) : null}
        </div>
      ) : null}

      {classesCard ? workCard : null}

      {isSale ? (
        <SaleCsTeamSaleAllowancesSection
          staffId={staffId}
          month={month}
          anchorId={SALE_ALLOWANCES_ANCHOR}
        />
      ) : null}

      {tutor ? (
        <TrainingTutorSessionsCard
          staffId={staffId}
          total={tutor.taughtSessionCount}
        />
      ) : null}

      {showInfo && member ? (
        <SaleCsTeamMemberInfoDialog
          member={member}
          onClose={() => setShowInfo(false)}
        />
      ) : null}
      {accountHandleEditor ? (
        <SetAccountHandleDialog
          displayName={member?.fullName ?? tutor?.fullName ?? "Nhân sự"}
          currentHandle={accountHandle}
          open={accountHandleOpen}
          onClose={() => setAccountHandleOpen(false)}
          mutationFn={accountHandleEditor.mutationFn}
          invalidateKeys={accountHandleEditor.invalidateKeys}
        />
      ) : null}
      {showInfo && !member && tutor && trainingManagement ? (
        <TrainingTutorInfoDialog
          tutor={{ ...tutor, management: trainingManagement }}
          onClose={() => setShowInfo(false)}
        />
      ) : null}
    </div>
  );
}
