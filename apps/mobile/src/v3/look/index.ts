import { normalizeStoreSpecialty, type CanonicalSpecialty, type LocaleCode } from '@qalart/shared';
import { resolveSafeImageUrl } from '@/lib/images';
import { parseItemLookKey } from './look-key';

export { buildItemLookKey, parseItemLookKey, type ItemLookKey } from './look-key';

export type LibraryColorKey = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';

export type LibraryBusiness = 'cafe' | 'restaurant' | 'clinic' | 'salon' | 'office' | 'retail';

export interface LibraryColorPair {
  bg: string;
  ink: string;
}

export const LIBRARY_COLORS: Record<LibraryColorKey, LibraryColorPair> = {
  a: { bg: '#F6E4C8', ink: '#2A1608' },
  b: { bg: '#F9C6D0', ink: '#3A0E1B' },
  c: { bg: '#45132C', ink: '#FFE9CF' },
  d: { bg: '#FF6A3A', ink: '#2A0C02' },
  e: { bg: '#BDE4C6', ink: '#0F2E19' },
  f: { bg: '#2340E8', ink: '#FFFFFF' },
  g: { bg: '#FFC73A', ink: '#40140A' },
};

export interface LibraryEntry {
  id: string;
  business: LibraryBusiness;
  colorKey: LibraryColorKey;
  cutout: string;
  texture: string;
  keywords: Record<LocaleCode, readonly string[]>;
  labelKey?: string;
}

export interface AbstractTextureEntry {
  index: number;
  colorKey: LibraryColorKey;
  id: string;
  texture: string;
}

export interface ResolvedLook {
  kind: 'uploaded' | 'library' | 'abstract';
  id: string;
  business: LibraryBusiness | null;
  colorKey: LibraryColorKey;
  colors: LibraryColorPair;
  cutout: string | null;
  texture: string;
  matchedBy: 'uploaded' | 'keyword' | 'fallback' | 'abstract';
  /** An uploaded photo that still has its background: always shown as the framed card, never raw. */
  framed?: boolean;
}

export interface LookItemInput {
  id?: string | null;
  name?: string | null;
  imagePath?: string | null;
  foodArt?: string | null;
}

export interface BandCatalogItem extends LookItemInput {
  isAvailable?: boolean;
  sortOrder?: number | null;
}

export interface BandLook extends ResolvedLook {
  /** Library picture shown when an uploaded photo cannot load. */
  fallbackSrc?: string;
}

export interface LookTicketOrderLineInput {
  itemId?: string | null;
  name?: string | null;
  imagePath?: string | null;
  foodArt?: string | null;
}

export interface LookTicketInput {
  id?: string | null;
  ticketSeq?: number | null;
  subQueueId?: string | null;
  orderItems?: readonly LookTicketOrderLineInput[] | null;
}

const LIB_BASE = '/assets/library';

function makeEntry(
  id: string,
  business: LibraryBusiness,
  colorKey: LibraryColorKey,
  keywords: Record<LocaleCode, readonly string[]>,
  labelKey?: string,
): LibraryEntry {
  return {
    id,
    business,
    colorKey,
    cutout: `${LIB_BASE}/c_${id}.webp`,
    texture: `${LIB_BASE}/m_${id}.webp`,
    keywords,
    ...(labelKey ? { labelKey } : {}),
  };
}

