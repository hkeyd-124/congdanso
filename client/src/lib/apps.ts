// The SINGLE place the home menu reads its entries. To add a new sub-app,
// add one object here — the menu, the card grid and the route all follow.

export type AppEntry = {
  /** Stable id, also used as the React key. */
  slug: string;
  /** Big friendly title on the card. */
  title: string;
  /** One line under the title. */
  subtitle: string;
  /** Where the card leads (a route registered in App.tsx). */
  route: string;
  /** A single emoji shown as the card's icon. */
  emoji: string;
  /** Card accent colour (background of the icon chip). */
  color: string;
  /** Whether this sub-app asks for a login before use. */
  needsAccount: boolean;
};

export const APPS: AppEntry[] = [
  {
    slug: "san-pham-so",
    title: "Sản phẩm số",
    subtitle: "Viết văn bản, chụp ảnh, vẽ tranh, làm nhạc",
    route: "/san-pham-so",
    emoji: "🎨",
    color: "#FF7A59",
    needsAccount: false,
  },
  {
    slug: "nhan-tin",
    title: "Nhắn tin",
    subtitle: "Trò chuyện với bạn bè trong lớp",
    route: "/nhan-tin",
    emoji: "💬",
    color: "#0E9C86",
    needsAccount: true,
  },
  {
    slug: "trinh-chieu-anh",
    title: "Trình chiếu ảnh",
    subtitle: "Chia sẻ hình ảnh với mọi người một cách đơn giản",
    route: "/trinh-chieu-anh",
    emoji: "📽️",
    color: "#3B6FE0",
    needsAccount: false,
  },
  {
    slug: "bang-tin",
    title: "Bảng tin",
    subtitle: "Đăng bài, chia sẻ, thả cảm xúc và bình luận với bạn bè",
    route: "/bang-tin",
    emoji: "📰",
    color: "#5B8DEF",
    needsAccount: true,
  },
  {
    slug: "phong-thi-nghiem-bao-mat",
    title: "Phòng thí nghiệm bảo mật",
    subtitle: "Giải mã mật khẩu, tự tạo mật khẩu và thử thách bảo mật",
    route: "/phong-thi-nghiem-bao-mat",
    emoji: "🔐",
    color: "#9378D6",
    needsAccount: false,
  },
  {
    slug: "ton-trong-ban-quyen",
    title: "Tôn trọng bản quyền",
    subtitle: "Hiểu bản quyền tác giả, xử lý tình huống và tập trích dẫn đúng cách",
    route: "/ton-trong-ban-quyen",
    emoji: "©️",
    color: "#E4572E",
    needsAccount: false,
  },
];
