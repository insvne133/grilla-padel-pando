export function Pelota({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="13" fill="#F2D21B" />
      <path d="M6.5 7.700c5.4 3.6 5.4 13 0 16.600M25.5 7.700c-5.4 3.6-5.4 13 0 16.6" fill="none" stroke="#0E2A47" strokeWidth="2.2" />
    </svg>
  )
}
export const Marca = () => (
  <span className="flex items-center gap-2.5 font-titulo text-base leading-tight font-extrabold text-white"><Pelota />Pando Padel Club</span>
)

/** Cancha de pádel vista desde arriba, a escala: 20 × 10 m, red al medio y líneas de saque a 6,95 m. */
export function PlanoCancha({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 100" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="0.8" preserveAspectRatio="xMidYMid slice">
      <rect x="2" y="2" width="196" height="96" />
      <path d="M100 2v96" strokeDasharray="1.5 1.5" strokeWidth="1.2" />
      <path d="M30.5 2v96M169.5 2v96M30.5 50h139" />
    </svg>
  )
}
