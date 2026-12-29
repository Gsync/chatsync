ALTER TABLE "test_cases" DROP CONSTRAINT "test_cases_has_values";--> statement-breakpoint
ALTER TABLE "run_results" ALTER COLUMN "template" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "test_cases" ALTER COLUMN "template" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "run_results" ADD COLUMN "original_exchange" jsonb;--> statement-breakpoint
ALTER TABLE "test_cases" ADD COLUMN "plain_text" text;--> statement-breakpoint
ALTER TABLE "test_cases" ADD COLUMN "original_exchange" jsonb;--> statement-breakpoint
UPDATE "test_cases" SET "original_exchange" = jsonb_build_object(
	'systemPrompt', "system_prompt",
	'plainText', NULL,
	'template', "template",
	'variableValues', "variable_values",
	'temperature', "temperature",
	'modelId', "model_id",
	'modelName', "model_name",
	'reply', "reply",
	'finishReason', "finish_reason"
);--> statement-breakpoint
UPDATE "run_results" SET "original_exchange" = jsonb_build_object(
	'systemPrompt', "original_system_prompt",
	'plainText', NULL,
	'template', "original_template",
	'variableValues', "variable_values",
	'temperature', "original_temperature",
	'modelId', "original_model_id",
	'modelName', "original_model_name",
	'reply', "original_reply",
	'finishReason', "original_finish_reason"
);--> statement-breakpoint
-- The old columns are dropped next. An error here undoes the whole migration.
DO $$
BEGIN
	IF EXISTS (
		SELECT FROM "test_cases" WHERE
			("original_exchange" ->> 'systemPrompt') IS DISTINCT FROM "system_prompt"
			OR ("original_exchange" -> 'plainText') IS DISTINCT FROM 'null'::jsonb
			OR ("original_exchange" ->> 'template') IS DISTINCT FROM "template"
			OR ("original_exchange" -> 'variableValues') IS DISTINCT FROM "variable_values"
			OR ("original_exchange" ->> 'temperature')::double precision IS DISTINCT FROM "temperature"
			OR ("original_exchange" ->> 'modelId') IS DISTINCT FROM "model_id"
			OR ("original_exchange" ->> 'modelName') IS DISTINCT FROM "model_name"
			OR ("original_exchange" -> 'reply') IS DISTINCT FROM "reply"
			OR ("original_exchange" ->> 'finishReason') IS DISTINCT FROM "finish_reason"
	) THEN
		RAISE EXCEPTION 'A test case differs from its original exchange';
	END IF;
	IF EXISTS (
		SELECT FROM "run_results" WHERE
			("original_exchange" ->> 'systemPrompt') IS DISTINCT FROM "original_system_prompt"
			OR ("original_exchange" -> 'plainText') IS DISTINCT FROM 'null'::jsonb
			OR ("original_exchange" ->> 'template') IS DISTINCT FROM "original_template"
			OR ("original_exchange" -> 'variableValues') IS DISTINCT FROM "variable_values"
			OR ("original_exchange" ->> 'temperature')::double precision IS DISTINCT FROM "original_temperature"
			OR ("original_exchange" ->> 'modelId') IS DISTINCT FROM "original_model_id"
			OR ("original_exchange" ->> 'modelName') IS DISTINCT FROM "original_model_name"
			OR ("original_exchange" -> 'reply') IS DISTINCT FROM "original_reply"
			OR ("original_exchange" ->> 'finishReason') IS DISTINCT FROM "original_finish_reason"
	) THEN
		RAISE EXCEPTION 'A run result differs from its original exchange';
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_system_prompt";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_template";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_temperature";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_reply";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_model_id";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_model_name";--> statement-breakpoint
ALTER TABLE "run_results" DROP COLUMN "original_finish_reason";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "system_prompt";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "temperature";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "model_id";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "model_name";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "reply";--> statement-breakpoint
ALTER TABLE "test_cases" DROP COLUMN "finish_reason";--> statement-breakpoint
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_one_message" CHECK ("test_cases"."plain_text" IS NULL OR "test_cases"."template" IS NULL);--> statement-breakpoint
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_message_not_blank" CHECK ("test_cases"."plain_text" ~ '\S' AND "test_cases"."template" ~ '\S');--> statement-breakpoint
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_has_input" CHECK (num_nonnulls("test_cases"."plain_text", "test_cases"."template") > 0 OR "test_cases"."variable_values" <> '{}'::jsonb);