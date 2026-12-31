import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { UserInfoDto } from "@/dtos/Auth.dto";
import type { FullProfileDto } from "@/dtos/profile.dto";
import type { StaffRole } from "@/dtos/user.dto";
import {
  canManageAdminExtraAllowance,
  canViewCustomerCareStudentData,
  resolveAdminShellAccess,
  resolveStudentAdminCapabilities,
  resolveUserAdminCapabilities,
} from "./admin-shell-access";
import { mayReachClassContent } from "./class-content-access";
import { canSetClassTeacherPay } from "./class-teacher-pay-access";
import { resolveClassWriteAccess } from "./class-write-access";
import { resolveCourseWorkspaceCapabilities } from "./course-workspace-access";
import { canPublishNotifications } from "./notification-publisher-access";
import {
  booleanFlags,
  findUnionLawViolations,
  ordinalFlags,
  roleSetsToCheck,
  setToFlags,
  type Flags,
} from "./rbac-union-law.testkit";
import { hasSaleCsHeadAccess } from "./sale-cs-head-access";
import { canDeleteSessionsAsHead } from "./session-delete-access";
import { resolveCreatableStaffRoleOptions } from "./staff-account-form";
import { resolveStaffLessonWorkspace } from "./staff-lesson-workspace";
import {
  canViewCrossStaffRoleDetail,
  resolveStaffRoleDetailView,
} from "./staff-role-detail-access";
import { resolveStaffShellRouteAccess } from "./staff-shell-access";
import { hasTrainingAccess } from "./training-access";

/**
 * Luật hợp quyền phía web (CI `rbac`): mọi hàm quyền ở `lib/` — menu / route
 * Trang nhân sự, nút sửa ở trang lớp, học sinh, khoá học, giáo án… — cho
 * người kiêm nhiều role kết quả = hợp kết quả từng role đơn. Khớp
 * `apps/api/src/auth/rbac-*-union.spec.ts` ở backend: lệch một phía = nút hiện
 * mà API 403, hoặc API cho mà UI giấu.
 */

const STAFF_ROLES = [
  "admin",
  "teacher",
  "sale_customer_care_head",
  "lesson_plan",
  "lesson_plan_head",
  "accountant_income",
  "accountant_expense",
  "communication",
  "technical",
  "customer_care",
  "training",
  "training_head",
  "sale",
] as const satisfies readonly StaffRole[];

// Thêm role mới vào `StaffRole` mà quên danh sách trên → lỗi type-check.
type MissingRole = Exclude<StaffRole, (typeof STAFF_ROLES)[number]>;
const assertAllRolesListed: MissingRole extends never ? true : MissingRole = true;
void assertAllRolesListed;

const SEED = Number(process.env.RBAC_MATRIX_SEED ?? 20261225) || 20261225;
const SETS = roleSetsToCheck(STAFF_ROLES, {
  exhaustiveUpTo: 3,
  sampleCount: 120,
  sampleSize: [4, 9],
  seed: SEED,
});

const ACTOR_ID = "staff-actor";
const OTHER_ID = "staff-other";

type Profile = UserInfoDto & FullProfileDto;

function staffProfile(staffRoles: readonly StaffRole[]): Profile {
  return {
    roleType: "staff",
    staffRoles: [...staffRoles],
    hasStaffProfile: true,
    staffProfileComplete: true,
    staffInfo: { id: ACTOR_ID, roles: [...staffRoles] },
  } as unknown as Profile;
}

/** Mọi trang `app/staff/**\/page.tsx`, đoạn động `[x]` thay bằng id mẫu. */
const STAFF_PATHNAMES = (() => {
  const root = path.resolve(__dirname, "../app/staff");
  return (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => {
      const dir = path.dirname(file).split(path.sep).join("/");
      const route = dir === "." ? "/staff" : `/staff/${dir}`;
      return route.replace(/\[([^\]]+)\]/g, "sample-$1");
    })
    .sort();
})();

