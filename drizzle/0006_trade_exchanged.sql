ALTER TABLE "app"."trades" ADD COLUMN "exchanged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD COLUMN "exchanged_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD CONSTRAINT "trades_exchanged_by_profiles_id_fk" FOREIGN KEY ("exchanged_by") REFERENCES "app"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."trades" ADD CONSTRAINT "trades_exchanged_check" CHECK (("app"."trades"."exchanged_at" is null) = ("app"."trades"."exchanged_by" is null));