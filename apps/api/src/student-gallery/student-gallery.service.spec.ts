import { BadRequestException, NotFoundException } from '@nestjs/common';
import { StudentGalleryService } from './student-gallery.service';

describe('StudentGalleryService.assertCompleteReorder', () => {
  const service = new StudentGalleryService({} as never);

  it('accepts a complete permutation', () => {
    expect(() =>
      service.assertCompleteReorder(['a', 'b', 'c'], ['c', 'a', 'b']),
    ).not.toThrow();
  });

  it('rejects missing or extra ids', () => {
    expect(() => service.assertCompleteReorder(['a', 'b'], ['a'])).toThrow(
      BadRequestException,
    );
    expect(() => service.assertCompleteReorder(['a'], ['a', 'b'])).toThrow(
      BadRequestException,
    );
  });

  it('rejects unknown ids', () => {
    expect(() => service.assertCompleteReorder(['a', 'b'], ['a', 'x'])).toThrow(
      BadRequestException,
    );
  });
});

describe('StudentGalleryService.assertCanViewStudentGallery (24/12)', () => {
  const prisma = {
    staffInfo: { findUnique: jest.fn() },
    customerCareService: { findUnique: jest.fn() },
  };
  const service = new StudentGalleryService(prisma as never);
  const staffActor = { userId: 'u-1', roleType: 'staff' };

  beforeEach(() => jest.clearAllMocks());

  it('CSKH xem gallery học sinh của CSKH khác → 404', async () => {
    prisma.staffInfo.findUnique.mockResolvedValue({
      id: 'cskh-1',
      roles: ['customer_care'],
    });
    prisma.customerCareService.findUnique.mockResolvedValue({
      staffId: 'cskh-2',
    });
    await expect(
      service.assertCanViewStudentGallery('UNIST-1', staffActor),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('CSKH xem gallery học sinh mình chăm sóc', async () => {
    prisma.staffInfo.findUnique.mockResolvedValue({
      id: 'cskh-1',
      roles: ['customer_care'],
    });
    prisma.customerCareService.findUnique.mockResolvedValue({
      staffId: 'cskh-1',
    });
    await expect(
      service.assertCanViewStudentGallery('UNIST-1', staffActor),
    ).resolves.toBeUndefined();
  });
});
