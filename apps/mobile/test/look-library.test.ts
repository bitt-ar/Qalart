import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ABSTRACT_TEXTURES,
  LIBRARY_ENTRIES,
  getAbstractLook,
  lookForItem,
  lookForTicket,
  normalizeLookText,
} from '@/v3/look';

const LIB_DIR = resolve(import.meta.dirname, '../public/assets/library');

/** 66 real item names across all 6 businesses and all 6 languages (ar/en/fr/es/de/tr). */
const REAL_ITEM_CASES: ReadonlyArray<readonly [string, string, string]> = [
  // cafe (12)
  ['قهوة تركية', 'cafe_bakery', 'cafe0'],
  ['القَهْوَةُ المختصة', 'cafe_bakery', 'cafe0'],
  ['Flat white', 'cafe_bakery', 'cafe0'],
  ['Café au lait', 'cafe_bakery', 'cafe0'],
  ['Café americano', 'cafe_bakery', 'cafe0'],
  ['Kaffee Crema', 'cafe_bakery', 'cafe0'],
  ['Türk kahvesi', 'cafe_bakery', 'cafe0'],
  ['ماتشا مثلجة', 'cafe_bakery', 'cafe1'],
  ['Thé vert', 'cafe_bakery', 'cafe1'],
  ['كرواسون بالزبدة', 'cafe_bakery', 'cafe2'],
  ['توست أفوكادو', 'cafe_bakery', 'cafe3'],
  ['كيكة شوكولاتة', 'cafe_bakery', 'cafe4'],
  ['Schokoladenkuchen', 'cafe_bakery', 'cafe4'],
  ['سموذي مانجو', 'cafe_bakery', 'cafe5'],

  // restaurant (12)
  ['برجر الدار', 'restaurant_dining', 'restaurant0'],
  ['House cheeseburger', 'restaurant_dining', 'restaurant0'],
  ['Hamburguesa doble', 'restaurant_dining', 'restaurant0'],
  ['بيتزا مارغريتا', 'restaurant_dining', 'restaurant1'],
  ['Pizza margherita', 'restaurant_dining', 'restaurant1'],
  ['ستيك مشوي', 'restaurant_dining', 'restaurant2'],
  ['Steak grillé', 'restaurant_dining', 'restaurant2'],
  ['مندي دجاج', 'restaurant_dining', 'restaurant3'],
  ['Chicken biryani', 'restaurant_dining', 'restaurant3'],
  ['سلطة فتوش', 'restaurant_dining', 'restaurant4'],
  ['Salade taboulé', 'restaurant_dining', 'restaurant4'],
  ['ليمون بالنعناع', 'restaurant_dining', 'restaurant5'],
  ['Limonata taze', 'restaurant_dining', 'restaurant5'],

  // clinic (12)
  ['كشف عام', 'clinic_pharmacy', 'clinic0'],
  ['General checkup', 'clinic_pharmacy', 'clinic0'],
  ['Consultation médecin', 'clinic_pharmacy', 'clinic0'],
  ['تنظيف أسنان', 'clinic_pharmacy', 'clinic1'],
  ['الأَسْنَـــان', 'clinic_pharmacy', 'clinic1'],
  ['Zahnreinigung', 'clinic_pharmacy', 'clinic1'],
  ['Limpieza dental', 'clinic_pharmacy', 'clinic1'],
  ['Diş temizliği', 'clinic_pharmacy', 'clinic1'],
  ['تحليل دم', 'clinic_pharmacy', 'clinic2'],
  ['Blood test', 'clinic_pharmacy', 'clinic2'],
  ['صرف وصفة', 'clinic_pharmacy', 'clinic3'],
  ['فحص نظر', 'clinic_pharmacy', 'clinic4'],
  ['قياس الضغط', 'clinic_pharmacy', 'clinic5'],

  // salon (10)
  ['قص شعر', 'barber_salon', 'salon0'],
  ['Haarschnitt', 'barber_salon', 'salon0'],
  ['Coupe cheveux', 'barber_salon', 'salon0'],
  ['Saç kesimi', 'barber_salon', 'salon0'],
  ['حلاقة ذقن', 'barber_salon', 'salon1'],
  ['Beard shave', 'barber_salon', 'salon1'],
  ['تصفيف سشوار', 'barber_salon', 'salon2'],
  ['العناية الكاملة', 'barber_salon', 'salon3'],
  ['ماسك للوجه', 'barber_salon', 'salon4'],
  ['طلاء أظافر', 'barber_salon', 'salon5'],

  // office (10)
  ['تصديق وختم', 'bank_service', 'office0'],
  ['Beglaubigung', 'bank_service', 'office0'],
  ['تجديد جواز', 'bank_service', 'office1'],
  ['Passport renewal', 'bank_service', 'office1'],
  ['بطاقات بنكية', 'bank_service', 'office2'],
  ['فتح ملف', 'bank_service', 'office3'],
  ['توقيع عقد', 'bank_service', 'office4'],
  ['Contract signing', 'bank_service', 'office4'],
  ['تسليم مفاتيح', 'bank_service', 'office5'],
  ['Remise clés', 'bank_service', 'office5'],

  // retail (10)
  ['حذاء رياضي', 'retail_general', 'retail0'],
  ['Running sneaker', 'retail_general', 'retail0'],
  ['سماعات بلوتوث', 'retail_general', 'retail1'],
  ['Kopfhörer', 'retail_general', 'retail1'],
  ['ساعة جلد', 'retail_general', 'retail2'],
  ['Leather watch', 'retail_general', 'retail2'],
  ['حقيبة ظهر', 'retail_general', 'retail3'],
  ['Sırt çantası', 'retail_general', 'retail3'],
  ['عطر العنبر', 'retail_general', 'retail4'],
  ['فحص هاتف', 'retail_general', 'retail5'],

  // pictures added from the second set
  ['آيس كراميل لاتيه', 'cafe_bakery', 'cafe6'],
  ['قهوة مثلجة', 'cafe_bakery', 'cafe6'],
  ['شاي', 'cafe_bakery', 'cafe7'],
  ['شاي بالنعناع', 'cafe_bakery', 'cafe7'],
  ['شاي أخضر', 'cafe_bakery', 'cafe1'],
  ['سينابون', 'cafe_bakery', 'cafe8'],
  ['Donuts', 'cafe_bakery', 'cafe9'],
  ['تشيزكيك فراولة', 'cafe_bakery', 'cafe10'],
  ['Dondurma', 'cafe_bakery', 'cafe11'],
  ['شاورما دجاج', 'restaurant_dining', 'restaurant6'],
  ['دجاج مقلي', 'restaurant_dining', 'restaurant7'],
  ['رز مع دجاج', 'restaurant_dining', 'restaurant3'],
  ['Sushi', 'restaurant_dining', 'restaurant8'],
  ['Spaghetti Bolognese', 'restaurant_dining', 'restaurant9'],
  ['Mercimek çorbası', 'restaurant_dining', 'restaurant10'],
  ['بطاطس مقلية', 'restaurant_dining', 'restaurant11'],
  ['قياس الحرارة', 'clinic_pharmacy', 'clinic6'],
  ['تطعيم الأطفال', 'clinic_pharmacy', 'clinic7'],
  ['غيار جرح', 'clinic_pharmacy', 'clinic8'],
  ['قياس الأكسجين', 'clinic_pharmacy', 'clinic9'],
  ['Biopsie', 'clinic_pharmacy', 'clinic10'],
  ['علاج طبيعي', 'clinic_pharmacy', 'clinic11'],
  ['قميص قطن', 'retail_general', 'retail6'],
  ['نظارة شمسية', 'retail_general', 'retail7'],
  ['خاتم ذهب', 'retail_general', 'retail8'],
  ['Kamera', 'retail_general', 'retail9'],
  ['تغليف هدايا', 'retail_general', 'retail10'],
  ['باقة ورد', 'retail_general', 'retail11'],
  ['ماكينة حلاقة', 'barber_salon', 'salon6'],
  ['مكياج عروس', 'barber_salon', 'salon7'],
  ['Lipstick', 'barber_salon', 'salon8'],
  ['غسيل شعر', 'barber_salon', 'salon9'],
  ['Hot stone massage', 'barber_salon', 'salon10'],
  ['صبغة شعر', 'barber_salon', 'salon11'],
  ['شهادة تخرج', 'bank_service', 'office6'],
  ['خدمة العملاء', 'bank_service', 'office7'],
  ['استشارة قانونية', 'bank_service', 'office8'],
  ['Briefumschlag', 'bank_service', 'office9'],
  ['مقابلة توظيف', 'bank_service', 'office10'],
  ['Real estate', 'bank_service', 'office11'],
];

