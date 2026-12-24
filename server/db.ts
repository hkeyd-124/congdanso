// ── AGENT-OWNED: business data-access ─────────────────────────────────────────
// Supabase PostgREST is the sole persistence path for this module.
import { countRows, deleteRows, insertRows, selectRows, SupabaseRequestError, updateRows, upsertRows } from "./services/supabase";

/** A student's public card — never carries an email or a password hash. */
export type PublicProfile = {
  userId: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  publicId: string;
  theme: string;
};

type ProfileDbRow = {
  user_id: string; username: string; display_name: string;
  avatar_key: string | null; public_id: string; theme: string;
};
function mapProfile(row: ProfileDbRow): PublicProfile {
  return { userId: row.user_id, username: row.username, displayName: row.display_name,
    avatarKey: row.avatar_key, publicId: row.public_id, theme: row.theme };
}
const PROFILE_FIELDS = "user_id,username,display_name,avatar_key,public_id,theme";

/** Raised when a login name is already taken. A typed error, not a string match. */
export class UsernameTakenError extends Error {}
/** Raised when the 5-digit code space is exhausted (practically unreachable). */
export class PublicIdExhaustedError extends Error {}

// ── Profiles ─────────────────────────────────────────────────────────────────

export async function getProfile(userId: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function createProfile(input: {
  userId: string; username: string; displayName: string;
}): Promise<PublicProfile> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const publicId = String(Math.floor(Math.random() * 100000)).padStart(5, "0");
    try {
      const [row] = await insertRows<ProfileDbRow>("profiles", {
        user_id: input.userId, username: input.username.toLowerCase(),
        display_name: input.displayName, public_id: publicId,
      });
      if (row) return mapProfile(row);
    } catch (error) {
      if (!(error instanceof SupabaseRequestError) || error.status !== 409) throw error;
      if (await getProfileByUsername(input.username)) {
        throw new UsernameTakenError("Tên đăng nhập này đã có bạn dùng rồi.");
      }
    }
  }
  throw new PublicIdExhaustedError("Không tạo được mã số, em thử lại giúp nhé.");
}
export async function getProfileByUsername(username: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    username: `eq.${username.toLowerCase()}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function getProfileByPublicId(publicId: string): Promise<PublicProfile | null> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    public_id: `eq.${publicId}`, select: PROFILE_FIELDS, limit: 1,
  });
  return row ? mapProfile(row) : null;
}
export async function updateProfile(
  userId: string,
  patch: { displayName?: string; avatarKey?: string | null; theme?: string },
): Promise<PublicProfile> {
  const body: Record<string, unknown> = {};
  if (patch.displayName !== undefined) body.display_name = patch.displayName;
  if (patch.avatarKey !== undefined) body.avatar_key = patch.avatarKey;
  if (patch.theme !== undefined) body.theme = patch.theme;
  const [row] = await updateRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`,
  }, body);
  if (!row) throw new Error("Không tìm thấy hồ sơ người dùng.");
  return mapProfile(row);
}

// ── Contacts ─────────────────────────────────────────────────────────────────