export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  // cafe (0..5)
  makeEntry('cafe0', 'cafe', 'a', {
    ar: ['قهوة', 'لاتيه', 'كابتشينو', 'فلات وايت', 'إسبريسو', 'اسبريسو', 'امريكانو', 'موكا'],
    en: ['coffee', 'latte', 'cappuccino', 'flat white', 'espresso', 'americano', 'mocha'],
    fr: ['café', 'cafe', 'latte', 'cappuccino', 'espresso', 'expresso', 'moka'],
    es: ['café', 'cafe', 'latte', 'capuchino', 'espresso', 'americano', 'moka'],
    de: ['kaffee', 'latte', 'cappuccino', 'espresso', 'americano', 'mokka'],
    tr: ['kahve', 'latte', 'kapuçino', 'espresso', 'americano', 'türk kahvesi'],
  }, 'v3.libFlatWhite'),
  makeEntry('cafe1', 'cafe', 'b', {
    ar: ['ماتشا', 'شاي أخضر', 'اخضر', 'مثلجة'],
    en: ['matcha', 'green tea', 'iced matcha'],
    fr: ['matcha', 'thé vert'],
    es: ['matcha', 'té verde'],
    de: ['matcha', 'grüntee', 'grüner tee'],
    tr: ['matcha', 'yeşil çay'],
  }, 'v3.libIcedMatcha'),
  makeEntry('cafe2', 'cafe', 'c', {
    ar: ['كرواسون', 'مخبوزات', 'معجنات', 'فطيرة', 'خبز', 'باتيه'],
    en: ['croissant', 'bakery', 'pastry', 'bread', 'butter croissant'],
    fr: ['croissant', 'boulangerie', 'viennoiserie', 'pain', 'pâtisserie'],
    es: ['cruasán', 'croissant', 'panadería', 'bollería', 'pan'],
    de: ['croissant', 'bäckerei', 'gebäck', 'brot'],
    tr: ['kruvasan', 'fırın', 'hamur işi', 'ekmek', 'poğaça'],
  }, 'v3.libButterCroissant'),
  makeEntry('cafe3', 'cafe', 'd', {
    ar: ['توست', 'أفوكادو', 'افوكادو', 'فطور', 'ساندويتش', 'شطيرة'],
    en: ['toast', 'avocado', 'breakfast', 'sandwich'],
    fr: ['toast', 'avocat', 'petit déjeuner', 'tartine'],
    es: ['tostada', 'aguacate', 'desayuno', 'toast'],
    de: ['toast', 'avocado', 'frühstück', 'stulle'],
    tr: ['tost', 'avokado', 'kahvaltı', 'sandviç'],
  }, 'v3.libAvocadoToast'),
  makeEntry('cafe4', 'cafe', 'e', {
    ar: ['كيك', 'كيكة', 'كعك', 'كعكة', 'حلى', 'حلوى', 'أوبرا', 'تورتة', 'شوكولاتة', 'براوني'],
    en: ['cake', 'dessert', 'opera', 'pastry', 'sweet', 'chocolate cake', 'brownie'],
    fr: ['gâteau', 'gateau', 'dessert', 'opéra', 'pâtisserie', 'tarte', 'chocolat'],
    es: ['pastel', 'tarta', 'postre', 'dulce', 'chocolate', 'bizcocho'],
    de: ['kuchen', 'torte', 'dessert', 'nachtisch', 'schokolade'],
    tr: ['pasta', 'kek', 'tatlı', 'çikolata'],
  }, 'v3.libPistachioOpera'),
  makeEntry('cafe5', 'cafe', 'f', {
    ar: ['عصير', 'مانجو', 'سموذي', 'كوكتيل', 'مشروب بارد'],
    en: ['juice', 'mango', 'smoothie', 'drink', 'shake'],
    fr: ['jus', 'mangue', 'smoothie', 'boisson'],
    es: ['zumo', 'jugo', 'mango', 'batido', 'smoothie'],
    de: ['saft', 'mango', 'smoothie', 'getränk'],
    tr: ['meyve suyu', 'mango', 'smoothie', 'içecek'],
  }, 'v3.libMangoSmoothie'),

  // restaurant (0..5)
  makeEntry('restaurant0', 'restaurant', 'e', {
    ar: ['برجر', 'همبرغر', 'برغر', 'ساندويتش لحم', 'تشيزبرجر'],
    en: ['burger', 'hamburger', 'cheeseburger', 'patty'],
    fr: ['burger', 'hamburger', 'cheeseburger'],
    es: ['hamburguesa', 'burger'],
    de: ['burger', 'hamburger', 'cheeseburger'],
    tr: ['burger', 'hamburger'],
  }),
  makeEntry('restaurant1', 'restaurant', 'f', {
    ar: ['بيتزا', 'مارغريتا', 'فطيرة إيطالية', 'بيبروني'],
    en: ['pizza', 'margherita', 'pepperoni'],
    fr: ['pizza', 'margherita'],
    es: ['pizza', 'margarita'],
    de: ['pizza', 'margherita'],
    tr: ['pizza', 'margarita'],
  }),
  makeEntry('restaurant2', 'restaurant', 'a', {
    ar: ['ستيك', 'لحم', 'مشوي', 'مشويات', 'كباب', 'شواء'],
    en: ['steak', 'meat', 'grill', 'grilled', 'beef', 'kebab', 'bbq'],
    fr: ['steak', 'viande', 'grill', 'grillé', 'bœuf'],
    es: ['filete', 'steak', 'carne', 'parrilla', 'asado'],
    de: ['steak', 'fleisch', 'grill', 'gegrillt', 'rind'],
    tr: ['biftek', 'steak', 'et', 'ızgara', 'kebap'],
  }),
  makeEntry('restaurant3', 'restaurant', 'c', {
    ar: ['مندي', 'رز', 'أرز', 'ارز', 'كبسة', 'دجاج', 'برياني'],
    en: ['mandi', 'rice', 'kabsa', 'chicken', 'biryani'],
    fr: ['riz', 'poulet', 'mandi', 'biryani'],
    es: ['arroz', 'pollo', 'mandi', 'biryani'],
    de: ['reis', 'hähnchen', 'huhn', 'mandi'],
    tr: ['pilav', 'tavuk', 'mandi', 'pirinç'],
  }),
  makeEntry('restaurant4', 'restaurant', 'b', {
    ar: ['سلطة', 'فتوش', 'تبولة', 'خضار', 'سيزر'],
    en: ['salad', 'fattoush', 'tabbouleh', 'greens', 'caesar'],
    fr: ['salade', 'fattoush', 'taboulé'],
    es: ['ensalada', 'fattoush', 'tabule'],
    de: ['salat', 'fattoush', 'gemüse'],
    tr: ['salata', 'fattuş', 'yeşillik'],
  }),
  makeEntry('restaurant5', 'restaurant', 'd', {
    ar: ['ليمون', 'نعناع', 'ليموناضة', 'موهيتو', 'عصير ليمون'],
    en: ['lemon', 'mint', 'lemonade', 'mojito'],
    fr: ['citron', 'menthe', 'limonade', 'mojito'],
    es: ['limón', 'menta', 'limonada', 'mojito'],
    de: ['zitrone', 'minze', 'limonade', 'mojito'],
    tr: ['limon', 'nane', 'limonata', 'mojito'],
  }),

  // clinic (0..5)
  makeEntry('clinic0', 'clinic', 'b', {
    ar: ['كشف', 'طبيب', 'فحص', 'دكتور', 'استشارة', 'عيادة', 'عام'],
    en: ['checkup', 'doctor', 'exam', 'consultation', 'clinic', 'general'],
    fr: ['consultation', 'médecin', 'medecin', 'examen', 'bilan'],
    es: ['consulta', 'médico', 'medico', 'examen', 'revisión'],
    de: ['untersuchung', 'arzt', 'sprechstunde', 'beratung', 'checkup'],
    tr: ['muayene', 'doktor', 'kontrol', 'hekim', 'klinik'],
  }),
  makeEntry('clinic1', 'clinic', 'f', {
    ar: ['أسنان', 'اسنان', 'ضرس', 'سن', 'تقويم', 'تنظيف أسنان', 'تبييض'],
    en: ['dental', 'tooth', 'teeth', 'dentist', 'cleaning', 'whitening'],
    fr: ['dentaire', 'dent', 'dents', 'dentiste', 'détartrage'],
    es: ['dental', 'diente', 'dientes', 'dentista', 'limpieza'],
    de: ['zahn', 'zähne', 'zahnarzt', 'zahnreinigung', 'reinigung', 'dental'],
    tr: ['diş', 'dişçi', 'diş temizliği', 'ortodonti'],
  }),
  makeEntry('clinic2', 'clinic', 'a', {
    ar: ['تحليل', 'دم', 'مختبر', 'فحص دم', 'مخبري', 'أشعة'],
    en: ['blood', 'blood test', 'lab', 'laboratory', 'analysis'],
    fr: ['analyse', 'sang', 'laboratoire', 'prise de sang'],
    es: ['análisis', 'sangre', 'laboratorio', 'prueba'],
    de: ['blut', 'bluttest', 'labor', 'analyse'],
    tr: ['tahlil', 'kan', 'laboratuvar', 'kan testi'],
  }),
  makeEntry('clinic3', 'clinic', 'e', {
    ar: ['دواء', 'وصفة', 'حبوب', 'صيدلية', 'علاج', 'دوائي', 'مسكن'],
    en: ['medicine', 'prescription', 'pills', 'pharmacy', 'medication', 'rx'],
    fr: ['médicament', 'ordonnance', 'pharmacie', 'comprimés'],
    es: ['medicina', 'receta', 'pastillas', 'farmacia'],
    de: ['medikament', 'rezept', 'apotheke', 'tabletten'],
    tr: ['ilaç', 'reçete', 'eczane', 'hap'],
  }),
  makeEntry('clinic4', 'clinic', 'd', {
    ar: ['نظر', 'فحص نظر', 'عيون', 'عين', 'نظارة', 'عدسات', 'بصريات'],
    en: ['eye', 'eye exam', 'eyes', 'vision', 'glasses', 'optical', 'optometry'],
    fr: ['œil', 'yeux', 'vue', 'lunettes', 'optique'],
    es: ['ojo', 'ojos', 'vista', 'gafas', 'óptica'],
    de: ['auge', 'augen', 'sehtest', 'brille', 'optik'],
    tr: ['göz', 'gözlük', 'optik', 'görme'],
  }),
  makeEntry('clinic5', 'clinic', 'g', {
    ar: ['ضغط', 'قياس', 'نبض', 'قلب', 'سكر'],
    en: ['pressure', 'blood pressure', 'pulse', 'heart', 'vitals', 'bp'],
    fr: ['tension', 'pression', 'pouls', 'cœur', 'constantes'],
    es: ['presión', 'tensión', 'pulso', 'corazón'],
    de: ['blutdruck', 'druck', 'puls', 'herz'],
    tr: ['tansiyon', 'basınç', 'nabız', 'kalp'],
  }),

  // salon (0..5)
  makeEntry('salon0', 'salon', 'c', {
    ar: ['قص', 'شعر', 'قص شعر', 'حلاقة', 'حلاق', 'قصة'],
    en: ['haircut', 'hair', 'cut', 'trim', 'barber', 'styling'],
    fr: ['coupe', 'cheveux', 'coiffeur', 'barbier'],
    es: ['corte', 'pelo', 'cabello', 'peluquería', 'barbero'],
    de: ['haarschnitt', 'haar', 'haare', 'friseur', 'schneiden'],
    tr: ['saç kesimi', 'saç', 'kesim', 'berber', 'kuaför'],
  }),
  makeEntry('salon1', 'salon', 'e', {
    ar: ['ذقن', 'لحية', 'حلاقة ذقن', 'شنب', 'تحديد'],
    en: ['shave', 'beard', 'mustache', 'razor', 'trim'],
    fr: ['barbe', 'rasage', 'raser'],
    es: ['barba', 'afeitado', 'rasurado'],
    de: ['bart', 'rasur', 'rasieren'],
    tr: ['sakal', 'tıraş', 'traş', 'bıyık'],
  }),
  makeEntry('salon2', 'salon', 'b', {
    ar: ['سشوار', 'تصفيف', 'استشوار', 'تسريحة', 'ويفي', 'فرد'],
    en: ['blow-dry', 'blowdry', 'dry', 'style', 'hairstyle'],
    fr: ['brushing', 'coiffage', 'séchage'],
    es: ['secado', 'peinado', 'brushing'],
    de: ['föhnen', 'styling', 'frisur'],
    tr: ['fön', 'şekillendirme', 'saç şekli'],
  }),
  makeEntry('salon3', 'salon', 'a', {
    ar: ['كرسي', 'عناية كاملة', 'كاملة', 'باقة', 'جلسة'],
    en: ['full service', 'chair', 'package', 'session'],
    fr: ['forfait', 'complet', 'fauteuil'],
    es: ['servicio completo', 'paquete', 'silla'],
    de: ['komplett', 'paket', 'stuhl'],
    tr: ['tam bakım', 'paket', 'koltuk'],
  }),
  makeEntry('salon4', 'salon', 'f', {
    ar: ['ماسك', 'كريم', 'وجه', 'بشرة', 'تنظيف بشرة', 'قناع'],
    en: ['mask', 'cream', 'face', 'facial', 'skin', 'skincare'],
    fr: ['masque', 'crème', 'visage', 'soin', 'peau'],
    es: ['mascarilla', 'crema', 'facial', 'rostro', 'piel'],
    de: ['maske', 'creme', 'gesicht', 'haut', 'pflege'],
    tr: ['maske', 'krem', 'yüz', 'cilt', 'bakım'],
  }),
  makeEntry('salon5', 'salon', 'g', {
    ar: ['أظافر', 'اظافر', 'مناكير', 'طلاء', 'باديكير', 'مانيكير'],
    en: ['nail', 'nails', 'polish', 'manicure', 'pedicure'],
    fr: ['ongle', 'ongles', 'vernis', 'manucure', 'pédicure'],
    es: ['uña', 'uñas', 'esmalte', 'manicura', 'pedicura'],
    de: ['nagel', 'nägel', 'nagellack', 'maniküre', 'pediküre'],
    tr: ['tırnak', 'oje', 'manikür', 'pedikür'],
  }),

  // office (0..5)
  makeEntry('office0', 'office', 'd', {
    ar: ['ختم', 'تصديق', 'معاملة', 'توثيق', 'إقرار', 'موافقة'],
    en: ['stamp', 'attestation', 'notary', 'approval', 'transaction'],
    fr: ['tampon', 'cachet', 'légalisation', 'certification'],
    es: ['sello', 'certificación', 'legalización', 'trámite'],
    de: ['stempel', 'beglaubigung', 'bestätigung', 'antrag'],
    tr: ['mühür', 'onay', 'tasdik', 'işlem'],
  }),
  makeEntry('office1', 'office', 'a', {
    ar: ['جواز', 'سفر', 'تجديد', 'هوية', 'إقامة', 'تأشيرة', 'فيزا'],
    en: ['passport', 'renewal', 'id', 'visa', 'travel'],
    fr: ['passeport', 'renouvellement', 'identité', 'visa'],
    es: ['pasaporte', 'renovación', 'identidad', 'visa'],
    de: ['reisepass', 'pass', 'verlängerung', 'ausweis', 'visum'],
    tr: ['pasaport', 'yenileme', 'kimlik', 'vize'],
  }),
  makeEntry('office2', 'office', 'e', {
    ar: ['بطاقة', 'بنك', 'صراف', 'حساب', 'تمويل', 'بطاقات', 'ائتمان'],
    en: ['card', 'bank', 'banking', 'atm', 'account', 'credit'],
    fr: ['carte', 'banque', 'bancaire', 'compte'],
    es: ['tarjeta', 'banco', 'bancaria', 'cuenta'],
    de: ['karte', 'bank', 'konto', 'kreditkarte'],
    tr: ['kart', 'banka', 'hesap', 'kredi'],
  }),
  makeEntry('office3', 'office', 'f', {
    ar: ['ملف', 'أوراق', 'اوراق', 'مستند', 'وثيقة', 'طلب', 'سجل'],
    en: ['file', 'folder', 'papers', 'document', 'record', 'application'],
    fr: ['dossier', 'fichier', 'papiers', 'document'],
    es: ['archivo', 'carpeta', 'documentos', 'expediente'],
    de: ['akte', 'ordner', 'dokument', 'unterlagen'],
    tr: ['dosya', 'evrak', 'belge', 'klasör'],
  }),
  makeEntry('office4', 'office', 'b', {
    ar: ['عقد', 'توقيع', 'قلم', 'اتفاقية', 'ميثاق'],
    en: ['contract', 'signing', 'sign', 'pen', 'agreement'],
    fr: ['contrat', 'signature', 'stylo', 'accord'],
    es: ['contrato', 'firma', 'bolígrafo', 'acuerdo'],
    de: ['vertrag', 'unterschrift', 'stift', 'vereinbarung'],
    tr: ['sözleşme', 'imza', 'kalem', 'anlaşma'],
  }),
  makeEntry('office5', 'office', 'c', {
    ar: ['مفتاح', 'مفاتيح', 'تسليم', 'استلام', 'وحدة'],
    en: ['key', 'keys', 'handover', 'unit'],
    fr: ['clé', 'clés', 'remise'],
    es: ['llave', 'llaves', 'entrega'],
    de: ['schlüssel', 'übergabe'],
    tr: ['anahtar', 'teslim'],
  }),

  // retail (0..5)
  makeEntry('retail0', 'retail', 'a', {
    ar: ['حذاء', 'جزمة', 'رياضي', 'شوز', 'أحذية', 'سنيكرز'],
    en: ['shoe', 'shoes', 'sneaker', 'sneakers', 'running', 'boot'],
    fr: ['chaussure', 'chaussures', 'basket', 'baskets'],
    es: ['zapato', 'zapatos', 'zapatilla', 'deportiva'],
    de: ['schuh', 'schuhe', 'sneaker', 'laufschuh'],
    tr: ['ayakkabı', 'spor ayakkabı', 'bot'],
  }),
  makeEntry('retail1', 'retail', 'c', {
    ar: ['سماعة', 'سماعات', 'صوت', 'بلوتوث', 'إلكترونيات'],
    en: ['headphones', 'headset', 'earbuds', 'audio', 'electronics'],
    fr: ['casque', 'écouteurs', 'audio', 'électronique'],
    es: ['auriculares', 'audífonos', 'audio', 'electrónica'],
    de: ['kopfhörer', 'audio', 'elektronik'],
    tr: ['kulaklık', 'ses', 'elektronik'],
  }),
  makeEntry('retail2', 'retail', 'b', {
    ar: ['ساعة', 'يد', 'جلد', 'إكسسوارات'],
    en: ['watch', 'leather watch', 'wrist', 'accessories'],
    fr: ['montre', 'cuir', 'accessoires'],
    es: ['reloj', 'cuero', 'accesorios'],
    de: ['uhr', 'armbanduhr', 'leder', 'accessoires'],
    tr: ['saat', 'kol saati', 'deri', 'aksesuar'],
  }),
  makeEntry('retail3', 'retail', 'e', {
    ar: ['حقيبة', 'شنطة', 'ظهر', 'حقائب', 'محفظة'],
    en: ['bag', 'backpack', 'purse', 'tote', 'wallet'],
    fr: ['sac', 'sac à dos', 'valise', 'portefeuille'],
    es: ['bolso', 'mochila', 'bolsa', 'cartera'],
    de: ['tasche', 'rucksack', 'geldbörse'],
    tr: ['çanta', 'sırt çantası', 'cüzdan'],
  }),
  makeEntry('retail4', 'retail', 'f', {
    ar: ['عطر', 'بخور', 'عود', 'رائحة', 'عنبر', 'مسك'],
    en: ['perfume', 'fragrance', 'scent', 'amber', 'oud', 'cologne'],
    fr: ['parfum', 'fragrance', 'ambre', 'oud'],
    es: ['perfume', 'fragancia', 'ámbar', 'colonia'],
    de: ['parfüm', 'duft', 'amber', 'oud'],
    tr: ['parfüm', 'koku', 'amber', 'ud'],
  }),
  makeEntry('retail5', 'retail', 'd', {
    ar: ['هاتف', 'جوال', 'موبايل', 'شاشة', 'صيانة', 'تلفون', 'آيفون'],
    en: ['phone', 'mobile', 'smartphone', 'screen', 'repair', 'iphone'],
    fr: ['téléphone', 'telephone', 'mobile', 'écran', 'réparation'],
    es: ['teléfono', 'móvil', 'pantalla', 'reparación'],
    de: ['handy', 'telefon', 'smartphone', 'bildschirm', 'reparatur'],
    tr: ['telefon', 'cep telefonu', 'ekran', 'tamir'],
  }),

  // cafe (6..11)
  makeEntry('cafe6', 'cafe', 'g', {
    ar: ['كراميل لاتيه', 'كراميل', 'لاتيه مثلج', 'قهوة مثلجة', 'قهوة باردة', 'آيس لاتيه', 'فرابتشينو', 'سبانش لاتيه'],
    en: ['Caramel latte', 'caramel', 'iced latte', 'iced coffee', 'cold brew', 'frappe', 'frappuccino', 'spanish latte'],
    fr: ['Latte caramel', 'caramel', 'café glacé', 'latte glacé', 'frappé'],
    es: ['Latte de caramelo', 'caramelo', 'café helado', 'café con hielo', 'frappé'],
    de: ['Karamell-Latte', 'karamell', 'eiskaffee', 'eis latte', 'kalter kaffee'],
    tr: ['Karamelli latte', 'karamelli', 'karamel', 'buzlu latte', 'buzlu kahve', 'soğuk kahve'],
  }),
  makeEntry('cafe7', 'cafe', 'b', {
    ar: ['شاي بالنعناع', 'شاي', 'نعناع', 'شاي مغربي', 'كرك', 'أعشاب'],
    en: ['Mint tea', 'tea', 'black tea', 'herbal tea', 'karak', 'chai'],
    fr: ['Thé à la menthe', 'thé', 'the', 'thé noir', 'tisane', 'infusion'],
    es: ['Té de menta', 'té', 'te', 'té negro', 'infusión'],
    de: ['Minztee', 'tee', 'schwarzer tee', 'kräutertee'],
    tr: ['Naneli çay', 'çay', 'siyah çay', 'bitki çayı'],
  }),
  makeEntry('cafe8', 'cafe', 'e', {
    ar: ['سينابون', 'سينامون', 'قرفة', 'رول القرفة', 'لفائف القرفة'],
    en: ['Cinnamon roll', 'cinnamon', 'cinnabon', 'sticky bun'],
    fr: ['Roulé à la cannelle', 'cannelle', 'cinnamon roll', 'brioche'],
    es: ['Rollo de canela', 'canela', 'cinnamon roll'],
    de: ['Zimtschnecke', 'zimt', 'zimtrolle'],
    tr: ['Tarçınlı rulo', 'tarçın', 'tarçınlı çörek'],
  }),
  makeEntry('cafe9', 'cafe', 'f', {
    ar: ['دونات', 'دونتس', 'دونت', 'دوناتس'],
    en: ['Donut', 'donuts', 'doughnut', 'doughnuts'],
    fr: ['Donut', 'donuts', 'beignet', 'beignets'],
    es: ['Dona', 'donas', 'dónut', 'rosquilla'],
    de: ['Donut', 'donuts', 'krapfen', 'berliner'],
    tr: ['Donut', 'donat', 'çörek'],
  }),
  makeEntry('cafe10', 'cafe', 'a', {
    ar: ['تشيزكيك', 'تشيز كيك', 'تشيزكيك فراولة', 'فراولة'],
    en: ['Cheesecake', 'cheese cake', 'strawberry cheesecake', 'strawberry'],
    fr: ['Cheesecake', 'gâteau au fromage', 'fraise'],
    es: ['Tarta de queso', 'cheesecake', 'fresa'],
    de: ['Käsekuchen', 'cheesecake', 'erdbeere', 'erdbeerkuchen'],
    tr: ['Cheesecake', 'çilekli cheesecake', 'çilek', 'çilekli'],
  }),
  makeEntry('cafe11', 'cafe', 'c', {
    ar: ['آيس كريم', 'ايسكريم', 'بوظة', 'جيلاتو', 'مثلجات', 'فستق'],
    en: ['Ice cream', 'gelato', 'pistachio ice cream', 'sundae', 'scoop'],
    fr: ['Glace', 'gelato', 'crème glacée', 'sorbet'],
    es: ['Helado', 'gelato', 'helado de pistacho', 'sorbete'],
    de: ['Eis', 'eiscreme', 'gelato', 'pistazieneis'],
    tr: ['Dondurma', 'fıstıklı dondurma', 'gelato'],
  }),

  // restaurant (6..11)
  makeEntry('restaurant6', 'restaurant', 'f', {
    ar: ['شاورما', 'راب', 'ساندويتش', 'صاروخ', 'تورتيلا', 'دونر'],
    en: ['Shawarma', 'wrap', 'doner', 'gyro', 'sandwich', 'burrito'],
    fr: ['Shawarma', 'chawarma', 'wrap', 'sandwich', 'döner'],
    es: ['Shawarma', 'wrap', 'sándwich', 'bocadillo', 'döner', 'burrito'],
    de: ['Schawarma', 'shawarma', 'wrap', 'döner', 'sandwich'],
    tr: ['Döner', 'dürüm', 'şavurma', 'shawarma', 'sandviç'],
  }),
  makeEntry('restaurant7', 'restaurant', 'e', {
    ar: ['دجاج مقلي', 'بروستد', 'بروست', 'كرسبي', 'أجنحة', 'ناجتس', 'زنجر'],
    en: ['Fried chicken', 'broasted', 'crispy chicken', 'chicken wings', 'wings', 'nuggets', 'tenders'],
    fr: ['Poulet frit', 'ailes de poulet', 'poulet croustillant', 'nuggets'],
    es: ['Pollo frito', 'alitas', 'pollo crujiente', 'nuggets'],
    de: ['Brathähnchen', 'frittiertes hähnchen', 'chicken wings', 'nuggets'],
    tr: ['Kızarmış tavuk', 'çıtır tavuk', 'tavuk kanat', 'kanat'],
  }),
  makeEntry('restaurant8', 'restaurant', 'a', {
    ar: ['سوشي', 'ساشيمي', 'ماكي', 'سلمون', 'سمك'],
    en: ['Sushi', 'sashimi', 'maki', 'nigiri', 'salmon', 'fish'],
    fr: ['Sushi', 'sashimi', 'maki', 'saumon', 'poisson'],
    es: ['Sushi', 'sashimi', 'maki', 'salmón', 'pescado'],
    de: ['Sushi', 'sashimi', 'maki', 'lachs', 'fisch'],
    tr: ['Suşi', 'sushi', 'somon', 'balık'],
  }),
  makeEntry('restaurant9', 'restaurant', 'b', {
    ar: ['سباغيتي', 'باستا', 'معكرونة', 'مكرونة', 'بولونيز', 'لازانيا', 'نودلز'],
    en: ['Spaghetti', 'pasta', 'bolognese', 'macaroni', 'penne', 'lasagna', 'noodles'],
    fr: ['Spaghetti', 'pâtes', 'pates', 'bolognaise', 'lasagnes', 'nouilles'],
    es: ['Espagueti', 'espaguetis', 'pasta', 'macarrones', 'boloñesa', 'lasaña', 'fideos'],
    de: ['Spaghetti', 'pasta', 'nudeln', 'bolognese', 'lasagne'],
    tr: ['Spagetti', 'makarna', 'bolonez', 'lazanya', 'erişte'],
  }),
  makeEntry('restaurant10', 'restaurant', 'c', {
    ar: ['شوربة عدس', 'شوربة', 'عدس', 'حساء', 'شوربه'],
    en: ['Lentil soup', 'soup', 'lentil', 'broth'],
    fr: ['Soupe de lentilles', 'soupe', 'lentilles', 'velouté'],
    es: ['Sopa de lentejas', 'sopa', 'lentejas', 'crema de verduras'],
    de: ['Linsensuppe', 'suppe', 'linsen', 'eintopf'],
    tr: ['Mercimek çorbası', 'çorba', 'çorbası', 'mercimek'],
  }),
  makeEntry('restaurant11', 'restaurant', 'f', {
    ar: ['بطاطس', 'بطاطا', 'بطاطس مقلية', 'بطاطا مقلية', 'فرايز'],
    en: ['Fries', 'french fries', 'potato', 'potatoes', 'wedges', 'chips'],
    fr: ['Frites', 'pommes frites', 'potatoes', 'pommes de terre'],
    es: ['Patatas fritas', 'papas fritas', 'patatas', 'papas'],
    de: ['Pommes', 'pommes frites', 'kartoffeln', 'kartoffel'],
    tr: ['Patates kızartması', 'patates'],
  }),

  // clinic (6..11)
  makeEntry('clinic6', 'clinic', 'c', {
    ar: ['قياس الحرارة', 'حرارة', 'ميزان حرارة', 'حمى', 'سخونة'],
    en: ['Temperature', 'thermometer', 'fever'],
    fr: ['Température', 'thermomètre', 'fièvre'],
    es: ['Temperatura', 'termómetro', 'fiebre'],
    de: ['Temperatur', 'thermometer', 'fieber'],
    tr: ['Ateş ölçümü', 'ateş', 'termometre', 'sıcaklık'],
  }),
  makeEntry('clinic7', 'clinic', 'g', {
    ar: ['تطعيم', 'لقاح', 'حقنة', 'إبرة', 'حقن', 'تطعيمات'],
    en: ['Vaccine', 'vaccination', 'injection', 'syringe', 'shot'],
    fr: ['Vaccin', 'vaccination', 'injection', 'piqûre'],
    es: ['Vacuna', 'vacunación', 'inyección', 'jeringa'],
    de: ['Impfung', 'impfstoff', 'injektion', 'spritze'],
    tr: ['Aşı', 'iğne', 'enjeksiyon'],
  }),
  makeEntry('clinic8', 'clinic', 'f', {
    ar: ['تضميد', 'ضماد', 'جرح', 'جروح', 'غيار', 'غيار جرح', 'شاش', 'إسعاف'],
    en: ['Wound care', 'wound', 'dressing', 'bandage', 'gauze', 'plaster', 'first aid'],
    fr: ['Pansement', 'plaie', 'bandage', 'premiers secours'],
    es: ['Curación', 'herida', 'heridas', 'vendaje', 'venda', 'primeros auxilios'],
    de: ['Verband', 'wunde', 'verbandwechsel', 'pflaster', 'erste hilfe'],
    tr: ['Pansuman', 'yara', 'bandaj', 'ilk yardım'],
  }),
  makeEntry('clinic9', 'clinic', 'd', {
    ar: ['أكسجين', 'قياس الأكسجين', 'تنفس', 'صدر', 'ربو'],
    en: ['Oxygen', 'oximeter', 'spo2', 'breathing', 'asthma'],
    fr: ['Oxygène', 'oxymètre', 'respiration', 'asthme'],
    es: ['Oxígeno', 'oxímetro', 'respiración', 'asma'],
    de: ['Sauerstoff', 'oximeter', 'atmung', 'asthma'],
    tr: ['Oksijen', 'oksimetre', 'solunum', 'astım'],
  }),
  makeEntry('clinic10', 'clinic', 'e', {
    ar: ['مجهر', 'عينة', 'عينات', 'خزعة', 'زراعة', 'أنسجة', 'جلدية'],
    en: ['Microscope', 'sample', 'biopsy', 'culture', 'pathology', 'dermatology'],
    fr: ['Microscope', 'prélèvement', 'biopsie', 'dermatologie'],
    es: ['Microscopio', 'muestra', 'biopsia', 'cultivo', 'dermatología'],
    de: ['Mikroskop', 'probe', 'biopsie', 'dermatologie'],
    tr: ['Mikroskop', 'numune', 'biyopsi', 'dermatoloji'],
  }),
  makeEntry('clinic11', 'clinic', 'b', {
    ar: ['علاج طبيعي', 'تأهيل', 'عظام', 'مفاصل', 'ظهر'],
    en: ['Physiotherapy', 'physio', 'physical therapy', 'rehab', 'joints'],
    fr: ['Kinésithérapie', 'kiné', 'rééducation', 'physiothérapie'],
    es: ['Fisioterapia', 'rehabilitación', 'articulaciones'],
    de: ['Physiotherapie', 'physio', 'krankengymnastik', 'reha'],
    tr: ['Fizik tedavi', 'fizyoterapi', 'rehabilitasyon'],
  }),

  // retail (6..11)
  makeEntry('retail6', 'retail', 'g', {
    ar: ['قميص', 'قمصان', 'ملابس', 'تيشيرت', 'تيشرت', 'بلوزة', 'أزياء'],
    en: ['Shirt', 'shirts', 'clothes', 'clothing', 't-shirt', 'tshirt', 'blouse', 'apparel'],
    fr: ['Chemise', 'chemises', 'vêtements', 't-shirt', 'chemisier'],
    es: ['Camisa', 'camisas', 'ropa', 'camiseta', 'blusa'],
    de: ['Hemd', 'hemden', 'kleidung', 't-shirt', 'bluse'],
    tr: ['Gömlek', 'giyim', 'kıyafet', 'tişört', 'bluz'],
  }),
  makeEntry('retail7', 'retail', 'e', {
    ar: ['نظارة شمسية', 'نظارة', 'نظارات', 'نظارات شمسية'],
    en: ['Sunglasses', 'glasses', 'shades', 'eyewear'],
    fr: ['Lunettes de soleil', 'lunettes'],
    es: ['Gafas de sol', 'gafas', 'lentes'],
    de: ['Sonnenbrille', 'brille'],
    tr: ['Güneş gözlüğü', 'gözlük'],
  }),
  makeEntry('retail8', 'retail', 'b', {
    ar: ['خاتم', 'مجوهرات', 'ذهب', 'ألماس', 'سوار', 'قلادة', 'دبلة'],
    en: ['Ring', 'jewelry', 'jewellery', 'diamond', 'gold', 'necklace', 'bracelet'],
    fr: ['Bague', 'bijoux', 'diamant', 'collier', 'alliance'],
    es: ['Anillo', 'joyería', 'joyas', 'diamante', 'collar', 'pulsera'],
    de: ['Verlobungsring', 'schmuck', 'diamant', 'halskette', 'armband'],
    tr: ['Yüzük', 'mücevher', 'takı', 'pırlanta', 'kolye', 'bilezik'],
  }),
  makeEntry('retail9', 'retail', 'd', {
    ar: ['كاميرا', 'كاميرات', 'تصوير', 'عدسة'],
    en: ['Camera', 'cameras', 'photography', 'lens'],
    fr: ['Appareil photo', 'caméra', 'photographie', 'objectif'],
    es: ['Cámara', 'cámaras', 'fotografía', 'objetivo'],
    de: ['Kamera', 'kameras', 'fotografie', 'objektiv'],
    tr: ['Kamera', 'fotoğraf makinesi', 'fotoğraf', 'lens'],
  }),
  makeEntry('retail10', 'retail', 'a', {
    ar: ['هدية', 'هدايا', 'تغليف', 'تغليف هدايا'],
    en: ['Gift', 'gifts', 'gift box', 'gift wrapping', 'present'],
    fr: ['Cadeau', 'cadeaux', 'coffret cadeau', 'emballage cadeau'],
    es: ['Regalo', 'regalos', 'caja de regalo'],
    de: ['Geschenk', 'geschenke', 'geschenkbox'],
    tr: ['Hediye', 'hediyelik', 'hediye paketi'],
  }),
  makeEntry('retail11', 'retail', 'c', {
    ar: ['باقة ورد', 'ورد', 'ورود', 'زهور', 'زهرة', 'بوكيه'],
    en: ['Rose bouquet', 'flowers', 'flower', 'roses', 'rose', 'bouquet'],
    fr: ['Bouquet de roses', 'fleurs', 'fleur', 'roses', 'bouquet'],
    es: ['Ramo de rosas', 'flores', 'flor', 'rosas', 'ramo'],
    de: ['Rosenstrauß', 'blumen', 'blume', 'rosen', 'blumenstrauß'],
    tr: ['Gül buketi', 'çiçek', 'çiçekler', 'gül', 'buket'],
  }),

  // salon (6..11)
  makeEntry('salon6', 'salon', 'a', {
    ar: ['ماكينة حلاقة', 'ماكينة', 'حلاقة بالماكينة', 'تدريج'],
    en: ['Hair clipper', 'clipper', 'clippers', 'fade', 'buzz cut'],
    fr: ['Tondeuse', 'coupe tondeuse', 'dégradé'],
    es: ['Máquina de cortar', 'maquinilla', 'degradado'],
    de: ['Haarschneider', 'maschinenschnitt', 'haarschneidemaschine'],
    tr: ['Saç makinesi', 'makine', 'sıfır tıraş'],
  }),
  makeEntry('salon7', 'salon', 'e', {
    ar: ['مكياج', 'ميكاب', 'ميك اب', 'تجميل', 'عروس', 'مكياج عروس'],
    en: ['Makeup', 'make up', 'bridal makeup', 'bridal', 'cosmetics', 'eyeshadow'],
    fr: ['Maquillage', 'maquillage mariée', 'cosmétique'],
    es: ['Maquillaje', 'maquillaje de novia', 'cosmética'],
    de: ['Make-up', 'makeup', 'schminken', 'brautmakeup', 'kosmetik'],
    tr: ['Makyaj', 'gelin makyajı', 'kozmetik'],
  }),
  makeEntry('salon8', 'salon', 'b', {
    ar: ['أحمر شفاه', 'روج', 'شفاه', 'حمرة'],
    en: ['Lipstick', 'lipsticks', 'lips', 'lip gloss'],
    fr: ['Rouge à lèvres', 'lèvres', 'gloss'],
    es: ['Pintalabios', 'labial', 'labios'],
    de: ['Lippenstift', 'lippen', 'lipgloss'],
    tr: ['Ruj', 'dudak'],
  }),
  makeEntry('salon9', 'salon', 'f', {
    ar: ['شامبو', 'غسيل شعر', 'غسيل', 'بلسم', 'حمام زيت'],
    en: ['Shampoo', 'hair wash', 'wash', 'conditioner', 'hair treatment'],
    fr: ['Shampoing', 'shampooing', 'lavage', 'après-shampoing'],
    es: ['Champú', 'lavado', 'acondicionador'],
    de: ['Shampoo', 'haarwäsche', 'waschen', 'spülung'],
    tr: ['Şampuan', 'saç yıkama', 'yıkama'],
  }),
  makeEntry('salon10', 'salon', 'g', {
    ar: ['مساج', 'تدليك', 'سبا', 'مساج بالأحجار', 'استرخاء'],
    en: ['Massage', 'spa', 'hot stone', 'relaxation'],
    fr: ['Massage', 'spa', 'pierres chaudes', 'relaxation'],
    es: ['Masaje', 'spa', 'piedras calientes', 'relajación'],
    de: ['Massage', 'spa', 'hot stone', 'entspannung'],
    tr: ['Masaj', 'spa', 'sıcak taş'],
  }),
  makeEntry('salon11', 'salon', 'c', {
    ar: ['تمشيط الشعر', 'ضفيرة', 'ضفائر', 'جديلة', 'كيراتين', 'صبغة', 'صبغة شعر'],
    en: ['Hair brushing', 'braid', 'braids', 'keratin', 'hair color', 'hair colour', 'highlights'],
    fr: ['Tresses', 'tresse', 'kératine', 'coloration', 'mèches'],
    es: ['Trenzas', 'trenza', 'queratina', 'tinte', 'mechas'],
    de: ['Zöpfe', 'zopf', 'flechten', 'keratin', 'färben', 'strähnen'],
    tr: ['Saç örgüsü', 'örgü', 'keratin', 'saç boyası', 'boya'],
  }),

  // office (6..11)
  makeEntry('office6', 'office', 'g', {
    ar: ['شهادة', 'شهادات', 'دبلوم', 'تخرج', 'إفادة'],
    en: ['Certificate', 'certificates', 'diploma', 'graduation', 'degree'],
    fr: ['Diplôme', 'attestation', 'certificat'],
    es: ['Certificado', 'diploma', 'título'],
    de: ['Zertifikat', 'urkunde', 'diplom', 'zeugnis'],
    tr: ['Sertifika', 'diploma', 'belgelendirme'],
  }),
  makeEntry('office7', 'office', 'c', {
    ar: ['استقبال', 'استعلامات', 'خدمة العملاء', 'حجز', 'استفسار'],
    en: ['Reception', 'front desk', 'customer service', 'inquiry', 'booking'],
    fr: ['Réception', 'accueil', 'service client', 'renseignement'],
    es: ['Recepción', 'atención al cliente', 'información', 'reserva'],
    de: ['Rezeption', 'empfang', 'kundenservice', 'auskunft'],
    tr: ['Resepsiyon', 'danışma', 'müşteri hizmetleri', 'rezervasyon'],
  }),
  makeEntry('office8', 'office', 'e', {
    ar: ['محكمة', 'محامي', 'محاماة', 'قضية', 'قانوني', 'استشارة قانونية'],
    en: ['Legal advice', 'legal', 'lawyer', 'court', 'attorney', 'law'],
    fr: ['Avocat', 'juridique', 'tribunal', 'conseil juridique'],
    es: ['Abogado', 'asesoría legal', 'juzgado', 'tribunal', 'jurídico'],
    de: ['Rechtsberatung', 'anwalt', 'gericht', 'rechtsanwalt'],
    tr: ['Hukuk', 'avukat', 'mahkeme', 'dava'],
  }),
  makeEntry('office9', 'office', 'b', {
    ar: ['بريد', 'رسالة', 'رسائل', 'ظرف', 'طرد', 'مراسلات'],
    en: ['Mail', 'letter', 'envelope', 'post', 'parcel'],
    fr: ['Courrier', 'lettre', 'enveloppe', 'colis'],
    es: ['Correo', 'carta', 'sobre', 'paquete'],
    de: ['Post', 'brief', 'umschlag', 'paket'],
    tr: ['Posta', 'mektup', 'zarf', 'kargo'],
  }),
  makeEntry('office10', 'office', 'd', {
    ar: ['أعمال', 'استثمار', 'وظيفة', 'توظيف', 'مقابلة', 'تأمين'],
    en: ['Business', 'investment', 'job', 'interview', 'insurance', 'consulting'],
    fr: ['Affaires', 'investissement', 'emploi', 'entretien', 'assurance'],
    es: ['Negocios', 'inversión', 'empleo', 'entrevista', 'seguro'],
    de: ['Geschäft', 'investition', 'bewerbung', 'versicherung'],
    tr: ['İş görüşmesi', 'yatırım', 'mülakat', 'sigorta'],
  }),
  makeEntry('office11', 'office', 'f', {
    ar: ['عقار', 'عقارات', 'بيت', 'منزل', 'شقة', 'إيجار', 'رهن'],
    en: ['Real estate', 'property', 'house', 'home', 'apartment', 'rent', 'mortgage'],
    fr: ['Immobilier', 'maison', 'appartement', 'loyer', 'logement'],
    es: ['Inmobiliaria', 'propiedad', 'casa', 'vivienda', 'alquiler', 'hipoteca'],
    de: ['Immobilie', 'immobilien', 'haus', 'wohnung', 'miete'],
    tr: ['Emlak', 'ev', 'konut', 'daire', 'kira', 'tapu'],
  }),
];