function webPolicyFlags(roles: readonly StaffRole[]): Flags {
  const profile = staffProfile(roles);
  const isAdmin = roles.includes("admin");
  const flags: Flags = {};

  booleanFlags(
    "classWrite",
    resolveClassWriteAccess({ isAdmin: false, staffRoles: roles, staffId: ACTOR_ID }),
    flags,
  );

  const shell = resolveAdminShellAccess(profile);
  booleanFlags("adminShell", shell, flags);
  flags.canManageAdminExtraAllowance = canManageAdminExtraAllowance(shell);
  flags["customerCareData.own"] = canViewCustomerCareStudentData(profile, ACTOR_ID);
  flags["customerCareData.other"] = canViewCustomerCareStudentData(profile, OTHER_ID);

  for (const routeBase of ["/staff", "/admin"] as const) {
    const studentContexts = {
      list: undefined,
      ownCare: { customerCareStaffId: ACTOR_ID },
      otherCare: { customerCareStaffId: OTHER_ID },
    };
    for (const [name, context] of Object.entries(studentContexts)) {
      const caps = resolveStudentAdminCapabilities(profile, routeBase, context);
      const prefix = `student@${routeBase}.${name}`;
      booleanFlags(prefix, caps, flags);
      // Biểu mẫu tạo học sinh: `customerCare` < `saleCsHead` (đủ trường hơn).
      ordinalFlags(
        `${prefix}.createStudentVariant`,
        caps.canCreateStudent ? caps.createStudentVariant : "none",
        ["none", "customerCare", "saleCsHead"],
        flags,
      );
    }
    booleanFlags(`users@${routeBase}`, resolveUserAdminCapabilities(profile, routeBase), flags);

    const course = resolveCourseWorkspaceCapabilities(profile, routeBase);
    booleanFlags(`course@${routeBase}`, course, flags);
    setToFlags(`course@${routeBase}.tab`, course.visibleTabIds, flags);
  }

  const lesson = resolveStaffLessonWorkspace(profile);
  booleanFlags("lessonWorkspace", lesson, flags);
  ordinalFlags(
    "lessonWorkspace.createOutputAccess",
    lesson.createOutputAccessMode,
    [null, "participant", "manage"],
    flags,
  );

  flags.canDeleteSessionsAsHead = canDeleteSessionsAsHead(roles);
  flags.canPublishNotifications = canPublishNotifications(roles, isAdmin);
  flags.hasTrainingAccess = hasTrainingAccess(roles);
  flags.hasSaleCsHeadAccess = hasSaleCsHeadAccess(roles);
  flags.mayReachClassContent = mayReachClassContent({ isAdmin, staffRoles: roles });
  for (const [name, managerId] of [
    ["ownManagedClass", ACTOR_ID],
    ["otherClass", OTHER_ID],
  ] as const) {
    flags[`canSetClassTeacherPay.${name}`] = canSetClassTeacherPay({
      isAdmin,
      staffRoles: roles,
      viewerStaffId: ACTOR_ID,
      classTrainingManagerStaffId: managerId,
    });
  }
  flags.canViewCrossStaffRoleDetail = canViewCrossStaffRoleDetail(profile, OTHER_ID);
  ordinalFlags(
    "staffRoleDetail.other",
    resolveStaffRoleDetailView(profile, OTHER_ID),
    ["forbidden", "self", "cross"],
    flags,
  );
  ordinalFlags(
    "staffRoleDetail.own",
    resolveStaffRoleDetailView(profile, ACTOR_ID),
    ["forbidden", "self", "cross"],
    flags,
  );
  setToFlags(
    "creatableStaffRole",
    resolveCreatableStaffRoleOptions(roles, isAdmin).map((option) => option.value),
    flags,
  );

  for (const pathname of STAFF_PATHNAMES) {
    flags[`staffShell ${pathname}`] = resolveStaffShellRouteAccess(
      profile,
      pathname,
    ).isAllowed;
  }
  return flags;
}

