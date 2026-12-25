import { ForbiddenException } from '@nestjs/common';
import { ClassPricingMode, ClassStatus, StaffRole } from 'generated/enums';
import type {
  CreateClassDto,
  UpdateClassBasicInfoDto,
} from 'src/dtos/class.dto';
import type { StaffPolicyActor } from 'src/common/staff-role-policy';
import {
  assertCreateClassAllowed,
  assertUpdateClassBasicInfoAllowed,
  assertUpdateClassPricingModeAllowed,
  canAssignScheduleSlotTeachers,
  hasScheduleSlotTeacherChange,
} from './class-write-field-policy';

const SELF_STAFF_ID = 'UNISTAFF-self000001';
const OTHER_STAFF_ID = 'UNISTAFF-other00001';

const actorWith = (roles: StaffRole[], isAdmin = false): StaffPolicyActor => ({
  isAdmin,
  staffId: SELF_STAFF_ID,
  roles,
});

const admin = actorWith([], true);
const trainingHead = actorWith([StaffRole.training_head]);
const saleHead = actorWith([StaffRole.sale_customer_care_head]);
const bothHeads = actorWith([
  StaffRole.training_head,
  StaffRole.sale_customer_care_head,
]);

const base: CreateClassDto = {
  name: 'Lớp Toán 9',
  course_id: 'course-1',
  max_students: 12,
};

/** Một payload "chỉ thêm 1 nhóm trường" cho mỗi nhóm quyền. */
const FIELD_GROUPS: Record<string, Partial<CreateClassDto>> = {
  'gia sư (teacher_ids)': { teacher_ids: [OTHER_STAFF_ID] },
  'gia sư + lương riêng + % vận hành': {
    teachers: [
      {
        teacher_id: OTHER_STAFF_ID,
        custom_allowance: 100_000,
        custom_scale_amount: 2,
        operating_deduction_rate_percent: 10,
      },
    ],
  },
  'lương gia sư mặc định': {
    allowance_per_session_per_student: 50_000,
    max_allowance_per_session: 300_000,
    scale_amount: 2,
  },
  'Quản lý lớp': { training_manager_staff_id: OTHER_STAFF_ID },
  '% trợ cấp quản lý lớp': { training_manager_rate_percent: 10 },
  'học phí theo buổi': { student_tuition_per_session: 200_000 },
  'học phí theo block': { student_tuition_per_block: 100_000 },
  'học phí trọn gói': {
    tuition_package_total: 2_000_000,
    tuition_package_session: 10,
  },
  'học sinh': { student_ids: ['UNIST-a1b2c3d4e5'] },
  'lịch học': {
    schedule: [{ dayOfWeek: 1, from: '18:00', to: '19:30' }],
  } as unknown as Partial<CreateClassDto>,
  'cách thu học phí': { pricing_mode: ClassPricingMode.per_session },
  'không cần điểm danh': { no_attendance: true },
  'trạng thái kết thúc': { status: ClassStatus.ended },
};

// 24/12/2026: lịch học, cách thu học phí, «Không cần điểm danh» mở cho cả hai
// role trưởng lúc tạo lớp.
const HEAD_SETUP_GROUPS = [
  'lịch học',
  'cách thu học phí',
  'không cần điểm danh',
];
const TRAINING_HEAD_GROUPS = new Set([
  'gia sư (teacher_ids)',
  'gia sư + lương riêng + % vận hành',
  'lương gia sư mặc định',
  'Quản lý lớp',
  '% trợ cấp quản lý lớp',
  ...HEAD_SETUP_GROUPS,
]);
const SALE_HEAD_GROUPS = new Set([
  // 12/2026: Trưởng phòng Sale & CSKH giao được Quản lý lớp lúc tạo lớp.
  'Quản lý lớp',
  '% trợ cấp quản lý lớp',
  'học phí theo buổi',
  'học phí theo block',
  'học phí trọn gói',
  'học sinh',
  ...HEAD_SETUP_GROUPS,
]);

type Case = [string, string, StaffPolicyActor, boolean];

