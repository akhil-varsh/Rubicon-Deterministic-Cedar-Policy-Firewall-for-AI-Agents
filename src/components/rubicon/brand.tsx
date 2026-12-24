export function Emblem({ size = 24 }: { size?: number }) {
  return <span className="emblem" aria-hidden="true">
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none">
      <path d="M14 2.5 24 7v8c0 4.3-5.2 8.4-10 10.5C9.2 23.4 4 19.3 4 15V7L14 2.5Z" stroke="currentColor" strokeWidth="1.6"/>
      <path d="m8 18 8.5-10H21l-8.5 10H8Z" fill="currentColor"/>
    </svg>
  </span>;
}