/** Six abstract textures for "no store" mode, identical to ABS in docs/app-redesign/full-source/core.js. */
export const ABSTRACT_TEXTURES: readonly AbstractTextureEntry[] = [
  { index: 0, colorKey: 'b', id: 'office4', texture: `${LIB_BASE}/m_office4.webp` },
  { index: 1, colorKey: 'e', id: 'retail2', texture: `${LIB_BASE}/m_retail2.webp` },
  { index: 2, colorKey: 'a', id: 'clinic2', texture: `${LIB_BASE}/m_clinic2.webp` },
  { index: 3, colorKey: 'd', id: 'clinic5', texture: `${LIB_BASE}/m_clinic5.webp` },
  { index: 4, colorKey: 'c', id: 'salon0', texture: `${LIB_BASE}/m_salon0.webp` },
  { index: 5, colorKey: 'f', id: 'salon4', texture: `${LIB_BASE}/m_salon4.webp` },
];

export function specialtyToLibraryBusiness(specialty: string | null | undefined): LibraryBusiness {
  const canonical: CanonicalSpecialty = normalizeStoreSpecialty(specialty);
  switch (canonical) {
    case 'cafe_bakery':
      return 'cafe';
    case 'restaurant_dining':
      return 'restaurant';
    case 'clinic_pharmacy':
      return 'clinic';
    case 'barber_salon':
      return 'salon';
    case 'bank_service':
      return 'office';
    case 'retail_general':
      return 'retail';
  }
}