/** 18 trap words that must NOT match any keyword (must fall back to the item's own business). */
const TRAP_CASES: ReadonlyArray<readonly [string, string]> = [
  ['steam', 'barber_salon'],       // "tea" inside "steam"
  ['steep', 'cafe_bakery'],        // "tee" inside "steep"
  ['canteen', 'cafe_bakery'],      // "tee" inside "canteen"
  ['teenager', 'retail_general'],  // "tee" inside "teenager"
  ['barista', 'barber_salon'],     // "bar" / partial
  ['barcode', 'retail_general'],   // "bar" inside "barcode"
  ['chat', 'retail_general'],      // "hat" inside "chat"
  ['what', 'cafe_bakery'],         // "hat" inside "what"
  ['shortcut', 'cafe_bakery'],     // "cut" inside "shortcut"
  ['biscuit', 'cafe_bakery'],      // no keyword match
  ['turkey', 'restaurant_dining'], // "key" inside "turkey"
  ['monkey', 'retail_general'],    // "key" inside "monkey"
  ['budget', 'bank_service'],      // "ud" inside "budget"
  ['company', 'bank_service'],     // "pan" inside "company"
  ['ticket', 'clinic_pharmacy'],   // "et" inside "ticket"
  ['مركز', 'bank_service'],        // "رز" inside "مركز"
  ['قصيدة', 'barber_salon'],       // "قص" inside "قصيدة"
  ['zxqvblorp', 'clinic_pharmacy'],// nonsense
];

