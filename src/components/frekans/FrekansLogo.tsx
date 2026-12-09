export function FrekansLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none shrink-0">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#111827] via-[#115E59] to-[#0F766E] flex items-center justify-center shadow-sm shrink-0">
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 12h2.5l2-5.5 3.5 11 3-8.5 2 3H21"
            stroke="#99F6E4"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="18.5" cy="6.5" r="1.75" fill="#FFFFFF" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <span className="font-extrabold text-lg tracking-tight text-[#111827]">
            frekans
          </span>
          <span className="font-bold text-lg text-[#0F766E]">.co</span>
        </div>
      )}
    </div>
  );
}
