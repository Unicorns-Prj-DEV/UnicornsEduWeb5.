/**
 * HTML từ TipTap không có nội dung hiển thị: chỉ thẻ rỗng / khoảng trắng.
 * Công thức, ảnh, bảng, khối code tính là có nội dung dù không có chữ.
 */
export function isBlankHtml(html: string): boolean {
  if (/data-latex=|<img|<table|<pre/i.test(html)) return false;
  return (
    html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim() === ""
  );
}
