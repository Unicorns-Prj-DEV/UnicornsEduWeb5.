"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

type ClassStudentNameLinkProps = {
  name: string;
  /** `null` → tên chữ thường (viewer không vào được hồ sơ học sinh). */
  href?: string | null;
  className?: string;
};

/**
 * Tên học sinh trong «Danh sách học sinh» của lớp: bấm mở hồ sơ học sinh khi
 * viewer có quyền (xem `resolveClassStudentProfileHref`). Dùng `<Link>` thay vì
 * `onClick` cả hàng vì hàng còn nút Điều chỉnh gói / Nghỉ học và link người
 * chăm sóc — link riêng giữ được middle-click / mở tab mới, không bấm nhầm.
 */
export default function ClassStudentNameLink({
  name,
  href,
  className,
}: ClassStudentNameLinkProps) {
  if (!href) {
    return <span className={className}>{name}</span>;
  }

  return (
    <Link
      href={href}
      className={cn(
        "underline-offset-2 hover:text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-border-focus",
        className,
      )}
    >
      {name}
    </Link>
  );
}