export function getLibraryEntriesByBusiness(specialty: string | null | undefined): LibraryEntry[] {
  const business = specialtyToLibraryBusiness(specialty);
  return LIBRARY_ENTRIES.filter((entry) => entry.business === business);
}

/**
 * Normalizes Arabic & Latin text for forgiving keyword matching:
 * - Strips Arabic diacritics/harakat and tatweel
 * - Folds alef forms (أ إ آ ٱ -> ا), taa marbuta (ة -> ه), alef maqsura (ى -> ي)
 * - Strips Latin combining marks and lowercases
 * - Removes leading "ال" definite article on Arabic tokens
 */
export function normalizeLookText(input: string): string {
  const stripped = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A');

  const tokens = stripped
    .split(/[^a-z0-9\u0600-\u06FF]+/i)
    .map((tok) => tok.trim())
    .filter(Boolean)
    .map((tok) => (tok.length > 3 && tok.startsWith('\u0627\u0644') ? tok.slice(2) : tok));

  return tokens.join(' ');
}

function stableHash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function entryToResolved(
  entry: LibraryEntry,
  matchedBy: 'keyword' | 'fallback',
): ResolvedLook {
  return {
    kind: 'library',
    id: entry.id,
    business: entry.business,
    colorKey: entry.colorKey,
    colors: LIBRARY_COLORS[entry.colorKey],
    cutout: entry.cutout,
    texture: entry.texture,
    matchedBy,
  };
}

