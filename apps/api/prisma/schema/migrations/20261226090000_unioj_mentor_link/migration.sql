-- Liên kết mentor LMS ↔ UNIOJ (instance IT, 17/12/2026): gia sư nhập username OJ, UNIOJ hỏi
-- chủ tài khoản xác nhận; outbox lệnh gỡ/bật role mentor riêng (không đụng bảng học sinh).
CREATE TYPE "UniojMentorLinkStatus" AS ENUM ('pending', 'linked', 'declined', 'cancelled');
CREATE TYPE "UniojMentorSyncAction" AS ENUM ('deactivate', 'activate');
CREATE TYPE "UniojMentorSyncStatus" AS ENUM ('pending', 'done', 'failed');

CREATE TABLE "unioj_mentor_links" (
    "staff_id" TEXT NOT NULL,
    "username" VARCHAR(150) NOT NULL,
    "status" "UniojMentorLinkStatus" NOT NULL,
    "role_active" BOOLEAN,
    "organization_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "requested_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "checked_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "unioj_mentor_links_pkey" PRIMARY KEY ("staff_id")
);

CREATE INDEX "unioj_mentor_links_username_idx" ON "unioj_mentor_links"("username");

ALTER TABLE "unioj_mentor_links" ADD CONSTRAINT "unioj_mentor_links_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_info"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "unioj_mentor_sync_events" (
    "id" VARCHAR(26) NOT NULL,
    "external_id" VARCHAR(64) NOT NULL,
    "action" "UniojMentorSyncAction" NOT NULL,
    "reason" VARCHAR(32) NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "UniojMentorSyncStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(500),
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "unioj_mentor_sync_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "unioj_mentor_sync_events_status_next_attempt_at_idx" ON "unioj_mentor_sync_events"("status", "next_attempt_at");
CREATE INDEX "unioj_mentor_sync_events_external_id_idx" ON "unioj_mentor_sync_events"("external_id");
