export default function Vinyl({ size = 'h-52 w-52', spinning = false, paused = false, art = null, className = '' }) {
  return (
    <div className={`relative ${size} ${className}`}>
      <div className={`vinyl h-full w-full ${spinning ? 'spinning' : ''} ${paused ? 'spinning-paused' : ''}`}>
        <div className="vinyl-label" />
        <div className="vinyl-hole" />
      </div>
      {art && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="text-[10px] font-black uppercase tracking-[0.2em] text-ink/70">LP</div>
        </div>
      )}
    </div>
  );
}