function isArabicToken(token: string): boolean {
  return /[\u0600-\u06FF]/.test(token);
}

function stemArabicToken(token: string): string {
  if (!isArabicToken(token) || token.length < 4) return token;
  for (const suffix of ['ات', 'ين', 'ون', 'ان', 'يه', 'ه']) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 3) {
      return token.slice(0, -suffix.length);
    }
  }
  return token;
}

function containsWholePhrase(normName: string, kw: string): boolean {
  return ` ${normName} `.includes(` ${kw} `);
}

function scoreEntry(
  normName: string,
  nameTokens: readonly string[],
  entry: LibraryEntry,
  isOwnBusiness: boolean,
): number {
  let best = 0;

  for (const [locale, list] of Object.entries(entry.keywords)) {
    const isGerman = locale === 'de';
    for (const raw of list) {
      const kw = normalizeLookText(raw);
      if (!kw) continue;
      const kwTokens = kw.split(' ');
      const isPhrase = kwTokens.length > 1;

      if (normName === kw) {
        best = Math.max(best, (isOwnBusiness ? 400 : 180) + kw.length);
        continue;
      }

      if (isPhrase && containsWholePhrase(normName, kw)) {
        best = Math.max(best, (isOwnBusiness ? 360 : 160) + kw.length);
        continue;
      }

      if (!isPhrase && nameTokens.includes(kw)) {
        best = Math.max(best, (isOwnBusiness ? 320 : 140) + kw.length);
        continue;
      }

      // Cross-business matches are strictly limited to exact whole words / whole phrases.
      if (!isOwnBusiness || isPhrase) {
        continue;
      }

      // Own business only: Arabic inflection stem match (min stem length 3)
      if (isArabicToken(kw) && kw.length >= 3) {
        const kwStem = stemArabicToken(kw);
        if (
          nameTokens.some(
            (tok) => isArabicToken(tok) && tok.length >= 3 && stemArabicToken(tok) === kwStem,
          )
        ) {
          best = Math.max(best, 290 + kwStem.length);
          continue;
        }
      }

      // Own business only: word-start prefix match (>= 4 chars) for inflected languages
      if (kw.length >= 4) {
        if (nameTokens.some((tok) => tok.length >= 4 && (tok.startsWith(kw) || kw.startsWith(tok)))) {
          best = Math.max(best, 250 + Math.min(kw.length, 16));
          continue;
        }
      }

      // Own business only: German compound suffix match (>= 4 chars, e.g. Zahnreinigung / Schokoladenkuchen)
      if (isGerman && kw.length >= 4) {
        if (nameTokens.some((tok) => tok.length > kw.length && tok.endsWith(kw))) {
          best = Math.max(best, 230 + kw.length);
        }
      }
    }
  }

  return best;
}

