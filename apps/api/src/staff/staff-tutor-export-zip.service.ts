import { Injectable, Logger } from '@nestjs/common';
import archiver from 'archiver';
import { extname } from 'node:path';
import type { Readable } from 'node:stream';
import type {
  StaffTutorExportImageFolderDto,
  StaffTutorExportPayloadDto,
  StaffTutorExportRowDto,
} from 'src/dtos/staff.dto';
import {
  ACHIEVEMENT_STORAGE_BUCKET,
  AVATAR_STORAGE_BUCKET,
} from 'src/storage/media-buckets';
import { getSupabaseAdminClient } from 'src/storage/supabase-storage';
import { StaffTutorExportExcelService } from './staff-tutor-export-excel.service';

/** Số ảnh tải song song từ Supabase Storage. */
const DOWNLOAD_CONCURRENCY = 4;
/** Số entry đã append mà archiver chưa ghi xong — chặn RAM khi client tải chậm. */
const MAX_PENDING_ENTRIES = 8;
const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
]);

export const TUTOR_EXPORT_EXCEL_NAME = 'danh-sach-gia-su.xlsx';
export const TUTOR_EXPORT_ERROR_LOG_NAME = 'LOI-TAI-ANH.txt';

export interface TutorExportImageJob {
  /** Đường dẫn file trong ZIP. */
  zipPath: string;
  bucket: string;
  storagePath: string;
  staffName: string;
  /** Mô tả ảnh cho file log lỗi, vd «Ảnh đại diện» / «Thành tích: HCV IOI». */
  label: string;
}

/** Bỏ dấu tiếng Việt → slug ASCII an toàn cho tên file/thư mục trong ZIP. */
export function toZipSlug(value: string, maxLength = 60): string {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug || 'khong-ten';
}

function imageExtension(storagePath: string): string {
  const ext = extname(storagePath).toLowerCase();
  return ALLOWED_IMAGE_EXTENSIONS.has(ext) ? ext : '.jpg';
}

/**
 * Lên danh sách ảnh cần tải + thư mục từng gia sư (thuần, không I/O).
 * Thư mục `anh/<STT 3 số>-<slug tên>` — STT khớp cột «#» trong Excel.
 */
export function planTutorExportImages(rows: StaffTutorExportRowDto[]): {
  folders: Map<string, StaffTutorExportImageFolderDto>;
  jobs: TutorExportImageJob[];
} {
  const folders = new Map<string, StaffTutorExportImageFolderDto>();
  const jobs: TutorExportImageJob[] = [];

  rows.forEach((row, index) => {
    const folder = `anh/${String(index + 1).padStart(3, '0')}-${toZipSlug(row.fullName)}`;
    const staffName = row.fullName || '—';
    const rowJobs: TutorExportImageJob[] = [];

    if (row.avatarPath) {
      rowJobs.push({
        zipPath: `${folder}/anh-dai-dien${imageExtension(row.avatarPath)}`,
        bucket: AVATAR_STORAGE_BUCKET,
        storagePath: row.avatarPath,
        staffName,
        label: 'Ảnh đại diện',
      });
    }

    row.achievementImagePaths.forEach((storagePath, achievementIndex) => {
      if (!storagePath) return;
      const title = row.achievements[achievementIndex] ?? '';
      const order = String(achievementIndex + 1).padStart(2, '0');
      rowJobs.push({
        zipPath: `${folder}/thanh-tich-${order}-${toZipSlug(title, 40)}${imageExtension(storagePath)}`,
        bucket: ACHIEVEMENT_STORAGE_BUCKET,
        storagePath,
        staffName,
        label: `Thành tích: ${title}`,
      });
    });

    folders.set(row.id, { folder, imageCount: rowJobs.length });
    jobs.push(...rowJobs);
  });

  return { folders, jobs };
}

