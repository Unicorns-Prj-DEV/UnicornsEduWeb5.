import { Badge } from "@/components/ui/badge";

/**
 * Nhãn «Đã nghỉ dạy»: gia sư từng dạy lớp nhưng phân công không còn active —
 * lớp chỉ xem read-only (thông tin lớp + các buổi mình đã dạy).
 */
export default function FormerTeacherBadge({
  isFormerTeacher,
  className,
}: {
  isFormerTeacher?: boolean;
  className?: string;
}) {
  if (!isFormerTeacher) return null;
  return (
    <Badge
      variant="warning"
      className={className}
      title="Bạn đã nghỉ dạy lớp này — chỉ xem thông tin lớp và các buổi mình đã dạy"
    >
      Đã nghỉ dạy
    </Badge>
  );
}