function buildCases(): Case[] {
  const cases: Case[] = [];
  for (const group of Object.keys(FIELD_GROUPS)) {
    cases.push(['Admin', group, admin, true]);
    cases.push([
      'Trưởng ban Đào tạo',
      group,
      trainingHead,
      TRAINING_HEAD_GROUPS.has(group),
    ]);
    cases.push(['Trưởng phòng', group, saleHead, SALE_HEAD_GROUPS.has(group)]);
    cases.push([
      'kiêm hai role trưởng',
      group,
      bothHeads,
      TRAINING_HEAD_GROUPS.has(group) || SALE_HEAD_GROUPS.has(group),
    ]);
  }
  return cases;
}

describe('#274 assertCreateClassAllowed', () => {
  it.each([
    ['Admin', admin],
    ['Trưởng ban Đào tạo', trainingHead],
    ['Trưởng phòng', saleHead],
    ['kiêm hai role trưởng', bothHeads],
  ])('%s tạo được lớp chỉ có thông tin lớp', (_label, actor) => {
    expect(() =>
      assertCreateClassAllowed(actor, {
        ...base,
        status: ClassStatus.running,
      }),
    ).not.toThrow();
  });

  it.each(buildCases())('%s gửi %s → %s', (_label, group, actor, allowed) => {
    const run = () =>
      assertCreateClassAllowed(actor, { ...base, ...FIELD_GROUPS[group] });
    if (allowed) {
      expect(run).not.toThrow();
    } else {
      expect(run).toThrow(ForbiddenException);
    }
  });

  it.each([
    ['Quản lý lớp / Đào tạo', [StaffRole.training]],
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Kế toán chi', [StaffRole.accountant_expense]],
    ['CSKH', [StaffRole.customer_care]],
    ['Gia sư', [StaffRole.teacher]],
  ])('%s không được tạo lớp', (_label, roles) => {
    expect(() => assertCreateClassAllowed(actorWith(roles), base)).toThrow(
      'Chỉ Admin, Trưởng ban Đào tạo hoặc Trưởng phòng Sale & CSKH được tạo lớp.',
    );
  });

  it('403 liệt kê tên tiếng Việt của các trường bị từ chối', () => {
    expect(() =>
      assertCreateClassAllowed(trainingHead, {
        ...base,
        student_tuition_per_session: 200_000,
        tuition_package_total: 1_000_000,
        student_ids: ['UNIST-a1b2c3d4e5'],
      }),
    ).toThrow('Bạn không có quyền tạo lớp với các trường: Học phí, Học sinh.');
  });

  describe('24/12/2026: khung giờ gắn gia sư lúc tạo lớp', () => {
    const slot = (teacherId?: string) =>
      ({
        schedule: [
          { dayOfWeek: 1, from: '18:00:00', to: '19:30:00', teacherId },
        ],
      }) as unknown as Partial<CreateClassDto>;
    const msg =
      'Bạn không có quyền gán gia sư cho khung giờ — để «Chưa có gia sư», Trưởng ban Đào tạo gắn sau.';

    it('Trưởng phòng gắn gia sư vào khung giờ (không có quyền gia sư) → 403', () => {
      expect(() =>
        assertCreateClassAllowed(saleHead, {
          ...base,
          ...slot(OTHER_STAFF_ID),
        }),
      ).toThrow(new ForbiddenException(msg));
    });

    it('Trưởng phòng để khung giờ «Chưa có gia sư» được', () => {
      expect(() =>
        assertCreateClassAllowed(saleHead, { ...base, ...slot(undefined) }),
      ).not.toThrow();
    });

    it('25/12/2026: Trưởng ban gắn gia sư ngoài danh sách của form không bị 403 ở policy (service trả 400 như Admin)', () => {
      expect(() =>
        assertCreateClassAllowed(trainingHead, {
          ...base,
          ...slot(OTHER_STAFF_ID),
        }),
      ).not.toThrow();
    });

    it('Trưởng ban gắn gia sư có trong teachers[] được', () => {
      expect(() =>
        assertCreateClassAllowed(trainingHead, {
          ...base,
          ...slot(OTHER_STAFF_ID),
          teachers: [{ teacher_id: OTHER_STAFF_ID }],
        }),
      ).not.toThrow();
    });

    it('Admin gắn gia sư tuỳ ý được (giữ hành vi cũ)', () => {
      expect(() =>
        assertCreateClassAllowed(admin, { ...base, ...slot(OTHER_STAFF_ID) }),
      ).not.toThrow();
    });
  });

  it('mảng rỗng / null / no_attendance=false coi như không gửi', () => {
    expect(() =>
      assertCreateClassAllowed(saleHead, {
        ...base,
        teacher_ids: [],
        teachers: [],
        schedule: [],
        max_allowance_per_session: null,
        no_attendance: false,
      } as CreateClassDto),
    ).not.toThrow();
  });

  describe('#265: không tự gán mình làm gia sư', () => {
    it.each([
      ['teacher_ids', { teacher_ids: [SELF_STAFF_ID] }],
      ['teachers', { teachers: [{ teacher_id: SELF_STAFF_ID }] }],
    ])('Trưởng ban Đào tạo gửi mình trong %s → 403', (_label, payload) => {
      expect(() =>
        assertCreateClassAllowed(trainingHead, { ...base, ...payload }),
      ).toThrow(
        'Không được tự chỉnh lương, trợ cấp hoặc thanh toán của chính mình.',
      );
    });

    it.each([
      ['Trưởng ban Đào tạo', trainingHead],
      ['Trưởng phòng Sale & CSKH', saleHead],
    ])(
      '12/2026: %s tự gán mình làm Quản lý lớp kèm % của mình được',
      (_label, actor) => {
        expect(() =>
          assertCreateClassAllowed(actor, {
            ...base,
            training_manager_staff_id: SELF_STAFF_ID,
            training_manager_rate_percent: 5,
          }),
        ).not.toThrow();
      },
    );

    it.each([
      ['Trưởng ban Đào tạo', trainingHead],
      ['Trưởng phòng Sale & CSKH', saleHead],
    ])('%s đặt % trợ cấp cho Quản lý lớp khác được', (_label, actor) => {
      expect(() =>
        assertCreateClassAllowed(actor, {
          ...base,
          training_manager_staff_id: OTHER_STAFF_ID,
          training_manager_rate_percent: 5,
        }),
      ).not.toThrow();
    });

    it('Admin tự gán mình làm gia sư được', () => {
      expect(() =>
        assertCreateClassAllowed(
          { ...admin, staffId: SELF_STAFF_ID },
          { ...base, teacher_ids: [SELF_STAFF_ID] },
        ),
      ).not.toThrow();
    });
  });
});

