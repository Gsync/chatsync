ALTER TABLE "messages" ADD COLUMN "template" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "variable_values" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_template_has_values" CHECK (("messages"."template" IS NULL) = ("messages"."variable_values" IS NULL));