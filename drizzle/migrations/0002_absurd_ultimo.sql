CREATE TABLE "slide_upload_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"upload_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slide_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" bigint NOT NULL,
	"part_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "slide_upload_chunks" ADD CONSTRAINT "slide_upload_chunks_upload_id_slide_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."slide_uploads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slide_uploads" ADD CONSTRAINT "slide_uploads_session_id_slide_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."slide_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "slide_upload_chunks_unique" ON "slide_upload_chunks" USING btree ("upload_id","idx");--> statement-breakpoint
CREATE INDEX "slide_uploads_session_idx" ON "slide_uploads" USING btree ("session_id");