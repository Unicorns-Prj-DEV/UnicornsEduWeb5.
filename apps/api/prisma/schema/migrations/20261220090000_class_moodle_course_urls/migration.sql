-- Liên kết Moodle chuyển từ khoá (courses) sang từng lớp (classes): mỗi lớp gắn khoá Moodle riêng.
ALTER TABLE "classes" ADD COLUMN "moodle_course_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Giữ cấu hình cũ: lớp kế thừa link Moodle đang đặt ở khoá của nó.
UPDATE "classes" AS c
SET "moodle_course_urls" = co."moodle_course_urls"
FROM "courses" AS co
WHERE c."course_id" = co."id"
  AND cardinality(co."moodle_course_urls") > 0;

-- `courses.moodle_course_urls` giữ lại (deprecated, code không đọc/ghi) 1 bản phát hành rồi xoá.
