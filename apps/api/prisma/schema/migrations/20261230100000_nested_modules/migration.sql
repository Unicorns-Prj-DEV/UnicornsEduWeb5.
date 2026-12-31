-- Chuyên đề con (2 tầng): modules.parent_id trỏ chuyên đề gốc cùng khoá.
-- Độ sâu + cùng khoá kiểm ở ứng dụng; DB chặn tự trỏ chính mình.
ALTER TABLE "modules" ADD COLUMN "parent_id" TEXT;

ALTER TABLE "modules"
  ADD CONSTRAINT "modules_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "modules"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "modules"
  ADD CONSTRAINT "modules_parent_not_self_check"
  CHECK ("parent_id" IS NULL OR "parent_id" <> "id");

CREATE INDEX "modules_parent_id_idx" ON "modules"("parent_id");