export async function listContacts(userId: string): Promise<PublicProfile[]> {
  const [outgoing, incoming] = await Promise.all([
    selectRows<{contact_user_id:string}>("contacts", {
      user_id: `eq.${userId}`, select: "contact_user_id",
    }),
    selectRows<{user_id:string}>("contacts", {
      contact_user_id: `eq.${userId}`, select: "user_id",
    }),
  ]);
  const ids = [...new Set([
    ...outgoing.map((row) => row.contact_user_id),
    ...incoming.map((row) => row.user_id),
  ])].filter((id) => id !== userId);
  if (!ids.length) return [];
  const profilesForContacts = await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${ids.join(",")})`, select: PROFILE_FIELDS, order: "display_name.asc",
  });
  return profilesForContacts.map(mapProfile);
}
export async function addContact(userId: string, contactUserId: string): Promise<void> {
  if (userId === contactUserId) return;
  await upsertRows("contacts", [
    { user_id: userId, contact_user_id: contactUserId },
    { user_id: contactUserId, contact_user_id: userId },
  ], "user_id,contact_user_id");
}
export async function removeContact(userId: string, contactUserId: string): Promise<void> {
  await deleteRows("contacts", { user_id: `eq.${userId}`, contact_user_id: `eq.${contactUserId}` });
  await deleteRows("contacts", { user_id: `eq.${contactUserId}`, contact_user_id: `eq.${userId}` });
}

// ── Conversations ────────────────────────────────────────────────────────────

type ConversationDbRow = {
  id: string; kind: string; title: string | null; theme: string;
  created_by: string; dm_key: string | null; created_at: string;
};
type MemberDbRow = {
  id: string; conversation_id: string; user_id: string;
  last_read_at: string; joined_at: string;
};
type MessageDbRow = {
  id: string; conversation_id: string; sender_id: string; body: string;
  image_key: string | null; created_at: string;
};
const CONVERSATION_FIELDS = "id,kind,title,theme,created_by,dm_key,created_at";
const MEMBER_FIELDS = "id,conversation_id,user_id,last_read_at,joined_at";
const MESSAGE_FIELDS = "id,conversation_id,sender_id,body,image_key,created_at";

function dmKeyFor(a: string, b: string): string {
  return [a, b].sort().join(":");
}

export async function openDirectConversation(userId: string, otherUserId: string): Promise<string> {
  if (userId === otherUserId) throw new Error("Không thể tự tạo cuộc trò chuyện với chính mình.");
  const dmKey = dmKeyFor(userId, otherUserId);
  let [row] = await selectRows<ConversationDbRow>("conversations", {
    dm_key: `eq.${dmKey}`, select: CONVERSATION_FIELDS, limit: 1,
  });
  if (!row) {
    try {
      [row] = await insertRows<ConversationDbRow>("conversations", {
        kind: "dm", created_by: userId, dm_key: dmKey,
      });
    } catch (error) {
      if (!(error instanceof SupabaseRequestError) || error.status !== 409) throw error;
      [row] = await selectRows<ConversationDbRow>("conversations", {
        dm_key: `eq.${dmKey}`, select: CONVERSATION_FIELDS, limit: 1,
      });
    }
  }
  if (!row) throw new Error("Không mở được cuộc trò chuyện.");
  await upsertRows("conversation_members", [
    { conversation_id: row.id, user_id: userId },
    { conversation_id: row.id, user_id: otherUserId },
  ], "conversation_id,user_id");
  return row.id;
}

export async function createGroupConversation(
  creatorId: string, title: string, memberIds: string[],
): Promise<string> {
  const [row] = await insertRows<ConversationDbRow>("conversations", {
    kind: "group", title, created_by: creatorId,
  });
  if (!row) throw new Error("Không tạo được nhóm trò chuyện.");
  const unique = [...new Set([creatorId, ...memberIds])];
  await upsertRows("conversation_members",
    unique.map((userId) => ({ conversation_id: row.id, user_id: userId })),
    "conversation_id,user_id");
  return row.id;
}

export async function isMember(conversationId: string, userId: string): Promise<boolean> {
  const [row] = await selectRows<MemberDbRow>("conversation_members", {
    conversation_id: `eq.${conversationId}`, user_id: `eq.${userId}`,
    select: "id", limit: 1,
  });
  return Boolean(row);
}

export async function addMembers(conversationId: string, userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  await upsertRows("conversation_members",
    [...new Set(userIds)].map((userId) => ({ conversation_id: conversationId, user_id: userId })),
    "conversation_id,user_id");
}

export async function setConversationTheme(conversationId: string, theme: string): Promise<void> {
  await updateRows("conversations", { id: `eq.${conversationId}` }, { theme });
}
export async function renameGroup(conversationId: string, title: string): Promise<void> {
  await updateRows("conversations", { id: `eq.${conversationId}`, kind: "eq.group" }, { title });
}

export type ConversationSummary = {
  id: string; kind: string; title: string | null; theme: string;
  peer: PublicProfile | null; memberCount: number;
  lastMessage: { body: string; createdAt: Date; senderName: string } | null;
  unreadCount: number; lastActivityAt: Date;
};

export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  const memberships = await selectRows<MemberDbRow>("conversation_members", {
    user_id: `eq.${userId}`, select: MEMBER_FIELDS, order: "joined_at.desc",
  });
  if (!memberships.length) return [];
  const ids = memberships.map((m) => m.conversation_id);
  const [convs, members] = await Promise.all([
    selectRows<ConversationDbRow>("conversations", {
      id: `in.(${ids.join(",")})`, select: CONVERSATION_FIELDS,
    }),
    selectRows<MemberDbRow>("conversation_members", {
      conversation_id: `in.(${ids.join(",")})`, select: MEMBER_FIELDS,
    }),
  ]);
  const userIds = [...new Set(members.map((m) => m.user_id))];
  const profileRows = userIds.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${userIds.join(",")})`, select: PROFILE_FIELDS,
  }) : [];
  const profileById = new Map(profileRows.map((p) => [p.user_id, mapProfile(p)]));
  const membersByConversation = new Map<string, PublicProfile[]>();
  for (const member of members) {
    const profile = profileById.get(member.user_id);
    if (!profile) continue;
    const list = membersByConversation.get(member.conversation_id) ?? [];
    list.push(profile);
    membersByConversation.set(member.conversation_id, list);
  }

  const membershipByConversation = new Map(memberships.map((m) => [m.conversation_id, m]));
  const summaries = await Promise.all(convs.map(async (conv): Promise<ConversationSummary> => {
    const mine = membershipByConversation.get(conv.id)!;
    const [last] = await selectRows<MessageDbRow>("messages", {
      conversation_id: `eq.${conv.id}`, select: MESSAGE_FIELDS,
      order: "created_at.desc", limit: 1,
    });
    const unreadCount = await countRows("messages", {
      conversation_id: `eq.${conv.id}`, sender_id: `neq.${userId}`,
      created_at: `gt.${mine.last_read_at}`,
    });
    const sender = last ? profileById.get(last.sender_id) : undefined;
    const lastMessage = last ? {
      body: last.body, createdAt: new Date(last.created_at),
      senderName: sender?.displayName ?? "?",
    } : null;
    const conversationMembersList = membersByConversation.get(conv.id) ?? [];
    return {
      id: conv.id, kind: conv.kind, title: conv.title, theme: conv.theme,
      peer: conv.kind === "dm" ? conversationMembersList.find((p) => p.userId !== userId) ?? null : null,
      memberCount: conversationMembersList.length,
      lastMessage, unreadCount,
      lastActivityAt: lastMessage?.createdAt ?? new Date(conv.created_at),
    };
  }));
  return summaries.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
}