export function matchLibraryByName(
  name: string | null | undefined,
  preferredBusiness?: LibraryBusiness,
): LibraryEntry | null {
  if (!name) return null;
  const normName = normalizeLookText(name);
  if (!normName) return null;
  const nameTokens = normName.split(' ');

  let bestOwn: { entry: LibraryEntry; score: number } | null = null;
  let bestCross: { entry: LibraryEntry; score: number } | null = null;

  for (const entry of LIBRARY_ENTRIES) {
    const isOwn = Boolean(preferredBusiness && entry.business === preferredBusiness);
    const score = scoreEntry(normName, nameTokens, entry, isOwn);
    if (score === 0) continue;

    if (isOwn) {
      if (!bestOwn || score > bestOwn.score) {
        bestOwn = { entry, score };
      }
    } else if (!bestCross || score > bestCross.score) {
      bestCross = { entry, score };
    }
  }

  return bestOwn?.entry ?? bestCross?.entry ?? null;
}

export function getAbstractLook(ticketSeq?: number | null): ResolvedLook {
  const index =
    typeof ticketSeq === 'number' && Number.isFinite(ticketSeq)
      ? Math.abs(Math.trunc(ticketSeq)) % ABSTRACT_TEXTURES.length
      : 4;
  const abs = ABSTRACT_TEXTURES[index] ?? ABSTRACT_TEXTURES[4]!;
  return {
    kind: 'abstract',
    id: abs.id,
    business: null,
    colorKey: abs.colorKey,
    colors: LIBRARY_COLORS[abs.colorKey],
    cutout: null,
    texture: abs.texture,
    matchedBy: 'abstract',
  };
}

