CREATE TABLE "print_batch_orders" (
	"batch_id" uuid NOT NULL,
	"order_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "print_batch_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "print_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" text NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"recipient_email" text,
	"emailed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"download_count" integer DEFAULT 0 NOT NULL,
	"last_accessed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "print_batches_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "print_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "print_shop_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text,
	"email" text,
	"whatsapp" text,
	"default_note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "print_shop_settings_single_row" CHECK ("print_shop_settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "print_shop_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "print_window_days" integer;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "print_available_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "print_batch_orders" ADD CONSTRAINT "print_batch_orders_batch_id_print_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."print_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "print_batch_orders" ADD CONSTRAINT "print_batch_orders_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "print_batches" ADD CONSTRAINT "print_batches_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "print_shop_settings" ADD CONSTRAINT "print_shop_settings_updated_by_profiles_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "print_batch_orders_batch_id_order_id_uq" ON "print_batch_orders" USING btree ("batch_id","order_id");--> statement-breakpoint
CREATE INDEX "print_batch_orders_order_id_idx" ON "print_batch_orders" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "print_batches_created_at_idx" ON "print_batches" USING btree ("created_at");