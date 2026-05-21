type Props = {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  className?: string;
};

const sizes = {
  sm: { img: "h-7 w-7", text: "text-sm", sub: "text-[0.65rem]" },
  md: { img: "h-9 w-9", text: "text-base", sub: "text-xs" },
  lg: { img: "h-11 w-11", text: "text-lg", sub: "text-xs" },
};

export function Logo({
  size = "md",
  showWordmark = true,
  className = "",
}: Props) {
  const s = sizes[size];

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <img
        src="/logo.svg"
        alt=""
        width={40}
        height={40}
        className={`${s.img} shrink-0 rounded-lg shadow-lg shadow-brand-600/25`}
        aria-hidden
      />
      {showWordmark && (
        <div className="flex flex-col leading-tight">
          <span className={`font-semibold tracking-tight text-slate-50 ${s.text}`}>
            ClipSync
          </span>
          <span className={`text-slate-400 ${s.sub}`}>
            Secure realtime team clipboard
          </span>
        </div>
      )}
    </div>
  );
}
