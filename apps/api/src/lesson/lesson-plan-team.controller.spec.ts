import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { DECORATORS } from '@nestjs/swagger/dist/constants';
import { StaffRole, UserRole } from 'generated/enums';
import { ROLES_KEY } from 'src/auth/decorators/roles.decorator';
import { ParseStaffIdPipe } from 'src/common/pipes/parse-entity-id.pipe';
import { UpdateLessonPlanTeamRolesDto } from 'src/dtos/lesson-plan-team.dto';
import { LessonPlanTeamController } from './lesson-plan-team.controller';
import { LessonPlanTeamService } from './lesson-plan-team.service';

function getHandler(methodName: string): (...args: never[]) => unknown {
  const descriptor = Object.getOwnPropertyDescriptor(
    LessonPlanTeamController.prototype,
    methodName,
  );
  const methodTarget: unknown = descriptor?.value;
  if (typeof methodTarget !== 'function') {
    throw new Error(`LessonPlanTeamController.${methodName} not found`);
  }
  return methodTarget as (...args: never[]) => unknown;
}

const headUser = {
  id: 'user-head',
  email: 'head@example.com',
  accountHandle: 'head',
  roleType: UserRole.staff,
};

describe('LessonPlanTeamController — bật/tắt role Ban Chuyên môn (25/12/2026)', () => {
  it('route xem đội giữ quyền class (Admin + staff)', () => {
    expect(
      Reflect.getMetadata(ROLES_KEY, getHandler('listMembers')),
    ).toBeUndefined();
    expect(Reflect.getMetadata(ROLES_KEY, LessonPlanTeamController)).toEqual([
      UserRole.admin,
      UserRole.staff,
    ]);
  });

  it.each(['updateMemberRoles', 'listRoleCandidates'])(
    '%s chỉ cho staff (Admin không role trưởng bị từ chối như Trưởng ban Đào tạo)',
    (methodName) => {
      expect(Reflect.getMetadata(ROLES_KEY, getHandler(methodName))).toEqual([
        UserRole.staff,
      ]);
    },
  );

  it('PATCH khai báo Swagger 200/400/403/404', () => {
    const responses = Reflect.getMetadata(
      DECORATORS.API_RESPONSE,
      getHandler('updateMemberRoles'),
    ) as Record<string, { description?: string }>;
    expect(Object.keys(responses).sort()).toEqual(['200', '400', '403', '404']);
    const operation = Reflect.getMetadata(
      DECORATORS.API_OPERATION,
      getHandler('updateMemberRoles'),
    ) as { summary?: string };
    expect(operation.summary).toMatch(/Ban Chuyên môn/);
  });

  it('staffId đi qua ParseStaffIdPipe (id sai định dạng → 400)', () => {
    const args = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      LessonPlanTeamController,
      'updateMemberRoles',
    ) as Record<string, { data?: string; pipes?: unknown[] }>;
    const staffIdArg = Object.values(args).find(
      (arg) => arg.data === 'staffId',
    );
    expect(staffIdArg?.pipes?.[0]).toBeInstanceOf(ParseStaffIdPipe);
    expect(() => new ParseStaffIdPipe().transform('not-a-staff-id')).toThrow(
      BadRequestException,
    );
  });

  it.each([[[StaffRole.lesson_plan]], [[]]])(
    'body roles %j hợp lệ',
    async (roles) => {
      const pipe = new ValidationPipe({ transform: true, whitelist: true });
      await expect(
        pipe.transform(
          { roles },
          { type: 'body', metatype: UpdateLessonPlanTeamRolesDto },
        ),
      ).resolves.toEqual({ roles });
    },
  );

  it.each([[{}], [{ roles: 'lesson_plan' }], [{ roles: ['not_a_role'] }]])(
    'body %j → 400',
    async (body) => {
      const pipe = new ValidationPipe({ transform: true, whitelist: true });
      await expect(
        pipe.transform(body, {
          type: 'body',
          metatype: UpdateLessonPlanTeamRolesDto,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('chuyển người gọi + staffId + body cho service', async () => {
    const service = {
      updateMemberRoles: jest
        .fn()
        .mockResolvedValue({ id: 'UNISTAFF-0000000001', roles: [] }),
      listRoleCandidates: jest.fn().mockResolvedValue({
        data: [],
        meta: { total: 0, page: 1, limit: 20 },
      }),
    };
    const controller = new LessonPlanTeamController(
      service as unknown as LessonPlanTeamService,
    );

    await expect(
      controller.updateMemberRoles(headUser, 'UNISTAFF-0000000001', {
        roles: [],
      }),
    ).resolves.toEqual({ id: 'UNISTAFF-0000000001', roles: [] });
    expect(service.updateMemberRoles).toHaveBeenCalledWith(
      headUser,
      'UNISTAFF-0000000001',
      { roles: [] },
    );

    await controller.listRoleCandidates(headUser, { search: 'An' });
    expect(service.listRoleCandidates).toHaveBeenCalledWith(headUser, {
      search: 'An',
    });
  });
});