/**
 * ZIP «Danh sách gia sư kèm ảnh gốc»: Excel (có cột Thư mục ảnh) + ảnh đại diện
 * và ảnh thành tích gốc (bucket private, không watermark). Stream thẳng ra client
 * để không giữ toàn bộ ảnh trong RAM.
 */
@Injectable()
export class StaffTutorExportZipService {
  private readonly logger = new Logger(StaffTutorExportZipService.name);

  constructor(private readonly excelService: StaffTutorExportExcelService) {}

  async createZipStream(
    payload: StaffTutorExportPayloadDto,
  ): Promise<{ stream: Readable; abort: () => void }> {
    // Thiếu cấu hình Storage → ném 400 trước khi gửi byte nào.
    const supabase = getSupabaseAdminClient();
    const { folders, jobs } = planTutorExportImages(payload.rows);
    const excelBuffer = await this.excelService.toExcelBuffer(payload, {
      imageFolders: folders,
    });

    const archive = archiver('zip', { zlib: { level: 6 } });
    let aborted = false;
    let pendingEntries = 0;
    const waiters: Array<() => void> = [];

    archive.on('entry', () => {
      pendingEntries -= 1;
      waiters.shift()?.();
    });
    archive.on('warning', (err) => {
      this.logger.warn(`Tutor export ZIP warning: ${err.message}`);
    });
    const releaseWaiters = () =>
      waiters.splice(0).forEach((resolve) => resolve());
    archive.on('error', (err) => {
      aborted = true;
      releaseWaiters();
      this.logger.error(`Tutor export ZIP failed: ${err.message}`);
    });

    const appendBounded = async (
      source: Buffer | string,
      data: archiver.EntryData & { store?: boolean },
    ) => {
      while (pendingEntries >= MAX_PENDING_ENTRIES && !aborted) {
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
      if (aborted) return;
      pendingEntries += 1;
      archive.append(source, data);
    };

    const downloadImage = async (job: TutorExportImageJob): Promise<Buffer> => {
      const { data, error } = await supabase.storage
        .from(job.bucket)
        .download(job.storagePath);
      if (error || !data) {
        throw new Error(error?.message ?? 'Không tải được ảnh');
      }
      return Buffer.from(await data.arrayBuffer());
    };

    const run = async () => {
      await appendBounded(excelBuffer, { name: TUTOR_EXPORT_EXCEL_NAME });

      const failures: string[] = [];
      let nextJob = 0;
      const worker = async () => {
        while (!aborted && nextJob < jobs.length) {
          const job = jobs[nextJob++];
          try {
            const buffer = await downloadImage(job);
            // Ảnh đã nén sẵn → STORE, đỡ tốn CPU nén lại.
            await appendBounded(buffer, { name: job.zipPath, store: true });
          } catch (err) {
            failures.push(
              `${job.staffName} — ${job.label} (${job.storagePath}): ${(err as Error).message}`,
            );
          }
        }
      };
      await Promise.all(
        Array.from(
          { length: Math.min(DOWNLOAD_CONCURRENCY, jobs.length) },
          () => worker(),
        ),
      );
      if (aborted) return;

      if (failures.length > 0) {
        this.logger.warn(
          `Tutor export ZIP: ${failures.length}/${jobs.length} ảnh tải lỗi`,
        );
        await appendBounded(
          [
            `Không tải được ${failures.length}/${jobs.length} ảnh — cột «Số ảnh» trong Excel tính cả các ảnh này.`,
            '',
            ...failures,
            '',
          ].join('\n'),
          { name: TUTOR_EXPORT_ERROR_LOG_NAME },
        );
      }
      await archive.finalize();
    };

    void run().catch((err: Error) => {
      aborted = true;
      this.logger.error(`Tutor export ZIP aborted: ${err.message}`);
      archive.abort();
    });

    return {
      stream: archive,
      abort: () => {
        if (aborted) return;
        aborted = true;
        releaseWaiters();
        archive.abort();
      },
    };
  }
}
