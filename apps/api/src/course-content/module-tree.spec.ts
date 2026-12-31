import { BadRequestException } from '@nestjs/common';
import {
  assertValidModuleParent,
  moduleTreeLessonWhere,
  rootModuleIdOf,
  type ModuleParentCheck,
} from './module-tree';

const root = { id: 'root-1', courseId: 'course-1', parentId: null };

function check(overrides: Partial<ModuleParentCheck>): ModuleParentCheck {
  return {
    moduleId: 'mod-1',
    courseId: 'course-1',
    childCount: 0,
    parent: root,
    ...overrides,
  };
}

describe('assertValidModuleParent', () => {
  it('cho phép đưa về gốc (parent null), kể cả chuyên đề đang có con', () => {
    expect(() =>
      assertValidModuleParent(check({ parent: null, childCount: 3 })),
    ).not.toThrow();
  });

  it('cho phép tạo mới / chuyển vào một chuyên đề gốc cùng khoá', () => {
    expect(() => assertValidModuleParent(check({}))).not.toThrow();
    expect(() =>
      assertValidModuleParent(check({ moduleId: null })),
    ).not.toThrow();
  });

  it('chặn cha khác khoá', () => {
    expect(() =>
      assertValidModuleParent(
        check({ parent: { ...root, courseId: 'course-2' } }),
      ),
    ).toThrow(BadRequestException);
  });

  it('chặn cha là chính nó', () => {
    expect(() => assertValidModuleParent(check({ moduleId: root.id }))).toThrow(
      BadRequestException,
    );
  });

  it('chặn cha đang là chuyên đề con (tầng 3)', () => {
    expect(() =>
      assertValidModuleParent(
        check({ parent: { ...root, id: 'child-1', parentId: 'root-0' } }),
      ),
    ).toThrow(BadRequestException);
  });

  it('chặn chuyển chuyên đề đang có con vào chuyên đề khác', () => {
    expect(() => assertValidModuleParent(check({ childCount: 1 }))).toThrow(
      BadRequestException,
    );
  });
});

describe('cây chuyên đề', () => {
  it('rootModuleIdOf trả cha với chuyên đề con, chính nó với gốc', () => {
    expect(rootModuleIdOf({ id: 'c', parentId: 'r' })).toBe('r');
    expect(rootModuleIdOf({ id: 'r', parentId: null })).toBe('r');
  });

  it('moduleTreeLessonWhere gồm tiết của chính nó và của chuyên đề con', () => {
    expect(moduleTreeLessonWhere('r')).toEqual({
      OR: [{ moduleId: 'r' }, { module: { is: { parentId: 'r' } } }],
    });
  });
});
