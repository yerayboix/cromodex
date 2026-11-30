ALTER TABLE "app"."trades" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD CONSTRAINT "trades_cancelled_by_profiles_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "app"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD CONSTRAINT "trades_cancelled_check" CHECK (("app"."trades"."cancelled_at" is null) = ("app"."trades"."cancelled_by" is null));--> statement-breakpoint
ALTER TABLE "app"."trades" ADD CONSTRAINT "trades_exchanged_or_cancelled_check" CHECK ("app"."trades"."exchanged_at" is null or "app"."trades"."cancelled_at" is null);