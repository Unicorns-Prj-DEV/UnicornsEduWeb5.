type StaffUniojMentorRequirementInput = {
  uniojMentorLinkRequired?: boolean | null;
  uniojMentorLinked?: boolean | null;
} | null | undefined;

/**
 * Gia sư trên instance IT (bật đồng bộ mentor UNIOJ) phải có liên kết mentor OJ `linked`
 * (khớp `hasRequiredUniojMentorLink` ở API). API chỉ trả `uniojMentorLinkRequired = true`
 * khi điều kiện áp dụng; API cũ không trả thì không chặn ở client — gate gốc vẫn là
 * `staffProfileComplete` từ API.
 */
export function isMissingRequiredUniojMentorLink(
  staffInfo: StaffUniojMentorRequirementInput,
): boolean {
  return (
    staffInfo?.uniojMentorLinkRequired === true &&
    staffInfo.uniojMentorLinked !== true
  );
}