export const ITEM_LOOK_STORAGE_KEY = 'qalart.v3.itemLooks.v1';

let storedLooksRaw: string | null = null;
let storedLooks: Record<string, { libId?: string; colorKey?: LibraryColorKey }> = {};

/** Picture and colour the owner picked for an item; kept on this device. */
function storedLookFor(itemId: string | null | undefined) {
  if (!itemId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ITEM_LOOK_STORAGE_KEY);
    if (raw !== storedLooksRaw) {
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      storedLooks = parsed && typeof parsed === 'object' ? (parsed as typeof storedLooks) : {};
      storedLooksRaw = raw;
    }
  } catch {
    return null;
  }
  return storedLooks[itemId] ?? null;
}

/** The look of an item everywhere it is shown, including what the owner picked for it. */
export function lookForItem(
  item: LookItemInput | null | undefined,
  specialty: string | null | undefined,
): ResolvedLook {
  const base = lookForItemByData(item, specialty);
  // What was saved with the item wins; the note on this device is only for items saved before that.
  if (parseItemLookKey(item?.foodArt)) return base;
  const picked = storedLookFor(item?.id);
  if (!picked) return base;
  const entry =
    base.kind === 'uploaded' ? undefined : LIBRARY_ENTRIES.find((e) => e.id === picked.libId);
  const look = entry ? entryToResolved(entry, 'keyword') : base;
  const colorKey = picked.colorKey ?? look.colorKey;
  return { ...look, colorKey, colors: LIBRARY_COLORS[colorKey] };
}