export async function getConversation(
  conversationId: string, userId: string,
): Promise<{ id: string; kind: string; title: string | null; theme: string; members: PublicProfile[] } | null> {
  if (!(await isMember(conversationId, userId))) return null;
  const [row] = await selectRows<ConversationDbRow>("conversations", {
    id: `eq.${conversationId}`, select: CONVERSATION_FIELDS, limit: 1,
  });
  if (!row) return null;
  const memberRows = await selectRows<MemberDbRow>("conversation_members", {
    conversation_id: `eq.${conversationId}`, select: MEMBER_FIELDS,
  });
  const ids = memberRows.map((m) => m.user_id);
  const profilesForMembers = ids.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${ids.join(",")})`, select: PROFILE_FIELDS, order: "display_name.asc",
  }) : [];
  return { id: row.id, kind: row.kind, title: row.title, theme: row.theme,
    members: profilesForMembers.map(mapProfile) };
}

// ── Messages ─────────────────────────────────────────────────────────────────

export type MessageRow = {
  id: string; senderId: string; senderName: string; senderAvatarKey: string | null;
  body: string; imageKey: string | null; createdAt: Date;
};

export async function listMessages(
  conversationId: string, opts: { limit: number; before?: Date },
): Promise<MessageRow[]> {
  const query: Record<string, string | number | boolean> = {
    conversation_id: `eq.${conversationId}`, select: MESSAGE_FIELDS,
    order: "created_at.desc", limit: Math.max(1, Math.min(opts.limit, 100)),
  };
  if (opts.before) query.created_at = `lt.${opts.before.toISOString()}`;
  const rows = await selectRows<MessageDbRow>("messages", query);
  const senderIds = [...new Set(rows.map((r) => r.sender_id))];
  const senderProfiles = senderIds.length ? await selectRows<ProfileDbRow>("profiles", {
    user_id: `in.(${senderIds.join(",")})`, select: PROFILE_FIELDS,
  }) : [];
  const bySender = new Map(senderProfiles.map((p) => [p.user_id, mapProfile(p)]));
  return rows.reverse().map((row) => {
    const profile = bySender.get(row.sender_id);
    return { id: row.id, senderId: row.sender_id, senderName: profile?.displayName ?? "?",
      senderAvatarKey: profile?.avatarKey ?? null, body: row.body, imageKey: row.image_key,
      createdAt: new Date(row.created_at) };
  });
}

export async function sendMessage(input: {
  conversationId: string; senderId: string; body: string; imageKey?: string | null;
}): Promise<MessageRow> {
  if (!(await isMember(input.conversationId, input.senderId))) {
    throw new Error("Bạn không thuộc cuộc trò chuyện này.");
  }
  const [row] = await insertRows<MessageDbRow>("messages", {
    conversation_id: input.conversationId, sender_id: input.senderId,
    body: input.body, image_key: input.imageKey ?? null,
  });
  if (!row) throw new Error("Không gửi được tin nhắn.");
  const profile = await getProfile(input.senderId);
  return { id: row.id, senderId: input.senderId, senderName: profile?.displayName ?? "?",
    senderAvatarKey: profile?.avatarKey ?? null, body: row.body, imageKey: row.image_key,
    createdAt: new Date(row.created_at) };
}

export async function deleteMessage(messageId: string, userId: string): Promise<boolean> {
  const removed = await deleteRows<MessageDbRow>("messages", {
    id: `eq.${messageId}`, sender_id: `eq.${userId}`,
  });
  return removed.length > 0;
}

export async function markRead(conversationId: string, userId: string): Promise<void> {
  await updateRows("conversation_members", {
    conversation_id: `eq.${conversationId}`, user_id: `eq.${userId}`,
  }, { last_read_at: new Date().toISOString() });
}

export async function countUnread(userId: string): Promise<number> {
  const memberships = await selectRows<MemberDbRow>("conversation_members", {
    user_id: `eq.${userId}`, select: MEMBER_FIELDS,
  });
  const counts = await Promise.all(memberships.map((membership) => countRows("messages", {
    conversation_id: `eq.${membership.conversation_id}`,
    sender_id: `neq.${userId}`,
    created_at: `gt.${membership.last_read_at}`,
  })));
  return counts.reduce((sum, count) => sum + count, 0);
}

export async function searchProfiles(userId: string, query: string, limit: number): Promise<PublicProfile[]> {
  const escaped = query.replace(/[%,()*"\\\\]/g, "");
  if (!escaped.trim()) return [];
  const pattern = `* ${escaped} *`.replace(/\s+/g, "*");
  const rows = await selectRows<ProfileDbRow>("profiles", {
    or: `(display_name.ilike.${pattern},username.ilike.${pattern},public_id.ilike.${pattern})`,
    user_id: `neq.${userId}`, select: PROFILE_FIELDS,
    order: "display_name.asc", limit: Math.max(1, Math.min(limit, 100)),
  });
  return rows.map(mapProfile);
}

export async function listAllProfiles(userId: string, limit: number): Promise<PublicProfile[]> {
  const rows = await selectRows<ProfileDbRow>("profiles", {
    user_id: `neq.${userId}`, select: PROFILE_FIELDS,
    order: "created_at.desc", limit: Math.max(1, Math.min(limit, 100)),
  });
  return rows.map(mapProfile);
}

export async function needsOnboarding(userId: string): Promise<boolean> {
  const [row] = await selectRows<ProfileDbRow>("profiles", {
    user_id: `eq.${userId}`, select: "user_id,avatar_key", limit: 1,
  });
  return !row || !row.avatar_key;
}

// ── Slideshow (Trình chiếu ảnh) ──────────────────────────────────────────────
// Guest capability model is preserved: 4-digit session code for joining and
// hostToken for host-only actions. No account is required for guests.

export type SlideImage = {
  id: string; key: string; name: string; size: number; createdAt: Date;
};
export type SlideSession = {
  id: string; code: string; hostToken: string; createdAt: Date; lastActivityAt: Date;
};
export class SessionCodeExhaustedError extends Error {}

type SlideSessionDbRow = {
  id: string; code: string; host_token: string; created_at: string; last_activity_at: string;
};
type SlideImageDbRow = {
  id: string; session_id: string; key: string; name: string; size: number | string;
  content_type: string | null; created_at: string;
};
type SlideUploadDbRow = {
  id: string; session_id: string; name: string; content_type: string;
  size: number | string; part_count: number; created_at: string;
};
type SlideChunkDbRow = {
  id: string; upload_id: string; idx: number; data: string; created_at: string;
};
function mapSlideSession(row: SlideSessionDbRow): SlideSession {
  return { id: row.id, code: row.code, hostToken: row.host_token,
    createdAt: new Date(row.created_at), lastActivityAt: new Date(row.last_activity_at) };
}
function mapSlideImage(row: SlideImageDbRow): SlideImage {
  return { id: row.id, key: row.key, name: row.name, size: Number(row.size),
    createdAt: new Date(row.created_at) };
}
const SLIDE_SESSION_FIELDS = "id,code,host_token,created_at,last_activity_at";
const SLIDE_IMAGE_FIELDS = "id,session_id,key,name,size,content_type,created_at";
const SLIDE_UPLOAD_FIELDS = "id,session_id,name,content_type,size,part_count,created_at";

export async function createSlideSession(): Promise<SlideSession> {
  const hostToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    try {
      const [row] = await insertRows<SlideSessionDbRow>("slide_sessions", {
        code, host_token: hostToken,
      });
      if (row) return mapSlideSession(row);
    } catch (error) {
      if (!(error instanceof SupabaseRequestError) || error.status !== 409) throw error;
    }
  }
  throw new SessionCodeExhaustedError("Hết mã trống, thầy/cô thử lại giúp em nhé.");
}
export async function getSlideSessionByCode(code: string): Promise<SlideSession | null> {
  const [row] = await selectRows<SlideSessionDbRow>("slide_sessions", {
    code: `eq.${code}`, select: SLIDE_SESSION_FIELDS, limit: 1,
  });
  return row ? mapSlideSession(row) : null;
}
export async function getSlideSession(id: string): Promise<SlideSession | null> {
  const [row] = await selectRows<SlideSessionDbRow>("slide_sessions", {
    id: `eq.${id}`, select: SLIDE_SESSION_FIELDS, limit: 1,
  });
  return row ? mapSlideSession(row) : null;
}
export async function listSlideImages(sessionId: string, limit = 200): Promise<SlideImage[]> {
  const rows = await selectRows<SlideImageDbRow>("slide_images", {
    session_id: `eq.${sessionId}`, select: SLIDE_IMAGE_FIELDS,
    order: "created_at.asc", limit: Math.max(1, Math.min(limit, 200)),
  });
  return rows.map(mapSlideImage);
}
export async function addSlideImage(input: {
  sessionId: string; key: string; name: string; size: number; contentType: string | null;
}): Promise<SlideImage> {
  const [row] = await insertRows<SlideImageDbRow>("slide_images", {
    session_id: input.sessionId, key: input.key, name: input.name,
    size: input.size, content_type: input.contentType,
  });
  if (!row) throw new Error("Không lưu được ảnh vào phiên trình chiếu.");
  return mapSlideImage(row);
}
export async function getSlideImage(sessionId: string, imageId: string): Promise<SlideImage | null> {
  const [row] = await selectRows<SlideImageDbRow>("slide_images", {
    id: `eq.${imageId}`, session_id: `eq.${sessionId}`,
    select: SLIDE_IMAGE_FIELDS, limit: 1,
  });
  return row ? mapSlideImage(row) : null;
}
export async function deleteSlideImage(sessionId: string, imageId: string): Promise<boolean> {
  const rows = await deleteRows<SlideImageDbRow>("slide_images", {
    id: `eq.${imageId}`, session_id: `eq.${sessionId}`,
  });
  return rows.length > 0;
}
export async function touchSlideSession(sessionId: string): Promise<void> {
  await updateRows("slide_sessions", { id: `eq.${sessionId}` }, {
    last_activity_at: new Date().toISOString(),
  });
}
export async function deleteSlideSession(sessionId: string): Promise<boolean> {
  const rows = await deleteRows<SlideSessionDbRow>("slide_sessions", { id: `eq.${sessionId}` });
  return rows.length > 0;
}
export async function listStaleSlideSessions(olderThanHours = 12): Promise<{id:string;keys:string[]}[]> {
  const cutoff = new Date(Date.now() - olderThanHours * 60 * 60 * 1000).toISOString();
  const stale = await selectRows<SlideSessionDbRow>("slide_sessions", {
    last_activity_at: `lt.${cutoff}`, select: SLIDE_SESSION_FIELDS,
    order: "last_activity_at.asc", limit: 50,
  });
  if (!stale.length) return [];
  const ids = stale.map((s) => s.id);
  const images = await selectRows<SlideImageDbRow>("slide_images", {
    session_id: `in.(${ids.join(",")})`, select: "session_id,key",
  });
  return stale.map((session) => ({
    id: session.id, keys: images.filter((image) => image.session_id === session.id).map((image) => image.key),
  }));
}

// ── In-flight uploads (guest images are sent in bounded base64 chunks) ────────
export type SlideUpload = {
  id: string; sessionId: string; name: string; contentType: string; size: number; partCount: number;
};
function mapSlideUpload(row: SlideUploadDbRow): SlideUpload {
  return { id: row.id, sessionId: row.session_id, name: row.name,
    contentType: row.content_type, size: Number(row.size), partCount: row.part_count };
}
export async function createSlideUpload(input: {
  sessionId: string; name: string; contentType: string; size: number; partCount: number;
}): Promise<SlideUpload> {
  const [row] = await insertRows<SlideUploadDbRow>("slide_uploads", {
    session_id: input.sessionId, name: input.name, content_type: input.contentType,
    size: input.size, part_count: input.partCount,
  });
  if (!row) throw new Error("Không khởi tạo được lượt tải ảnh.");
  return mapSlideUpload(row);
}
export async function getSlideUpload(sessionId: string, uploadId: string): Promise<SlideUpload | null> {
  const [row] = await selectRows<SlideUploadDbRow>("slide_uploads", {
    id: `eq.${uploadId}`, session_id: `eq.${sessionId}`,
    select: SLIDE_UPLOAD_FIELDS, limit: 1,
  });
  return row ? mapSlideUpload(row) : null;
}
export async function putSlideUploadChunk(uploadId: string, idx: number, data: string): Promise<void> {
  await upsertRows("slide_upload_chunks", [{ upload_id: uploadId, idx, data }], "upload_id,idx");
}
export async function takeSlideUploadChunks(uploadId: string): Promise<string[] | null> {
  const rows = await selectRows<SlideChunkDbRow>("slide_upload_chunks", {
    upload_id: `eq.${uploadId}`, select: "id,upload_id,idx,data,created_at", order: "idx.asc",
  });
  if (!rows.length || rows.some((row, index) => row.idx !== index || !row.data)) return null;
  await deleteRows<SlideChunkDbRow>("slide_upload_chunks", { upload_id: `eq.${uploadId}` });
  return rows.map((row) => row.data);
}
export async function deleteSlideUpload(uploadId: string): Promise<void> {
  await deleteRows<SlideUploadDbRow>("slide_uploads", { id: `eq.${uploadId}` });
}
