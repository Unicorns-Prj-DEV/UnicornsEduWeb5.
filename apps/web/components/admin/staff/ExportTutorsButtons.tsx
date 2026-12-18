"use client";

import type { ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileArchive, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  downloadStaffTutorExportExcel,
  downloadStaffTutorExportZip,
} from "@/lib/apis/staff.api";
import type { StaffTutorExportParams } from "@/dtos/staff.dto";
import { cn } from "@/lib/utils";

type Props = {
  /** Bộ lọc hiện tại của danh sách nhân sự (role luôn là gia sư ở server). */
  filters: StaffTutorExportParams;
  className?: string;
};

type ToastContext = { toastId: string | number };

const ZIP_TOAST_ID = "staff-tutor-export-zip";

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatMegabytes(bytes: number) {
  return `${(bytes / (1024 * 1024)).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
}

function ExportButton({
  onClick,
  pending,
  disabled,
  icon,
  label,
  title,
}: {
  onClick: () => void;
  pending: boolean;
  disabled: boolean;
  icon: ReactNode;
  label: string;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-md border border-border-default bg-bg-surface px-4 py-2.5 text-sm font-medium text-text-primary transition hover:bg-bg-secondary focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:py-2"
    >
      {pending ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : icon}
      {label}
    </button>
  );
}

/**
 * Xuất danh sách gia sư theo bộ lọc đang áp:
 * - «Xuất Excel»: nhanh, chỉ dữ liệu (trường ĐH + thành tích).
 * - «Xuất kèm ảnh (ZIP)»: Excel + ảnh đại diện/thành tích gốc, mỗi gia sư một thư mục.
 */
export default function ExportTutorsButtons({ filters, className }: Props) {
  const excelMutation = useMutation<
    { blob: Blob; filename: string },
    unknown,
    StaffTutorExportParams,
    ToastContext
  >({
    mutationFn: downloadStaffTutorExportExcel,
    onMutate: () => ({ toastId: toast.loading("Đang tạo file Excel danh sách gia sư…") }),
    onSuccess: ({ blob, filename }, _vars, context) => {
      triggerBrowserDownload(blob, filename);
      toast.success("Đã tải xong danh sách gia sư.", { id: context?.toastId });
    },
    onError: (_error, _vars, context) => {
      toast.error("Không xuất được danh sách gia sư. Thử lại sau.", { id: context?.toastId });
    },
  });

  const zipMutation = useMutation({
    mutationFn: (params: StaffTutorExportParams) => {
      toast.loading("Đang gom ảnh gốc của gia sư… có thể mất vài phút.", { id: ZIP_TOAST_ID });
      // Server stream không có tổng dung lượng → chỉ báo số MB đã nhận.
      return downloadStaffTutorExportZip(params, (loaded) => {
        toast.loading(`Đang tải file ZIP… ${formatMegabytes(loaded)}`, { id: ZIP_TOAST_ID });
      });
    },
    onSuccess: ({ blob, filename }) => {
      triggerBrowserDownload(blob, filename);
      toast.success("Đã tải xong danh sách gia sư kèm ảnh.", { id: ZIP_TOAST_ID });
    },
    onError: () => {
      toast.error("Không xuất được file ZIP kèm ảnh. Thử lại sau.", { id: ZIP_TOAST_ID });
    },
  });

  const busy = excelMutation.isPending || zipMutation.isPending;

  return (
    <div className={cn("flex w-full flex-col gap-2 sm:w-auto sm:flex-row", className)}>
      <ExportButton
        onClick={() => excelMutation.mutate(filters)}
        pending={excelMutation.isPending}
        disabled={busy}
        icon={<FileSpreadsheet className="size-4 shrink-0" aria-hidden />}
        label="Xuất Excel gia sư"
        title="Xuất Excel gia sư (theo bộ lọc hiện tại) kèm trường đại học và thành tích"
      />
      <ExportButton
        onClick={() => zipMutation.mutate(filters)}
        pending={zipMutation.isPending}
        disabled={busy}
        icon={<FileArchive className="size-4 shrink-0" aria-hidden />}
        label="Xuất kèm ảnh (ZIP)"
        title="File ZIP: Excel + ảnh đại diện và ảnh thành tích gốc (không watermark), mỗi gia sư một thư mục"
      />
    </div>
  );
}
