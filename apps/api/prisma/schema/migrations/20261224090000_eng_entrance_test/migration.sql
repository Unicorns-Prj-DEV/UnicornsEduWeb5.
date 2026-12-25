-- Test đầu vào (instance ENG): lớp được Admin đánh dấu + năm sinh áp dụng trên lần giao.
ALTER TABLE "classes" ADD COLUMN "is_entrance_test" BOOLEAN NOT NULL DEFAULT false;

-- Toàn instance tối đa một Lớp test đầu vào.
CREATE UNIQUE INDEX "classes_single_entrance_test_key"
  ON "classes" ("is_entrance_test")
  WHERE "is_entrance_test" = true;

ALTER TABLE "class_content_items"
  ADD COLUMN "target_birth_years" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];

-- Giai đoạn học trên mọi instance: hồ sơ mới mặc định Học sinh test; hồ sơ cũ giữ nguyên giá trị.
ALTER TABLE "student_info" ALTER COLUMN "learning_stage" SET DEFAULT 'test';