/** The look from the item's own data only (uploaded picture, name, then a stable pick). */
export function lookForItemByData(
  item: LookItemInput | null | undefined,
  specialty: string | null | undefined,
): ResolvedLook {
  const business = specialtyToLibraryBusiness(specialty);
  // A product without a match keeps its picture when the library grows: the pick is from the first six.
  const businessEntries = LIBRARY_ENTRIES.filter((entry) => entry.business === business).slice(0, 6);
  const fallbackSeed = item?.id || item?.name || business;
  const fallbackEntry = businessEntries[stableHash(fallbackSeed) % businessEntries.length] ?? LIBRARY_ENTRIES[0]!;

  const key = parseItemLookKey(item?.foodArt);
  const withColor = (look: ResolvedLook): ResolvedLook =>
    key?.colorKey ? { ...look, colorKey: key.colorKey, colors: LIBRARY_COLORS[key.colorKey] } : look;

  const safeUrl = resolveSafeImageUrl(item?.imagePath);
  if (safeUrl) {
    return withColor({
      kind: 'uploaded',
      id: item?.id || safeUrl,
      business,
      colorKey: fallbackEntry.colorKey,
      colors: LIBRARY_COLORS[fallbackEntry.colorKey],
      cutout: safeUrl,
      texture: fallbackEntry.texture,
      matchedBy: 'uploaded',
      framed: !key?.prepared,
    });
  }

  const chosen = key?.libId ? LIBRARY_ENTRIES.find((entry) => entry.id === key.libId) : undefined;
  if (chosen) return withColor(entryToResolved(chosen, 'keyword'));

  const matched = matchLibraryByName(item?.name, business);
  if (matched) {
    return withColor(entryToResolved(matched, 'keyword'));
  }

  return withColor(entryToResolved(fallbackEntry, 'fallback'));
}

export function lookForTicket(
  ticket: LookTicketInput | null | undefined,
  items: readonly LookItemInput[],
  specialty: string | null | undefined,
  options?: { standard?: boolean },
): ResolvedLook {
  if (options?.standard) {
    return getAbstractLook(ticket?.ticketSeq);
  }

  const business = specialtyToLibraryBusiness(specialty);
  const businessEntries = LIBRARY_ENTRIES.filter((entry) => entry.business === business);

  const firstLine = ticket?.orderItems?.[0];
  if (firstLine) {
    const matchedItem = firstLine.itemId
      ? items.find((item) => item.id === firstLine.itemId)
      : undefined;
    return lookForItem(matchedItem ?? {
      id: firstLine.itemId ?? ticket?.id,
      name: firstLine.name,
      imagePath: firstLine.imagePath,
      foodArt: firstLine.foodArt,
    }, specialty);
  }

  if (ticket?.subQueueId) {
    const digit = ticket.subQueueId.match(/(\d+)$/)?.[1];
    if (digit !== undefined) {
      const idx = (Number.parseInt(digit, 10) + 3) % businessEntries.length;
      const entry = businessEntries[idx];
      if (entry) return entryToResolved(entry, 'fallback');
    }
  }

  if (typeof ticket?.ticketSeq === 'number' && Number.isFinite(ticket.ticketSeq)) {
    const idx = Math.abs(Math.trunc(ticket.ticketSeq)) % businessEntries.length;
    const entry = businessEntries[idx];
    if (entry) return entryToResolved(entry, 'fallback');
  }

  const fallback = businessEntries[0] ?? LIBRARY_ENTRIES[0]!;
  return entryToResolved(fallback, 'fallback');
}

const LIBRARY_COLOR_KEYS: readonly LibraryColorKey[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

function bandLookForItem(
  item: LookItemInput,
  specialty: string | null | undefined,
): BandLook {
  const look = lookForItem(item, specialty);
  if (look.kind !== 'uploaded') return { ...look };
  const fallback = lookForItem({ ...item, imagePath: null }, specialty).cutout;
  return fallback ? { ...look, fallbackSrc: fallback } : { ...look };
}

function alternateBandColor(
  previousColor: LibraryColorKey,
  previousTexture: string | null,
  tradeEntries: readonly LibraryEntry[],
  offset: number,
): { colorKey: LibraryColorKey; texture: string } {
  const seen = new Set<string>();
  const entries: LibraryEntry[] = [];
  for (const entry of [...tradeEntries, ...LIBRARY_ENTRIES]) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
  }
  const scan = (test: (entry: LibraryEntry) => boolean) => {
    for (let k = 0; k < entries.length; k += 1) {
      const entry = entries[(offset + k) % entries.length]!;
      if (test(entry)) return entry;
    }
    return null;
  };
  const pick =
    scan((e) => e.colorKey !== previousColor && e.texture !== previousTexture) ??
    scan((e) => e.colorKey !== previousColor) ??
    scan((e) => e.texture !== previousTexture) ??
    entries[0];
  if (pick) return { colorKey: pick.colorKey, texture: pick.texture };
  const colorKey =
    LIBRARY_COLOR_KEYS.find((key) => key !== previousColor) ?? previousColor;
  return { colorKey, texture: previousTexture ?? '' };
}

/**
 * Looks for a row of full-width bands: each band takes a different product of the shop in
 * the same order (pictures without background first), then unused library pictures of the
 * same trade, and only then repeats. Touching bands never share a colour.
 */
export function looksForBands(
  keys: readonly string[],
  items: readonly BandCatalogItem[] | null | undefined,
  specialty: string | null | undefined,
): BandLook[] {
  const tradeEntries = getLibraryEntriesByBusiness(specialty);
  const pool = tradeEntries.length > 0 ? tradeEntries : [...LIBRARY_ENTRIES];

  const products = (items ?? [])
    .filter((item) => item && item.isAvailable !== false)
    .map((item) => ({ item, sortOrder: item.sortOrder ?? 0 }))
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      const ida = String(a.item.id ?? '');
      const idb = String(b.item.id ?? '');
      return ida < idb ? -1 : ida > idb ? 1 : 0;
    })
    .map(({ item }) => bandLookForItem(item, specialty));
  const ordered = [
    ...products.filter((look) => look.framed !== true),
    ...products.filter((look) => look.framed === true),
  ];

  const usedProducts = new Set<number>();
  const usedLibrary = new Set<string>();
  const looks: BandLook[] = [];
  let previousColor: LibraryColorKey | null = null;
  let previousTexture: string | null = null;
  let libraryCursor = 0;

  for (let index = 0; index < keys.length; index += 1) {
    let shot: BandLook | null = null;
    if (ordered.length > 0) {
      let pickIndex = -1;
      for (let p = 0; p < ordered.length; p += 1) {
        if (usedProducts.has(p)) continue;
        if (ordered[p]!.colorKey !== previousColor) {
          pickIndex = p;
          break;
        }
      }
      if (pickIndex === -1) {
        for (let p = 0; p < ordered.length; p += 1) {
          if (!usedProducts.has(p)) {
            pickIndex = p;
            break;
          }
        }
      }
      if (pickIndex !== -1) {
        usedProducts.add(pickIndex);
        shot = { ...ordered[pickIndex]! };
        if (shot.kind === 'library') usedLibrary.add(shot.id);
      }
    }

    if (!shot) {
      const unused = pool.filter((entry) => !usedLibrary.has(entry.id));
      const withNewColor = unused.filter((entry) => entry.colorKey !== previousColor);
      let entry = withNewColor[0] ?? unused[0];
      if (!entry) {
        for (let k = 0; k < pool.length; k += 1) {
          const candidate = pool[(libraryCursor + k) % pool.length]!;
          if (
            candidate.colorKey !== previousColor &&
            candidate.texture !== previousTexture
          ) {
            entry = candidate;
            libraryCursor = (libraryCursor + k + 1) % pool.length;
            break;
          }
        }
        if (!entry) {
          for (let k = 0; k < pool.length; k += 1) {
            const candidate = pool[(libraryCursor + k) % pool.length]!;
            if (candidate.colorKey !== previousColor) {
              entry = candidate;
              libraryCursor = (libraryCursor + k + 1) % pool.length;
              break;
            }
          }
        }
        entry ??= pool[libraryCursor % pool.length]!;
      } else {
        libraryCursor = (pool.indexOf(entry) + 1) % pool.length;
      }
      usedLibrary.add(entry.id);
      shot = { ...entryToResolved(entry, 'fallback') };
    }

    if (previousColor !== null && shot.colorKey === previousColor) {
      const alt = alternateBandColor(previousColor, previousTexture, tradeEntries, index);
      shot = {
        ...shot,
        colorKey: alt.colorKey,
        colors: LIBRARY_COLORS[alt.colorKey],
        texture: alt.texture,
      };
    }

    previousColor = shot.colorKey;
    previousTexture = shot.texture;
    looks.push(shot);
  }

  return looks;
}
