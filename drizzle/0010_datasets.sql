CREATE TABLE "datasets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dataset_id" uuid NOT NULL,
	"name" text NOT NULL,
	"note" text NOT NULL,
	"variable_values" jsonb NOT NULL,
	"system_prompt" text NOT NULL,
	"template" text NOT NULL,
	"temperature" double precision,
	"model_id" text NOT NULL,
	"model_name" text NOT NULL,
	"reply" jsonb NOT NULL,
	"finish_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "test_cases_has_values" CHECK ("test_cases"."variable_values" <> '{}'::jsonb)
);
--> statement-breakpoint
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "datasets_project_id_lower_name_unique" ON "datasets" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "test_cases_dataset_id_lower_name_unique" ON "test_cases" USING btree ("dataset_id",lower("name"));