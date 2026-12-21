-- Full schema for Cổng ứng dụng học sinh (Học Sinh Công)
-- 15 tables: accounts (users, profiles), Nhắn tin (conversations, conversation_members,
-- messages, contacts), Trình chiếu ảnh (slide_sessions, slide_images, slide_uploads,
-- slide_upload_chunks), Bảng tin (posts, post_reactions, post_comments, notifications),
-- plus files.
-- Generated from drizzle/migrations/0000..0003. Safe to run once on an empty database.

CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "email" text NOT NULL,
        "password_hash" text,
        "name" text,
        "role" text DEFAULT 'user' NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "users_email_unique" UNIQUE("email")
);

CREATE TABLE IF NOT EXISTS "profiles" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "user_id" uuid NOT NULL,
        "username" text NOT NULL,
        "display_name" text NOT NULL,
        "avatar_key" text,
        "public_id" text NOT NULL,
        "theme" text DEFAULT 'hong' NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "profiles_user_id_unique" UNIQUE("user_id"),
        CONSTRAINT "profiles_username_unique" UNIQUE("username"),
        CONSTRAINT "profiles_public_id_unique" UNIQUE("public_id")
);

CREATE TABLE IF NOT EXISTS "files" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "key" text NOT NULL,
        "owner_id" uuid,
        "name" text NOT NULL,
        "size" bigint NOT NULL,
        "content_type" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "files_key_unique" UNIQUE("key")
);

CREATE TABLE IF NOT EXISTS "contacts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "user_id" uuid NOT NULL,
        "contact_user_id" uuid NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "conversations" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "kind" text NOT NULL,
        "title" text,
        "theme" text DEFAULT 'hong' NOT NULL,
        "created_by" uuid NOT NULL,
        "dm_key" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "conversations_dm_key_unique" UNIQUE("dm_key")
);

CREATE TABLE IF NOT EXISTS "conversation_members" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "conversation_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
        "joined_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "messages" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "conversation_id" uuid NOT NULL,
        "sender_id" uuid NOT NULL,
        "body" text NOT NULL,
        "image_key" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "slide_sessions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "code" text NOT NULL,
        "host_token" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        "last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "slide_sessions_code_unique" UNIQUE("code")
);

CREATE TABLE IF NOT EXISTS "slide_images" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "session_id" uuid NOT NULL,
        "key" text NOT NULL,
        "name" text NOT NULL,
        "size" bigint NOT NULL,
        "content_type" text,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL,
        CONSTRAINT "slide_images_key_unique" UNIQUE("key")
);

CREATE TABLE IF NOT EXISTS "slide_uploads" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "session_id" uuid NOT NULL,
        "name" text NOT NULL,
        "content_type" text NOT NULL,
        "size" bigint NOT NULL,
        "part_count" integer NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "slide_upload_chunks" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "upload_id" uuid NOT NULL,
        "idx" integer NOT NULL,
        "data" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "posts" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "author_id" uuid NOT NULL,
        "body" text DEFAULT '' NOT NULL,
        "image_key" text,
        "shared_from_post_id" uuid,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "post_reactions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "post_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "kind" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "post_comments" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "post_id" uuid NOT NULL,
        "author_id" uuid NOT NULL,
        "body" text NOT NULL,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "notifications" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        "user_id" uuid NOT NULL,
        "actor_id" uuid NOT NULL,
        "kind" text NOT NULL,
        "post_id" uuid NOT NULL,
        "comment_id" uuid,
        "read_at" timestamp with time zone,
        "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Foreign keys
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_contact_user_id_users_id_fk" FOREIGN KEY ("contact_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "files" ADD CONSTRAINT "files_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "slide_images" ADD CONSTRAINT "slide_images_session_id_slide_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."slide_sessions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "slide_upload_chunks" ADD CONSTRAINT "slide_upload_chunks_upload_id_slide_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."slide_uploads"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "slide_uploads" ADD CONSTRAINT "slide_uploads_session_id_slide_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."slide_sessions"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "post_reactions" ADD CONSTRAINT "post_reactions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "post_reactions" ADD CONSTRAINT "post_reactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "contacts_unique" ON "contacts" USING btree ("user_id","contact_user_id");
CREATE INDEX IF NOT EXISTS "contacts_user_idx" ON "contacts" USING btree ("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "conversation_members_unique" ON "conversation_members" USING btree ("conversation_id","user_id");
CREATE INDEX IF NOT EXISTS "conversation_members_user_idx" ON "conversation_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "conversations_created_by_idx" ON "conversations" USING btree ("created_by");
CREATE INDEX IF NOT EXISTS "files_owner_idx" ON "files" USING btree ("owner_id");
CREATE INDEX IF NOT EXISTS "files_created_idx" ON "files" USING btree ("created_at");
CREATE INDEX IF NOT EXISTS "messages_conversation_idx" ON "messages" USING btree ("conversation_id","created_at");
CREATE INDEX IF NOT EXISTS "profiles_public_id_idx" ON "profiles" USING btree ("public_id");
CREATE INDEX IF NOT EXISTS "slide_images_session_idx" ON "slide_images" USING btree ("session_id","created_at");
CREATE INDEX IF NOT EXISTS "slide_sessions_activity_idx" ON "slide_sessions" USING btree ("last_activity_at");
CREATE UNIQUE INDEX IF NOT EXISTS "slide_upload_chunks_unique" ON "slide_upload_chunks" USING btree ("upload_id","idx");
CREATE INDEX IF NOT EXISTS "slide_uploads_session_idx" ON "slide_uploads" USING btree ("session_id");
CREATE INDEX IF NOT EXISTS "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");
CREATE INDEX IF NOT EXISTS "notifications_unread_idx" ON "notifications" USING btree ("user_id","read_at");
CREATE INDEX IF NOT EXISTS "post_comments_post_idx" ON "post_comments" USING btree ("post_id","created_at");
CREATE UNIQUE INDEX IF NOT EXISTS "post_reactions_unique" ON "post_reactions" USING btree ("post_id","user_id");
CREATE INDEX IF NOT EXISTS "post_reactions_post_idx" ON "post_reactions" USING btree ("post_id");
CREATE INDEX IF NOT EXISTS "posts_author_idx" ON "posts" USING btree ("author_id");
CREATE INDEX IF NOT EXISTS "posts_created_idx" ON "posts" USING btree ("created_at");
CREATE INDEX IF NOT EXISTS "posts_shared_from_idx" ON "posts" USING btree ("shared_from_post_id");
