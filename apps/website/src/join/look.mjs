// Random picture + number texture for the store's trade, same colours as the app
// (apps/mobile/src/v3/look). Only ids and colour keys live here; the page maps them to URLs.
import { LIBRARY, TEXTURE_COLOURS, ABSTRACT } from './look-data.mjs';

export const COLORS = {
  a: { bg: '#F6E4C8', ink: '#2A1608' },
  b: { bg: '#F9C6D0', ink: '#3A0E1B' },
  c: { bg: '#45132C', ink: '#FFE9CF' },
  d: { bg: '#FF6A3A', ink: '#2A0C02' },
  e: { bg: '#BDE4C6', ink: '#0F2E19' },
  f: { bg: '#2340E8', ink: '#FFFFFF' },
  g: { bg: '#FFC73A', ink: '#40140A' },
};

const SPECIALTY_BUSINESS = {
  cafe_bakery: 'cafe',
  restaurant_dining: 'restaurant',
  clinic_pharmacy: 'clinic',
  barber_salon: 'salon',
  bank_service: 'office',
  retail_general: 'retail',
};

export function specialtyToBusiness(specialty) {
  return SPECIALTY_BUSINESS[specialty] ?? 'cafe';
}

export function textureReadsOn(textureId, colorKey) {
  return (TEXTURE_COLOURS[textureId] ?? '').includes(colorKey);
}

function pickIndex(rand, length) {
  const v = rand();
  const i = Math.floor(v * length);
  return Math.min(Math.max(i, 0), length - 1);
}

/**
 * One random look: a cutout picture (join screen) and a number texture that stays readable
 * on its colour (waiting/turn screens), both from the store's trade.
 */
export function pickLook({ specialty, rand, abstract = false }) {
  const random = rand ?? Math.random;
  if (abstract) {
    const [id, colorKey] = ABSTRACT[pickIndex(random, ABSTRACT.length)];
    return { id, business: null, colorKey, cutId: id, textureId: id };
  }
  const business = specialtyToBusiness(specialty);
  const entries = LIBRARY.filter((e) => e[1] === business);
  const [id, , colorKey] = entries[pickIndex(random, entries.length)];
  const readable = entries.filter((e) => e[2] === colorKey || textureReadsOn(e[0], colorKey));
  const textureId = readable[pickIndex(random, readable.length)][0];
  return { id, business, colorKey, cutId: id, textureId };
}
