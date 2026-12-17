CREATE TABLE "slide_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"content_type" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slide_images_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "slide_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"host_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slide_sessions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "slide_images" ADD CONSTRAINT "slide_images_session_id_slide_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."slide_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slide_images_session_idx" ON "slide_images" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "slide_sessions_activity_idx" ON "slide_sessions" USING btree ("last_activity_at");