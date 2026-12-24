import { initialsOf } from "@shared/chat";

// A student's avatar: their uploaded image when they have one, otherwise their
// initials on a soft colour derived from their name. Never a broken image —
// an <img> that fails to load falls back to the initials.
export function Avatar({
  name,
  avatarKey,
  size = 40,
  className = "",
}: {
  name: string;
  avatarKey?: string | null;
  size?: number;
  className?: string;
}) {
  const initials = initialsOf(name);
  const hue = Array.from(name).reduce((acc, ch) => acc + ch.codePointAt(0)!, 0) % 360;

  if (avatarKey) {
    return (
      <img
        src={`/app-storage/${avatarKey}`}
        alt=""
        width={size}
        height={size}
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={{ width: size, height: size }}
        onError={(e) => {
          // A deleted object 404s — swap to the initials chip rather than a
          // broken-image icon.
          const el = e.currentTarget;
          el.style.display = "none";
          el.nextElementSibling?.classList.remove("hidden");
        }}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, size * 0.38),
        backgroundColor: `hsl(${hue} 55% 58%)`,
      }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