describe('v3 picture library and look resolver', () => {
  it('ships a cutout and a texture for each of the 72 pictures and nothing else', () => {
    expect(LIBRARY_ENTRIES).toHaveLength(72);
    const files = readdirSync(LIB_DIR).filter((f) => f.endsWith('.webp'));
    expect(files).toHaveLength(144);

    let totalBytes = 0;
    for (const entry of LIBRARY_ENTRIES) {
      const cutPath = join(LIB_DIR, `c_${entry.id}.webp`);
      const texPath = join(LIB_DIR, `m_${entry.id}.webp`);
      expect(existsSync(cutPath), cutPath).toBe(true);
      expect(existsSync(texPath), texPath).toBe(true);
      totalBytes += statSync(cutPath).size + statSync(texPath).size;
    }
    expect(totalBytes).toBeGreaterThan(100_000);
    expect(totalBytes).toBeLessThan(5 * 1024 * 1024);
  });

  it('normalizes Arabic alef forms, taa marbuta, diacritics, tatweel, and definite article', () => {
    expect(normalizeLookText('القَهْوَةُ')).toBe('قهوه');
    expect(normalizeLookText('الأَسْنَـــان')).toBe('اسنان');
    expect(normalizeLookText('Zahnreinigung')).toBe('zahnreinigung');
  });

  it(`matches ${REAL_ITEM_CASES.length} real item names across all 6 businesses and 6 languages`, () => {
    expect(REAL_ITEM_CASES.length).toBeGreaterThanOrEqual(60);
    for (const [name, specialty, expectedId] of REAL_ITEM_CASES) {
      const result = lookForItem({ id: `t-${name}`, name }, specialty);
      expect(result.id, `${name} (${specialty}) -> ${result.id}`).toBe(expectedId);
      expect(result.matchedBy, `${name} (${specialty})`).toBe('keyword');
    }
  });

  it(`rejects ${TRAP_CASES.length} substring/short-word traps and falls back stably`, () => {
    expect(TRAP_CASES.length).toBeGreaterThanOrEqual(15);
    for (const [trap, specialty] of TRAP_CASES) {
      const a = lookForItem({ id: `trap-${trap}`, name: trap }, specialty);
      const b = lookForItem({ id: `trap-${trap}`, name: trap }, specialty);
      expect(a.matchedBy, `TRAP matched unexpectedly: "${trap}" (${specialty}) -> ${a.id}`).toBe('fallback');
      expect(a).toEqual(b);
    }
  });

  it('prefers own-business match over cross-business, and only allows cross-business on exact whole words', () => {
    // "cleaning" inside salon should NOT trigger clinic1 via prefix "cleanings"
    expect(lookForItem({ id: 'c1', name: 'cleanings' }, 'barber_salon').matchedBy).toBe('fallback');
    // Exact whole word "pizza" inside cafe CAN match restaurant1 cross-business
    expect(lookForItem({ id: 'c2', name: 'pizza' }, 'cafe_bakery').id).toBe('restaurant1');
    // Own-business match wins when both could match
    expect(lookForItem({ id: 'c3', name: 'قهوة' }, 'cafe_bakery').id).toBe('cafe0');
  });

  it('keeps the picture of an unmatched product when the library grows', () => {
    for (let i = 0; i < 40; i += 1) {
      const look = lookForItem({ id: `it_${i}`, name: 'zxqvblorp' }, 'cafe_bakery');
      expect(look.matchedBy).toBe('fallback');
      expect(look.id).toMatch(/^cafe[0-5]$/);
    }
  });

  it('prefers safe owner-uploaded imagePath over library matching and rejects unsafe URLs', () => {
    const uploaded = lookForItem(
      {
        id: 'u1',
        name: 'قهوة تركية',
        imagePath: '/v1/images/op_123/img_456',
      },
      'cafe_bakery',
    );
    expect(uploaded.kind).toBe('uploaded');
    expect(uploaded.matchedBy).toBe('uploaded');
    expect(uploaded.cutout).toContain('/v1/images/op_123/img_456');

    const rejected = lookForItem(
      {
        id: 'u2',
        name: 'قهوة تركية',
        imagePath: 'https://evil.example/steal.png',
      },
      'cafe_bakery',
    );
    expect(rejected.kind).toBe('library');
    expect(rejected.id).toBe('cafe0');
  });

  it('matches the six abstract textures from core.js ABS for no-store mode', () => {
    expect(ABSTRACT_TEXTURES.map((a) => [a.colorKey, a.id])).toEqual([
      ['b', 'office4'],
      ['e', 'retail2'],
      ['a', 'clinic2'],
      ['d', 'clinic5'],
      ['c', 'salon0'],
      ['f', 'salon4'],
    ]);
    expect(getAbstractLook(undefined).id).toBe('salon0');
    expect(getAbstractLook(42).id).toBe('office4');
    expect(
      lookForTicket({ id: 't42', ticketSeq: 42 }, [], 'cafe_bakery', { standard: true }).kind,
    ).toBe('abstract');
  });

  it('resolves lookForTicket from first ordered item, sub-queue fallback, or ticket seq', () => {
    const items = [
      { id: 'i0', name: 'فلات وايت' },
      { id: 'i1', name: 'كيكة شوكولاتة' },
    ];
    expect(
      lookForTicket(
        { id: 't1', ticketSeq: 42, orderItems: [{ itemId: 'i1', name: 'كيكة شوكولاتة' }] },
        items,
        'cafe_bakery',
      ).id,
    ).toBe('cafe4');

    const emptyOrder = lookForTicket({ id: 't2', ticketSeq: 46 }, items, 'cafe_bakery');
    expect(emptyOrder.business).toBe('cafe');
    expect(emptyOrder.cutout).toBeTruthy();
  });

});
