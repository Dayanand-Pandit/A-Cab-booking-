import type { VehicleType } from '../types/cab';

interface VehicleSilhouetteProps {
  type: VehicleType;
  selected?: boolean;
  className?: string;
}

/**
 * Minimalist Swiss orthographic line-art silhouettes for the 3 cab classes.
 */
export function VehicleSilhouette({
  type,
  selected = false,
  className = 'w-full h-14',
}: VehicleSilhouetteProps) {
  const stroke = selected ? '#111113' : '#5A5A64';
  const accent = selected ? '#D92D20' : '#111113';

  if (type === 'sedan') {
    return (
      <svg
        viewBox="0 0 220 72"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <line x1="12" y1="58" x2="208" y2="58" stroke="#E2E2E6" strokeWidth="1" />
        <path
          d="M28 50 L36 33 C39 27 45 24 53 23 L78 21 L104 12 C110 10 120 10 132 10 L150 12 C158 14 166 20 174 26 L192 31 C198 33 200 38 200 45 L200 50 Z"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M84 22 L106 14 L148 14 L164 25 L84 25 Z"
          stroke={stroke}
          strokeWidth="1.2"
          fill={selected ? '#F5F5F7' : 'none'}
        />
        <line x1="125" y1="14" x2="125" y2="25" stroke={stroke} strokeWidth="1.1" />
        <line x1="194" y1="36" x2="200" y2="36" stroke={accent} strokeWidth="2" />
        <circle cx="62" cy="50" r="10" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
        <circle cx="62" cy="50" r="3.5" fill={accent} />
        <circle cx="164" cy="50" r="10" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
        <circle cx="164" cy="50" r="3.5" fill={accent} />
      </svg>
    );
  }

  if (type === 'suv') {
    return (
      <svg
        viewBox="0 0 220 72"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <line x1="12" y1="58" x2="208" y2="58" stroke="#E2E2E6" strokeWidth="1" />
        <path
          d="M24 49 L28 24 C29 19 34 15 41 14 L138 14 C146 14 154 18 162 26 L190 29 C197 30 201 35 201 42 L201 49 Z"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M42 20 L138 20 L152 29 L42 29 Z"
          stroke={stroke}
          strokeWidth="1.2"
          fill={selected ? '#F5F5F7' : 'none'}
        />
        <line x1="88" y1="20" x2="88" y2="29" stroke={stroke} strokeWidth="1.1" />
        <line x1="124" y1="20" x2="124" y2="29" stroke={stroke} strokeWidth="1.1" />
        <line x1="194" y1="35" x2="201" y2="35" stroke={accent} strokeWidth="2" />
        <circle cx="60" cy="49" r="11" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
        <circle cx="60" cy="49" r="4" fill={accent} />
        <circle cx="166" cy="49" r="11" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
        <circle cx="166" cy="49" r="4" fill={accent} />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 220 72"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <line x1="12" y1="58" x2="208" y2="58" stroke="#E2E2E6" strokeWidth="1" />
      <path
        d="M18 49 L20 18 C21 13 26 10 33 10 L146 10 C156 10 165 16 174 26 L195 29 C201 30 205 35 205 42 L205 49 Z"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M32 16 L146 16 L162 28 L32 28 Z"
        stroke={stroke}
        strokeWidth="1.2"
        fill={selected ? '#F5F5F7' : 'none'}
      />
      <line x1="68" y1="16" x2="68" y2="28" stroke={stroke} strokeWidth="1.1" />
      <line x1="108" y1="16" x2="108" y2="28" stroke={stroke} strokeWidth="1.1" />
      <line x1="198" y1="35" x2="205" y2="35" stroke={accent} strokeWidth="2" />
      <circle cx="56" cy="49" r="11" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
      <circle cx="56" cy="49" r="4" fill={accent} />
      <circle cx="170" cy="49" r="11" fill="#FFFFFF" stroke={stroke} strokeWidth="1.6" />
      <circle cx="170" cy="49" r="4" fill={accent} />
    </svg>
  );
}
