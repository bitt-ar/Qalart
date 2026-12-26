'use client';

import {
  CANONICAL_SPECIALTIES,
  normalizeStoreSpecialty,
  type CanonicalSpecialty,
  type MessageKey,
} from '@qalart/shared';

export interface SpecialtyMeta {
  id: CanonicalSpecialty;
  nameKey: MessageKey;
  subKey: MessageKey;
  toneClass: string;
  accentBg: string;
  accentFg: string;
}

export const SPECIALTY_META: Record<CanonicalSpecialty, SpecialtyMeta> = {
  cafe_bakery: {
    id: 'cafe_bakery',
    nameKey: 'specialty.cafe_bakery.name',
    subKey: 'specialty.cafe_bakery.sub',
    toneClass: 'tone-butter',
    accentBg: 'var(--butter)',
    accentFg: '#6E4B12',
  },
  restaurant_dining: {
    id: 'restaurant_dining',
    nameKey: 'specialty.restaurant_dining.name',
    subKey: 'specialty.restaurant_dining.sub',
    toneClass: 'tone-peach',
    accentBg: 'var(--peach)',
    accentFg: '#833C1F',
  },
  clinic_pharmacy: {
    id: 'clinic_pharmacy',
    nameKey: 'specialty.clinic_pharmacy.name',
    subKey: 'specialty.clinic_pharmacy.sub',
    toneClass: 'tone-mint',
    accentBg: 'var(--mint)',
    accentFg: 'var(--forest-deep)',
  },
  barber_salon: {
    id: 'barber_salon',
    nameKey: 'specialty.barber_salon.name',
    subKey: 'specialty.barber_salon.sub',
    toneClass: 'tone-lav',
    accentBg: 'var(--lav)',
    accentFg: '#4A336A',
  },
  bank_service: {
    id: 'bank_service',
    nameKey: 'specialty.bank_service.name',
    subKey: 'specialty.bank_service.sub',
    toneClass: 'tone-sky',
    accentBg: 'var(--sky)',
    accentFg: '#1F4B6B',
  },
  retail_general: {
    id: 'retail_general',
    nameKey: 'specialty.retail_general.name',
    subKey: 'specialty.retail_general.sub',
    toneClass: 'tone-well',
    accentBg: 'var(--well)',
    accentFg: 'var(--forest-deep)',
  },
};

export const SPECIALTY_LIST: readonly SpecialtyMeta[] = CANONICAL_SPECIALTIES.map(
  (id) => SPECIALTY_META[id],
);

export function getSpecialtyMeta(specialty: string | null | undefined): SpecialtyMeta {
  return SPECIALTY_META[normalizeStoreSpecialty(specialty)];
}

export interface SpecialtyArtworkProps {
  specialty: string | null | undefined;
  size?: number;
  className?: string;
}

/**
 * 6 bespoke Forest Garden Cozy flat-vector specialty SVGs.
 * Zero raw emojis; crafted to match the approved `qalart-app.html` object-led artwork.
 */
