-- Tác giả câu hỏi (24/12/2026, CONTEXT.md «Tác giả câu hỏi»): nhân sự đã tạo câu.
-- Gia sư / Trưởng ban Đào tạo chỉ sửa / xoá câu mình là tác giả; đội chuyên môn của khoá
-- và Admin sửa / xoá mọi câu. NULL = không truy được tác giả → câu của đội.
ALTER TABLE "questions" ADD COLUMN "created_by_staff_id" TEXT;

CREATE INDEX "questions_created_by_staff_id_idx" ON "questions"("created_by_staff_id");

ALTER TABLE "questions" ADD CONSTRAINT "questions_created_by_staff_id_fkey" FOREIGN KEY ("created_by_staff_id") REFERENCES "staff_info"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill từ lịch sử thao tác: mọi đường tạo câu (form câu, câu viết trong bộ, nhập hàng
-- loạt / nhập từ AI) đều ghi một dòng `action_history` (entity_type = 'question',
-- action_type = 'create') cho từng câu từ bản đầu tiên của ngân hàng câu hỏi.
-- Lấy dòng tạo sớm nhất của mỗi câu, map user → hồ sơ nhân sự qua `staff_info.user_id`.
-- Câu không có dòng tạo, người tạo không có hồ sơ nhân sự (Admin thuần) hoặc dòng tạo
-- không ghi user (seed script) giữ NULL = câu của đội.
UPDATE "questions" AS q
SET "created_by_staff_id" = s."id"
FROM (
  SELECT DISTINCT ON (ah."entity_id") ah."entity_id", ah."user_id"
  FROM "action_history" AS ah
  WHERE ah."entity_type" = 'question'
    AND ah."action_type" = 'create'
    AND ah."entity_id" IS NOT NULL
    AND ah."user_id" IS NOT NULL
  ORDER BY ah."entity_id", ah."created_at" ASC, ah."id" ASC
) AS first_create
JOIN "staff_info" AS s ON s."user_id" = first_create."user_id"
WHERE q."id" = first_create."entity_id"
  AND q."created_by_staff_id" IS NULL;
