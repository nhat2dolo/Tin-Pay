CREATE TYPE "public"."ops_audit_event_type" AS ENUM('login_success', 'login_failed', 'logout');--> statement-breakpoint
CREATE TABLE "ops_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" "ops_audit_event_type" NOT NULL,
	"actor_label" text NOT NULL,
	"ip_hash" text NOT NULL,
	"user_agent" text,
	"success" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ops_audit_logs_created_idx" ON "ops_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ops_audit_logs_actor_idx" ON "ops_audit_logs" USING btree ("actor_label");