/**
 * LỖI ĐÃ BIẾT (25/12/2026, chờ người dùng quyết — xem báo cáo CI): workspace
 * giáo án chọn **một** chế độ theo thứ tự ưu tiên. Ban Chuyên môn kiêm Kế
 * toán chi → `participantMode` (ẩn cột nhân sự / tóm tắt nhân sự trên trang
 * task) **và** `accountantMode` cùng bật, trong khi Kế toán chi thuần thấy cột
 * nhân sự. Popup sửa output đã đi theo `viewerEditMode` từng output (24/12) nên
 * không còn lệch ở popup — chỉ còn ở cấp trang.
 */
const KNOWN_LESSON_MODE_KEYS = [
  "lessonWorkspace.participantMode",
  "lessonWorkspace.accountantMode",
] as const;

/** Cờ hạn chế «vào được nhưng bị giới hạn» → cờ «vào được» tương ứng. */
const DENY_SCOPE: Record<string, string> = {
  "lessonWorkspace.participantMode": "lessonWorkspace.canAccessWorkspace",
  "lessonWorkspace.accountantMode": "lessonWorkspace.canAccessWorkspace",
  "users@/staff.hideAdminRoleOptions": "staffShell /staff/users",
  "users@/admin.hideAdminRoleOptions": "adminShell.isAdmin",
};

/**
 * Cờ chỉ để trình bày, không cấp / chặn quyền nào (quyền thật là các cờ `can*`
 * cùng object, vẫn được kiểm): `isCustomerCareReadOnlyView` đổi nhãn nút
 * «Quay lại», badge CSKH và banner giải thích trên trang học sinh.
 * `prefillCreateStudentCarerWithSelf` (01/01/2027) chỉ điền sẵn ô Người chăm sóc
 * trong form tạo học sinh; vốn chỉ đúng khi KIÊM Trưởng phòng + CSKH nên không theo
 * luật hợp. Quyền tự gán vẫn do backend kiểm.
 */
const PRESENTATION_ONLY_KEYS = ["/staff", "/admin"].flatMap((routeBase) =>
  ["list", "ownCare", "otherCare"].flatMap((name) => [
    `student@${routeBase}.${name}.isCustomerCareReadOnlyView`,
    `student@${routeBase}.${name}.prefillCreateStudentCarerWithSelf`,
  ]),
);

function report(violations: string[]): void {
  if (violations.length > 0) {
    console.error(
      `seed ${SEED}, ${violations.length} vi phạm:\n${violations.slice(0, 40).join("\n")}`,
    );
  }
}

describe("RBAC tổ hợp role — policy web (hợp quyền)", () => {
  it("kiểm kê: đủ trang Trang nhân sự và đủ cờ", () => {
    expect(STAFF_PATHNAMES.length).toBeGreaterThan(40);
    expect(STAFF_PATHNAMES).toContain("/staff/classes/sample-id");
    expect(Object.keys(webPolicyFlags(["training_head"])).length).toBeGreaterThan(150);
  });

  it(`hợp quyền: ${STAFF_ROLES.length} role, ${SETS.length} bộ (seed ${SEED})`, () => {
    const violations = findUnionLawViolations({
      universe: STAFF_ROLES,
      sets: SETS,
      evaluate: webPolicyFlags,
      denyScope: DENY_SCOPE,
      ignoreKeys: [...KNOWN_LESSON_MODE_KEYS, ...PRESENTATION_ONLY_KEYS],
    });
    report(violations);
    expect(violations).toEqual([]);
  });

  // Sửa xong lỗi đã biết → test này đỏ → bỏ `.fails` và bỏ `ignoreKeys` ở trên.
  it.fails("LỖI ĐÃ BIẾT: chế độ trang giáo án của Ban Chuyên môn kiêm Kế toán chi", () => {
    const violations = findUnionLawViolations({
      universe: STAFF_ROLES,
      sets: SETS,
      evaluate: (roles) =>
        booleanFlags("lessonWorkspace", resolveStaffLessonWorkspace(staffProfile(roles))),
      denyScope: DENY_SCOPE,
    });
    expect(violations).toEqual([]);
  });
});
