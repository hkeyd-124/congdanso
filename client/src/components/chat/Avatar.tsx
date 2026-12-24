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
      <span className={`relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }}>
        <img
          src={`/app-storage/${avatarKey}`}
          alt=""
          width={size}
          height={size}
          className="absolute inset-0 h-full w-full rounded-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
            e.currentTarget.nextElementSibling?.classList.remove("hidden");
          }}
        />
        <span
          className="hidden h-full w-full items-center justify-center rounded-full font-semibold text-white"
          style={{ fontSize: Math.max(11, size * 0.38), backgroundColor: `hsl(${hue} 55% 58%)` }}
          aria-hidden="true"
        >
          {initials}
        </span>
      </span>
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
