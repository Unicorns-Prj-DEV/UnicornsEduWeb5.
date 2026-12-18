import ExcelJS from 'exceljs';
import { StaffTutorExportExcelService } from './staff-tutor-export-excel.service';

describe('StaffTutorExportExcelService', () => {
  const service = new StaffTutorExportExcelService();

  async function load(buffer: Buffer) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    return workbook.getWorksheet('Gia sư')!;
  }

  it('ghi trường đại học, thành tích nổi bật và toàn bộ thành tích mỗi gia sư', async () => {
    const buffer = await service.toExcelBuffer({
      rows: [
        {
          id: 's1',
          fullName: 'Nguyễn Văn A',
          email: 'a@example.com',
          status: 'active',
          university: 'ĐH Bách khoa Hà Nội',
          achievements: ['HCV IOI 2022', 'Giải Nhất HSG QG Tin 2021'],
          avatarPath: null,
          achievementImagePaths: [null, null],
        },
        {
          id: 's2',
          fullName: 'Trần Thị B',
          email: null,
          status: 'inactive',
          university: null,
          achievements: [],
          avatarPath: null,
          achievementImagePaths: [],
        },
      ],
      truncated: false,
      total: 2,
      generatedAt: new Date('2026-12-18T00:00:00Z'),
    });

    const sheet = await load(buffer);
    expect(
      (sheet.getRow(1).values as unknown[]).filter((v) => v != null),
    ).toEqual([
      'Họ tên',
      'Email',
      'Trạng thái',
      'Trường đại học',
      'Tất cả thành tích',
    ]);

    const first = sheet.getRow(2);
    expect(first.getCell(1).value).toBe('Nguyễn Văn A');
    expect(first.getCell(2).value).toBe('a@example.com');
    expect(first.getCell(3).value).toBe('Hoạt động');
    expect(first.getCell(4).value).toBe('ĐH Bách khoa Hà Nội');
    expect(first.getCell(5).value).toBe(
      '• HCV IOI 2022\n• Giải Nhất HSG QG Tin 2021',
    );

    const second = sheet.getRow(3);
    expect(second.getCell(3).value).toBe('Ngừng hoạt động');
    expect(second.getCell(5).value ?? '').toBe('');
    expect(sheet.rowCount).toBe(3);
  });

  it('thêm dòng ghi chú khi bị cắt bớt theo trần xuất', async () => {
    const buffer = await service.toExcelBuffer({
      rows: [
        {
          id: 's1',
          fullName: 'A',
          email: null,
          status: 'active',
          university: null,
          achievements: [],
          avatarPath: null,
          achievementImagePaths: [],
        },
      ],
      truncated: true,
      total: 9000,
      generatedAt: new Date(),
    });

    const sheet = await load(buffer);
    expect(sheet.getRow(3).getCell(1).text).toContain('1/9000');
  });

  it('thêm cột Thư mục ảnh (link tương đối) + Số ảnh khi Excel nằm trong ZIP', async () => {
    const buffer = await service.toExcelBuffer(
      {
        rows: [
          {
            id: 's1',
            fullName: 'A',
            email: null,
            status: 'active',
            university: null,
            achievements: [],
            avatarPath: 'u/a.jpg',
            achievementImagePaths: [],
          },
        ],
        truncated: false,
        total: 1,
        generatedAt: new Date(),
      },
      {
        imageFolders: new Map([['s1', { folder: 'anh/001-a', imageCount: 1 }]]),
      },
    );

    const sheet = await load(buffer);
    expect(sheet.getRow(1).getCell(6).value).toBe('Thư mục ảnh');
    expect(sheet.getRow(2).getCell(6).value).toEqual({
      text: 'anh/001-a',
      hyperlink: 'anh/001-a',
    });
    expect(sheet.getRow(2).getCell(7).value).toBe(1);
  });
});
