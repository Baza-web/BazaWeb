/** The marketplace's sign: a stone paper, unfolded. A drawing, not a stone for sale. */
export function OpenPaper({ className = "" }: { className?: string }) {
  return (
    <div className={`relative aspect-[600/552] ${className}`} aria-hidden="true">
      <svg viewBox="0 0 600 552" className="absolute inset-0 h-full w-full">
        <path d="M70 96 L560 40 L590 470 L108 528 Z" fill="#0e2c63" opacity=".35" />
        <path d="M44 66 L536 20 L566 446 L82 500 Z" fill="#fff" />
        <path d="M66 84 L520 42 L547 430 L101 480 Z" fill="#bcd4f2" />
        <path d="M66 84 L520 42 L529 172 L78 217 Z" fill="#cfe1f7" />
        <path d="M78 217 L529 172 L538 302 L90 350 Z" fill="#b2cdef" />
        <path d="M90 350 L538 302 L547 430 L101 480 Z" fill="#c6dbf5" />
        <path d="M217 70 L250 464 L101 480 L66 84 Z" fill="#8fb3e2" opacity=".22" />
        <path d="M369 56 L520 42 L547 430 L399 447 Z" fill="#fff" opacity=".22" />
        <path d="M78 217 L529 172 M90 350 L538 302 M217 70 L250 464 M369 56 L399 447" stroke="#7d9fd0" strokeWidth="1.4" fill="none" />
        <path d="M78 219 L529 174 M90 352 L538 304" stroke="#eaf3fd" strokeWidth="1.4" fill="none" />
      </svg>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/market/sapphire.webp" alt="" width={420} height={420} className="absolute left-[25%] top-[24%] h-auto w-[51%] -rotate-[5deg] drop-shadow-[0_20px_14px_rgba(14,44,99,.5)]" />
    </div>
  );
}
