ALTER TABLE "conversations" DROP CONSTRAINT "conversations_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "conversations" DROP COLUMN "user_id";