import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type {
  StaffTutorExportImageFolderDto,
  StaffTutorExportPayloadDto,
} from 'src/dtos/staff.dto';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF3F4F6' },
};

const STATUS_LABELS: Record<'active' | 'inactive', string> = {
  active: 'Hoạt động',
  inactive: 'Ngừng hoạt động',
};

/** Xuất «Danh sách gia sư» (trường đại học + thành tích) sang một sheet Excel. */
@Injectable()
export class StaffTutorExportExcelService {
  /**
   * @param options.imageFolders — chỉ truyền khi Excel nằm trong ZIP kèm ảnh:
   *   thêm cột «Thư mục ảnh» (link tương đối tới thư mục trong ZIP) + «Số ảnh».
   */
  async toExcelBuffer(
    payload: StaffTutorExportPayloadDto,
    options?: { imageFolders?: Map<string, StaffTutorExportImageFolderDto> },
  ): Promise<Buffer> {
    const imageFolders = options?.imageFolders;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'UniEdu';
    workbook.created = payload.generatedAt;

    const sheet = workbook.addWorksheet('Gia sư', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    sheet.columns = [
      { header: 'Họ tên', key: 'fullName', width: 28 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Trạng thái', key: 'status', width: 16 },
      { header: 'Trường đại học', key: 'university', width: 32 },
      { header: 'Tất cả thành tích', key: 'achievements', width: 60 },
      ...(imageFolders
        ? [
            { header: 'Thư mục ảnh', key: 'imageFolder', width: 34 },
            { header: 'Số ảnh', key: 'imageCount', width: 10 },
          ]
        : []),
    ];

    const header = sheet.getRow(1);
    header.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = HEADER_FILL;
      cell.border = { bottom: { style: 'thin' } };
      cell.alignment = { vertical: 'middle' };
    });
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columns.length },
    };

    payload.rows.forEach((row) => {
      const added = sheet.addRow({
        fullName: row.fullName || '—',
        email: row.email ?? '',
        status: STATUS_LABELS[row.status],
        university: row.university ?? '',
        // Mỗi thành tích một dòng trong ô (wrapText) — đọc được, lọc được bằng Ctrl+F.
        achievements: row.achievements.map((t) => `• ${t}`).join('\n'),
      });
      added.alignment = { vertical: 'top', wrapText: true };

      const folder = imageFolders?.get(row.id);
      if (imageFolders) {
        const folderCell = added.getCell('imageFolder');
        // Link tương đối: Excel mở thư mục cạnh file .xlsx sau khi giải nén ZIP.
        folderCell.value =
          folder && folder.imageCount > 0
            ? { text: folder.folder, hyperlink: folder.folder }
            : '';
        if (folder && folder.imageCount > 0) {
          folderCell.font = { color: { argb: 'FF2563EB' }, underline: true };
        }
        added.getCell('imageCount').value = folder?.imageCount ?? 0;
      }
    });

    if (payload.truncated) {
      const note = sheet.addRow([]);
      note.getCell(1).value =
        `Đã cắt bớt — chỉ xuất ${payload.rows.length}/${payload.total} gia sư đầu tiên.`;
      note.getCell(1).font = { italic: true, color: { argb: 'FF666666' } };
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }
}