describe('#274 assertUpdateClassBasicInfoAllowed', () => {
  const headFields: UpdateClassBasicInfoDto = {
    name: 'Lớp mới',
    course_id: 'course-2',
    max_students: 20,
  };

  it.each([
    ['Admin', admin],
    ['Trưởng ban Đào tạo', trainingHead],
    ['Trưởng phòng', saleHead],
    ['kiêm hai role trưởng', bothHeads],
  ])('%s sửa được tên, khoá học, sĩ số', (_label, actor) => {
    expect(() =>
      assertUpdateClassBasicInfoAllowed(actor, headFields),
    ).not.toThrow();
  });

  const adminOnlyFields: [string, UpdateClassBasicInfoDto][] = [
    [
      'allowance_per_session_per_student',
      { allowance_per_session_per_student: 1 },
    ],
    ['max_allowance_per_session', { max_allowance_per_session: 1 }],
    ['scale_amount', { scale_amount: 1 }],
    ['content_access_expires_at', { content_access_expires_at: '2026-12-31' }],
  ];

  describe.each([
    ['Trưởng ban Đào tạo', trainingHead],
    ['Trưởng phòng', saleHead],
    ['kiêm hai role trưởng', bothHeads],
  ])('%s', (_label, actor) => {
    it.each(adminOnlyFields)('gửi %s → 403', (_field, dto) => {
      expect(() =>
        assertUpdateClassBasicInfoAllowed(actor, { ...headFields, ...dto }),
      ).toThrow(ForbiddenException);
    });

    // Mở lại lớp: trưởng gửi status. running → ended qua basic-info bị
    // service chặn (phải qua POST /class/:id/end), không phải policy trường.
    it('gửi status running (mở lại lớp) được', () => {
      expect(() =>
        assertUpdateClassBasicInfoAllowed(actor, {
          ...headFields,
          status: ClassStatus.running,
        }),
      ).not.toThrow();
    });

    it.each([true, false])(
      '24/12/2026: bật/tắt «Không cần điểm danh» (%s) được',
      (noAttendance) => {
        expect(() =>
          assertUpdateClassBasicInfoAllowed(actor, {
            ...headFields,
            no_attendance: noAttendance,
          }),
        ).not.toThrow();
      },
    );
  });

  it.each(adminOnlyFields)('Admin gửi %s được', (_field, dto) => {
    expect(() =>
      assertUpdateClassBasicInfoAllowed(admin, { ...headFields, ...dto }),
    ).not.toThrow();
  });

  it.each([
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Quản lý lớp / Đào tạo', [StaffRole.training]],
  ])('%s không được sửa Thông tin lớp', (_label, roles) => {
    expect(() =>
      assertUpdateClassBasicInfoAllowed(actorWith(roles), headFields),
    ).toThrow(ForbiddenException);
  });
});

