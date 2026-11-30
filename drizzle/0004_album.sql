CREATE TABLE "app"."album_entries" (
	"user_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	"card_code" text NOT NULL,
	"copies" integer NOT NULL,
	CONSTRAINT "album_entries_user_id_collection_id_card_code_pk" PRIMARY KEY("user_id","collection_id","card_code"),
	CONSTRAINT "album_entries_copies_check" CHECK ("app"."album_entries"."copies" between 1 and 99)
);
--> statement-breakpoint
ALTER TABLE "app"."album_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."album_entries" ADD CONSTRAINT "album_entries_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."album_entries" ADD CONSTRAINT "album_entries_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "app"."collections"("id") ON DELETE no action ON UPDATE no action;