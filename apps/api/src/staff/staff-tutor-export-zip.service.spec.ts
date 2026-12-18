import { PassThrough } from 'node:stream';
import JSZip from 'jszip';
import type { StaffTutorExportRowDto } from 'src/dtos/staff.dto';
import { getSupabaseAdminClient } from 'src/storage/supabase-storage';
import { StaffTutorExportExcelService } from './staff-tutor-export-excel.service';
import {
  StaffTutorExportZipService,
  planTutorExportImages,
  toZipSlug,
} from './staff-tutor-export-zip.service';

jest.mock('src/storage/supabase-storage', () => ({
  getSupabaseAdminClient: jest.fn(),
}));

function row(
  overrides: Partial<StaffTutorExportRowDto>,
): StaffTutorExportRowDto {
  return {
    id: 's1',
    fullName: 'Nguyễn Văn Đức',
    email: null,
    status: 'active',
    university: null,
    achievements: [],
    avatarPath: null,
    achievementImagePaths: [],
    ...overrides,
  };
}

async function readStream(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const sink = new PassThrough();
  stream.pipe(sink);
  for await (const chunk of sink) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

describe('toZipSlug', () => {
  it('bỏ dấu tiếng Việt, đ → d, ký tự lạ → gạch nối', () => {
    expect(toZipSlug('Nguyễn Văn Đức')).toBe('nguyen-van-duc');
    expect(toZipSlug('HCV IOI 2022 / Top #1!')).toBe('hcv-ioi-2022-top-1');
    expect(toZipSlug('   ')).toBe('khong-ten');
  });
});

describe('planTutorExportImages', () => {
  it('mỗi gia sư một thư mục theo STT, ảnh đại diện + ảnh thành tích có ảnh', () => {
    const { folders, jobs } = planTutorExportImages([
      row({
        id: 's1',
        avatarPath: 'u1/avatar.PNG',
        achievements: ['HCV IOI 2022', 'Không ảnh', 'Giải Nhất HSG'],
        achievementImagePaths: ['s1/a.jpeg', null, 's1/c.bin'],
      }),
      row({ id: 's2', fullName: 'Trần B' }),
    ]);

    expect(jobs.map((j) => [j.zipPath, j.bucket, j.storagePath])).toEqual([
      ['anh/001-nguyen-van-duc/anh-dai-dien.png', 'avatars', 'u1/avatar.PNG'],
      [
        'anh/001-nguyen-van-duc/thanh-tich-01-hcv-ioi-2022.jpeg',
        'achievements',
        's1/a.jpeg',
      ],
      // Đuôi lạ → .jpg; STT thành tích giữ đúng vị trí (bỏ qua mục không ảnh).
      [
        'anh/001-nguyen-van-duc/thanh-tich-03-giai-nhat-hsg.jpg',
        'achievements',
        's1/c.bin',
      ],
    ]);
    expect(folders.get('s1')).toEqual({
      folder: 'anh/001-nguyen-van-duc',
      imageCount: 3,
    });
    expect(folders.get('s2')).toEqual({
      folder: 'anh/002-tran-b',
      imageCount: 0,
    });
  });
});

describe('StaffTutorExportZipService.createZipStream', () => {
  const download = jest.fn<
    Promise<{ data: Blob | null; error: { message: string } | null }>,
    [string, string]
  >();

  beforeEach(() => {
    download.mockReset();
    (getSupabaseAdminClient as jest.Mock).mockReturnValue({
      storage: {
        from: (bucket: string) => ({
          download: (p: string) => download(bucket, p),
        }),
      },
    });
  });

  it('ZIP gồm Excel + ảnh gốc; ảnh tải lỗi ghi vào LOI-TAI-ANH.txt', async () => {
    download.mockImplementation((bucket: string, path: string) =>
      Promise.resolve(
        path === 'missing.jpg'
          ? { data: null, error: { message: 'Object not found' } }
          : { data: new Blob([`${bucket}:${path}`]), error: null },
      ),
    );

    const service = new StaffTutorExportZipService(
      new StaffTutorExportExcelService(),
    );
    const { stream } = await service.createZipStream({
      rows: [
        row({
          avatarPath: 'u1/avatar.jpg',
          achievements: ['HCV IOI', 'Mất ảnh'],
          achievementImagePaths: ['s1/a.png', 'missing.jpg'],
        }),
      ],
      truncated: false,
      total: 1,
      generatedAt: new Date('2026-12-18T00:00:00Z'),
    });

    const zip = await JSZip.loadAsync(await readStream(stream));
    const names = Object.keys(zip.files)
      .filter((n) => !zip.files[n].dir)
      .sort();
    expect(names).toEqual([
      'LOI-TAI-ANH.txt',
      'anh/001-nguyen-van-duc/anh-dai-dien.jpg',
      'anh/001-nguyen-van-duc/thanh-tich-01-hcv-ioi.png',
      'danh-sach-gia-su.xlsx',
    ]);
    expect(
      await zip
        .file('anh/001-nguyen-van-duc/anh-dai-dien.jpg')!
        .async('string'),
    ).toBe('avatars:u1/avatar.jpg');
    const log = await zip.file('LOI-TAI-ANH.txt')!.async('string');
    expect(log).toContain('1/3');
    expect(log).toContain(
      'Thành tích: Mất ảnh (missing.jpg): Object not found',
    );
  });

  it('không có ảnh nào → chỉ có Excel, không có file lỗi', async () => {
    const service = new StaffTutorExportZipService(
      new StaffTutorExportExcelService(),
    );
    const { stream } = await service.createZipStream({
      rows: [row({})],
      truncated: false,
      total: 1,
      generatedAt: new Date(),
    });

    const zip = await JSZip.loadAsync(await readStream(stream));
    expect(Object.keys(zip.files)).toEqual(['danh-sach-gia-su.xlsx']);
    expect(download).not.toHaveBeenCalled();
  });
});
