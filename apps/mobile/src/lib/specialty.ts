import {
  CANONICAL_SPECIALTIES,
  normalizeStoreSpecialty,
  type CanonicalSpecialty,
  type MessageKey,
} from '@qalart/shared';

export type QalartBizName = 'cafe' | 'restaurant' | 'clinic' | 'salon' | 'office' | 'retail';

export interface SpecialtyMeta {
  id: CanonicalSpecialty;
  bizKey: QalartBizName;
  nameKey: MessageKey;
  subKey: MessageKey;
}

export const SPECIALTY_META: Record<CanonicalSpecialty, SpecialtyMeta> = {
  cafe_bakery: {
    id: 'cafe_bakery',
    bizKey: 'cafe',
    nameKey: 'specialty.cafe_bakery.name',
    subKey: 'specialty.cafe_bakery.sub',
  },
  restaurant_dining: {
    id: 'restaurant_dining',
    bizKey: 'restaurant',
    nameKey: 'specialty.restaurant_dining.name',
    subKey: 'specialty.restaurant_dining.sub',
  },
  clinic_pharmacy: {
    id: 'clinic_pharmacy',
    bizKey: 'clinic',
    nameKey: 'specialty.clinic_pharmacy.name',
    subKey: 'specialty.clinic_pharmacy.sub',
  },
  barber_salon: {
    id: 'barber_salon',
    bizKey: 'salon',
    nameKey: 'specialty.barber_salon.name',
    subKey: 'specialty.barber_salon.sub',
  },
  bank_service: {
    id: 'bank_service',
    bizKey: 'office',
    nameKey: 'specialty.bank_service.name',
    subKey: 'specialty.bank_service.sub',
  },
  retail_general: {
    id: 'retail_general',
    bizKey: 'retail',
    nameKey: 'specialty.retail_general.name',
    subKey: 'specialty.retail_general.sub',
  },
};

export const SPECIALTY_LIST: readonly SpecialtyMeta[] = CANONICAL_SPECIALTIES.map(
  (id) => SPECIALTY_META[id],
);

export function getSpecialtyMeta(specialty: string | null | undefined): SpecialtyMeta {
  return SPECIALTY_META[normalizeStoreSpecialty(specialty)];
}

export function specialtyToBizKey(specialty: string | null | undefined): QalartBizName {
  return getSpecialtyMeta(specialty).bizKey;
}