describe('24/12/2026 assertUpdateClassPricingModeAllowed', () => {
  it.each([
    ['Admin', admin],
    ['Trưởng ban Đào tạo', trainingHead],
    ['Trưởng phòng', saleHead],
    ['kiêm hai role trưởng', bothHeads],
  ])('%s đổi được cách thu học phí', (_label, actor) => {
    expect(() => assertUpdateClassPricingModeAllowed(actor)).not.toThrow();
  });

  it.each([
    ['Quản lý lớp / Đào tạo', [StaffRole.training]],
    ['Kế toán thu', [StaffRole.accountant_income]],
    ['Kế toán chi', [StaffRole.accountant_expense]],
    ['CSKH', [StaffRole.customer_care]],
  ])('%s → 403', (_label, roles) => {
    expect(() => assertUpdateClassPricingModeAllowed(actorWith(roles))).toThrow(
      ForbiddenException,
    );
  });
});

describe('25/12/2026 quyền gán gia sư cho khung giờ khi sửa lịch', () => {
  it.each([
    ['Admin', admin, null, true],
    ['Trưởng ban Đào tạo', trainingHead, null, true],
    ['kiêm hai role trưởng', bothHeads, null, true],
    ['Trưởng phòng là Quản lý lớp của lớp', saleHead, SELF_STAFF_ID, true],
    ['Trưởng phòng không quản lý lớp', saleHead, OTHER_STAFF_ID, false],
    ['Trưởng phòng, lớp chưa có Quản lý lớp', saleHead, null, false],
  ])(
    '%s → canAssignScheduleSlotTeachers = %#',
    (_label, actor, managerId, expected) => {
      expect(canAssignScheduleSlotTeachers(actor, managerId)).toBe(expected);
    },
  );

  it('actor không có staffId không khớp Quản lý lớp null', () => {
    expect(
      canAssignScheduleSlotTeachers(
        { isAdmin: false, staffId: null, roles: [] },
        null,
      ),
    ).toBe(false);
  });

  const previous = new Map<string, string | null>([
    ['slot-a', 'teacher-1'],
    ['slot-b', null],
  ]);

  it.each([
    [
      'giữ nguyên gia sư (đổi giờ)',
      [{ id: 'slot-a', teacherId: 'teacher-1' }],
      false,
    ],
    ['slot cũ vẫn chưa có gia sư', [{ id: 'slot-b', teacherId: null }], false],
    [
      'slot cũ gửi chuỗi rỗng = chưa có gia sư',
      [{ id: 'slot-b', teacherId: '' }],
      false,
    ],
    ['slot mới chưa có gia sư', [{ teacherId: undefined }], false],
    ['đổi gia sư', [{ id: 'slot-a', teacherId: 'teacher-2' }], true],
    ['gỡ gia sư', [{ id: 'slot-a', teacherId: null }], true],
    [
      'gắn gia sư vào slot chưa có',
      [{ id: 'slot-b', teacherId: 'teacher-1' }],
      true,
    ],
    ['slot mới có gia sư', [{ teacherId: 'teacher-1' }], true],
    [
      'id lạ (không còn active) có gia sư',
      [{ id: 'slot-x', teacherId: 'teacher-1' }],
      true,
    ],
  ])('%s → hasScheduleSlotTeacherChange = %s', (_label, slots, expected) => {
    expect(hasScheduleSlotTeacherChange(slots, previous)).toBe(expected);
  });
});
