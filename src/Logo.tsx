/** Marca provisional de OrFlow; se cambia por el logo oficial cuando lo tengamos. */
export function Logo({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="OrFlow" role="img">
      <rect width="64" height="64" rx="16" fill="#0f7b6c" />
      <circle cx="26" cy="32" r="12" fill="none" stroke="#fff" strokeWidth="5" />
      <path d="M36 22h14M36 32h10M36 42h14" stroke="#bfe8e0" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}