export function SpecialtyArtwork({
  specialty,
  size = 34,
  className,
}: SpecialtyArtworkProps) {
  const canonical = normalizeStoreSpecialty(specialty);

  switch (canonical) {
    case 'cafe_bakery':
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="cafe_bakery"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <ellipse cx="20" cy="34" rx="13" ry="3.2" fill="#FAF7F0" />
            <path d="M10 18h20v7a10 9 0 0 1-20 0v-7Z" fill="#FAF7F0" />
            <path d="M30 21h1.5c3.5 0 3.5 7.5 0 7.5H30" />
            <ellipse cx="20" cy="18" rx="10" ry="2.8" fill="#B57B4C" />
            <path d="M13 24h14" stroke="#D9744A" strokeWidth="2.4" />
            <path
              d="M16 12c-2-2.2 2-3.8 0-6.5M23 12c-2-2.2 2-3.8 0-6.5"
              stroke="#639E7C"
              strokeWidth="1.8"
            />
            <path
              d="M27 34.5c0-4 3.2-6.5 7-6.5s7 2.5 7 6.5c-2 1.2-3.8 0-4.4-1.5-1.4 1.6-3.8 1.6-5.2 0-.6 1.5-2.4 2.7-4.4 1.5Z"
              fill="#E5A23C"
            />
          </g>
        </svg>
      );

    case 'restaurant_dining':
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="restaurant_dining"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M17 12c-2-2.2 2-4 0-6.5M23 10.5c-2-2.2 2-4 0-6.5M29 12c-2-2.2 2-4 0-6.5"
              stroke="#D9744A"
              strokeWidth="1.8"
            />
            <circle cx="22" cy="15.5" r="2.6" fill="#E5A23C" />
            <path d="M9 30a13 12.5 0 0 1 26 0Z" fill="#FAF7F0" />
            <path d="M14 23a8.5 8 0 0 1 6-3.8" stroke="#639E7C" strokeWidth="2" />
            <rect x="6" y="30" width="32" height="4.5" rx="2.2" fill="#236B43" />
            <path d="M11 37h22" stroke="#B57B4C" strokeWidth="2" />
          </g>
        </svg>
      );

    case 'clinic_pharmacy':
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="clinic_pharmacy"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="7" y="12" width="30" height="24" rx="6" fill="#FAF7F0" />
            <path
              d="M16 12V9.5A2.5 2.5 0 0 1 18.5 7h7A2.5 2.5 0 0 1 28 9.5V12"
              fill="#CFEAD9"
            />
            <rect x="19.5" y="17.5" width="5" height="13" rx="1.6" fill="#236B43" stroke="none" />
            <rect x="15.5" y="21.5" width="13" height="5" rx="1.6" fill="#236B43" stroke="none" />
            <circle cx="34.5" cy="33.5" r="5.5" fill="#FDECA8" />
            <path d="M32.5 33.5h4M34.5 31.5v4" stroke="#236B43" strokeWidth="1.9" />
          </g>
        </svg>
      );

    case 'barber_salon':
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="barber_salon"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="27" y="9" width="8.5" height="26" rx="3.2" fill="#FDECA8" />
            <path
              d="M27 14h4M27 18h4M27 22h4M27 26h4M27 30h4"
              strokeWidth="1.8"
            />
            <path d="M10 10l14 15M24 10L10 25" stroke="#236B43" strokeWidth="2.4" />
            <circle cx="11.5" cy="31" r="4.8" fill="#FCE0D2" />
            <circle cx="22.5" cy="31" r="4.8" fill="#FCE0D2" />
            <circle cx="17" cy="17.5" r="1.6" fill="#FAF7F0" />
          </g>
        </svg>
      );

    case 'bank_service':
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="bank_service"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 16L22 8l15 8Z" fill="#236B43" />
            <rect x="8" y="16" width="28" height="3.5" rx="1.5" fill="#FAF7F0" />
            <rect x="11" y="19.5" width="4" height="12" fill="#FAF7F0" />
            <rect x="20" y="19.5" width="4" height="12" fill="#FAF7F0" />
            <rect x="29" y="19.5" width="4" height="12" fill="#FAF7F0" />
            <rect x="7" y="31.5" width="30" height="4.5" rx="2" fill="#E5A23C" />
            <circle cx="22" cy="12.5" r="1.6" fill="#FDECA8" stroke="none" />
          </g>
        </svg>
      );

    case 'retail_general':
    default:
      return (
        <svg
          viewBox="0 0 44 44"
          width={size}
          height={size}
          className={className}
          aria-hidden="true"
          data-specialty-art="retail_general"
        >
          <g
            fill="none"
            stroke="#1B241E"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 16v-3a7 7 0 0 1 14 0v3" stroke="#236B43" strokeWidth="2.2" />
            <path
              d="M10 16h24l2 18a3.5 3.5 0 0 1-3.5 3.8H11.5A3.5 3.5 0 0 1 8 34l2-18Z"
              fill="#FAF7F0"
            />
            <path d="M10 16h24l.8 6.5H9.2Z" fill="#236B43" />
            <circle cx="22" cy="29.5" r="4.6" fill="#FDECA8" />
            <path d="M20 29.5l1.4 1.4 2.8-2.8" stroke="#236B43" strokeWidth="1.8" />
          </g>
        </svg>
      );
  }
}
