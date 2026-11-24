CREATE TYPE "public"."case_status" AS ENUM('open', 'escalated', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."fallback_mode" AS ENUM('none', 'flash_lite', 'deterministic_tier1');--> statement-breakpoint
CREATE TYPE "public"."ioc_entity_type" AS ENUM('bank_account', 'bank_bin', 'domain', 'phone', 'scam_pattern');--> statement-breakpoint
CREATE TYPE "public"."rule_action" AS ENUM('WARN', 'COOLING_OFF', 'BLOCK');--> statement-breakpoint
CREATE TYPE "public"."rule_pattern_type" AS ENUM('bank_account_hmac', 'bank_bin', 'domain', 'domain_keyword', 'phone_hmac', 'scam_pattern', 'qr_purpose_keyword');--> statement-breakpoint
CREATE TYPE "public"."rule_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TYPE "public"."verdict_level" AS ENUM('ALLOW', 'WARN', 'COOLING_OFF', 'BLOCK');--> statement-breakpoint
CREATE TABLE "case_iocs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"entity_type" "ioc_entity_type" NOT NULL,
	"entity_key" text NOT NULL,
	"entity_display" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"status" "rule_status" DEFAULT 'draft' NOT NULL,
	"pattern_type" "rule_pattern_type" NOT NULL,
	"pattern_value" text NOT NULL,
	"action" "rule_action" NOT NULL,
	"source_case_id" uuid,
	"backtest_summary" jsonb,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "historical_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tx_ref" text NOT NULL,
	"is_scam" boolean NOT NULL,
	"category" text NOT NULL,
	"amount_vnd" bigint NOT NULL,
	"bank_bin" text,
	"account_key_hmac" text,
	"account_display_masked" text,
	"domain" text,
	"raw_signals" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "historical_transactions_tx_ref_unique" UNIQUE("tx_ref")
);
--> statement-breakpoint
CREATE TABLE "scan_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"masked_input_summary" text NOT NULL,
	"risk_score" integer NOT NULL,
	"verdict" "verdict_level" NOT NULL,
	"fallback_mode" "fallback_mode" DEFAULT 'deterministic_tier1' NOT NULL,
	"evidence_bundle" jsonb NOT NULL,
	"status" "case_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "case_iocs" ADD CONSTRAINT "case_iocs_case_id_scan_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."scan_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_rules" ADD CONSTRAINT "fraud_rules_source_case_id_scan_cases_id_fk" FOREIGN KEY ("source_case_id") REFERENCES "public"."scan_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "case_iocs_case_entity_uniq" ON "case_iocs" USING btree ("case_id","entity_type","entity_key");--> statement-breakpoint
CREATE INDEX "case_iocs_entity_lookup_idx" ON "case_iocs" USING btree ("entity_type","entity_key");--> statement-breakpoint
CREATE INDEX "fraud_rules_status_idx" ON "fraud_rules" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fraud_rules_source_case_idx" ON "fraud_rules" USING btree ("source_case_id");--> statement-breakpoint
CREATE INDEX "historical_tx_is_scam_idx" ON "historical_transactions" USING btree ("is_scam");--> statement-breakpoint
CREATE INDEX "scan_cases_status_created_idx" ON "scan_cases" USING btree ("status","created_at");