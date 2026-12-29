CREATE TABLE "run_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"test_case_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"note" text NOT NULL,
	"template" text NOT NULL,
	"variable_values" jsonb NOT NULL,
	"system_prompt" text NOT NULL,
	"user_message" text NOT NULL,
	"original_system_prompt" text NOT NULL,
	"original_template" text NOT NULL,
	"original_temperature" double precision,
	"original_reply" jsonb NOT NULL,
	"original_model_id" text NOT NULL,
	"original_model_name" text NOT NULL,
	"original_finish_reason" text,
	"status" text NOT NULL,
	"error_cause" text,
	"error_message" text,
	"reply" text,
	"finish_reason" text,
	"reported_model_id" text,
	"is_temperature_ignored" boolean DEFAULT false NOT NULL,
	"started_at" timestamp,
	"ttft_ms" integer,
	"total_latency_ms" integer,
	"input_tokens" integer,
	"output_tokens" integer
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"prompt_id" uuid NOT NULL,
	"dataset_id" uuid NOT NULL,
	"prompt_name" text NOT NULL,
	"system_prompt" text NOT NULL,
	"user_message" text NOT NULL,
	"dataset_name" text NOT NULL,
	"provider" text NOT NULL,
	"model_id" text NOT NULL,
	"model_name" text NOT NULL,
	"temperature" double precision,
	"status" text NOT NULL,
	"error_cause" text,
	"error_message" text,
	"started_at" timestamp NOT NULL,
	"ended_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "run_results" ADD CONSTRAINT "run_results_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "run_results_run_id_position_unique" ON "run_results" USING btree ("run_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_one_active_per_user" ON "runs" USING btree ("user_id") WHERE "runs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "runs_project_id_started_at" ON "runs" USING btree ("project_id","started_at");