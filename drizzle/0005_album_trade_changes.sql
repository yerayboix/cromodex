CREATE TABLE "app"."album_trade_changes" (
	"trade_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"changes" jsonb NOT NULL,
	CONSTRAINT "album_trade_changes_trade_id_user_id_pk" PRIMARY KEY("trade_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "app"."album_trade_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."album_trade_changes" ADD CONSTRAINT "album_trade_changes_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "app"."trades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."album_trade_changes" ADD CONSTRAINT "album_trade_changes_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;