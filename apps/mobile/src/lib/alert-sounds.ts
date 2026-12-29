import type { LocaleCode } from '@qalart/shared';

export const ALERT_SOUND_IDS = [
  'qalart_sound_01_brass_bell',
  'qalart_sound_02_crystal_chime',
  'qalart_sound_03_marimba_ding',
  'qalart_sound_04_harp_sparkle',
  'qalart_sound_05_piano_chime',
  'qalart_sound_06_silver_bell',
  'qalart_sound_07_kalimba_rise',
  'qalart_sound_08_singing_bowl',
  'qalart_sound_09_vibraphone_ping',
  'qalart_sound_10_festive_handbell',
] as const;

export type AlertSoundId = (typeof ALERT_SOUND_IDS)[number];

export const DEFAULT_ALERT_SOUND_ID: AlertSoundId = 'qalart_sound_01_brass_bell';

export interface AlertSoundOption {
  id: AlertSoundId;
  index: number;
  assetPath: string;
  name: Record<LocaleCode, string>;
  desc: Record<LocaleCode, string>;
}

const ALERT_SOUND_ID_SET: ReadonlySet<string> = new Set(ALERT_SOUND_IDS);

export function isValidAlertSoundId(raw: unknown): raw is AlertSoundId {
  return typeof raw === 'string' && ALERT_SOUND_ID_SET.has(raw);
}

export const ALERT_SOUNDS: readonly AlertSoundOption[] = [
  {
    id: 'qalart_sound_01_brass_bell',
    index: 1,
    assetPath: '/assets/sounds/qalart_sound_01_brass_bell.mp3',
    name: {
      en: 'Brass Counter Bell',
      ar: 'جرس الكاونتر النحاسي',
      fr: 'Sonnette en laiton',
      es: 'Campana de latón',
      de: 'Messing-Thekenglocke',
      tr: 'Pirinç Banko Zili',
    },
    desc: {
      en: 'Classic warm café counter ding',
      ar: 'رنة كاونتر مقهى دافئة وكلاسيكية',
      fr: 'Tintement chaleureux de comptoir',
      es: 'Toque cálido clásico de mostrador',
      de: 'Klassischer warmer Thekenklang',
      tr: 'Klasik sıcak kafe banko sesi',
    },
  },
  {
    id: 'qalart_sound_02_crystal_chime',
    index: 2,
    assetPath: '/assets/sounds/qalart_sound_02_crystal_chime.mp3',
    name: {
      en: 'Crystal Glass Chime',
      ar: 'نغمة الكريستال الزجاجي',
      fr: 'Carillon cristal',
      es: 'Campanilla de cristal',
      de: 'Kristallglas-Klang',
      tr: 'Kristal Cam Çanı',
    },
    desc: {
      en: 'Sparkling pure double glass chime',
      ar: 'رنة مزدوجة صافية ومشرقة',
      fr: 'Double tintement cristallin',
      es: 'Doble tono cristalino brillante',
      de: 'Klares doppeltes Glasklingen',
      tr: 'Parlak ve berrak ikili çan',
    },
  },
  {
    id: 'qalart_sound_03_marimba_ding',
    index: 3,
    assetPath: '/assets/sounds/qalart_sound_03_marimba_ding.mp3',
    name: {
      en: 'Wooden Marimba Ding',
      ar: 'نغمة الماريمبا الخشبية',
      fr: 'Marimba en bois',
      es: 'Marimba de madera',
      de: 'Holz-Marimba',
      tr: 'Ahşap Marimba',
    },
    desc: {
      en: 'Soft rising two-note wooden chime',
      ar: 'نغمتان خشبيتان دافئتان صاعدتان',
      fr: 'Deux notes boisées douces',
      es: 'Dos notas cálidas de madera',
      de: 'Sanfter zweistufiger Holzton',
      tr: 'Yumuşak yükselen ahşap iki nota',
    },
  },
  {
    id: 'qalart_sound_04_harp_sparkle',
    index: 4,
    assetPath: '/assets/sounds/qalart_sound_04_harp_sparkle.mp3',
    name: {
      en: 'Acoustic Harp Sparkle',
      ar: 'بريق القيثارة الصوتية',
      fr: 'Harpe acoustique',
      es: 'Arpa acústica',
      de: 'Akustikharfe',
      tr: 'Akustik Arp',
    },
    desc: {
      en: 'Gentle four-note ascending harp',
      ar: 'أربع نغمات قيثارة لطيفة ومتصاعدة',
      fr: 'Arpège ascendant de quatre notes',
      es: 'Arpegio suave de cuatro notas',
      de: 'Sanfte aufsteigende Harfenfolge',
      tr: 'Zarif dört notalı arp tınısı',
    },
  },
  {
    id: 'qalart_sound_05_piano_chime',
    index: 5,
    assetPath: '/assets/sounds/qalart_sound_05_piano_chime.mp3',
    name: {
      en: 'Warm Piano Chime',
      ar: 'نغمة البيانو الدافئة',
      fr: 'Piano chaleureux',
      es: 'Piano cálido',
      de: 'Warmer Klavierklang',
      tr: 'Sıcak Piyano Sesi',
    },
    desc: {
      en: 'Calm two-note grand piano chord',
      ar: 'وتر بيانو هادئ ومتناغم',
      fr: 'Accord doux de piano à queue',
      es: 'Acorde sereno de piano de cola',
      de: 'Ruhiger Flügel-Zweiklang',
      tr: 'Sakin iki notalı piyano akoru',
    },
  },
  {
    id: 'qalart_sound_06_silver_bell',
    index: 6,
    assetPath: '/assets/sounds/qalart_sound_06_silver_bell.mp3',
    name: {
      en: 'Bright Sparkle Bell',
      ar: 'الجرس الفضي المشرق',
      fr: 'Clochette argentée',
      es: 'Campana plateada',
      de: 'Helle Silberglocke',
      tr: 'Parlak Gümüş Zil',
    },
    desc: {
      en: 'Crisp silver double service ring',
      ar: 'رنة فضية مزدوجة واضحة وسريعة',
      fr: 'Double sonnette argentée vive',
      es: 'Doble timbre plateado nítido',
      de: 'Frischer silberner Doppelton',
      tr: 'Keskin ve parlak gümüş çift zil',
    },
  },
  {
    id: 'qalart_sound_07_kalimba_rise',
    index: 7,
    assetPath: '/assets/sounds/qalart_sound_07_kalimba_rise.mp3',
    name: {
      en: 'Kalimba Three-Note',
      ar: 'كاليمبا ثلاثية النغمات',
      fr: 'Kalimba trois notes',
      es: 'Kalimba de tres notas',
      de: 'Kalimba Dreiklang',
      tr: 'Üç Notalı Kalimba',
    },
    desc: {
      en: 'Airy wooden thumb-piano melody',
      ar: 'لحن كاليمبا لطيف وخفيف على الأذن',
      fr: 'Mélodie légère au kalimba',
      es: 'Melodía ligera de kalimba',
      de: 'Luftige Daumenklavier-Melodie',
      tr: 'Hafif ve hoş kalimba ezgisi',
    },
  },
  {
    id: 'qalart_sound_08_singing_bowl',
    index: 8,
    assetPath: '/assets/sounds/qalart_sound_08_singing_bowl.mp3',
    name: {
      en: 'Singing Bowl Harmonic',
      ar: 'وعاء الرنين الهادئ',
      fr: 'Bol chantant',
      es: 'Cuenco tibetano',
      de: 'Klangschale',
      tr: 'Tibet Çanağı',
    },
    desc: {
      en: 'Deep calm resonant harmonic tone',
      ar: 'رنين عميق وهادئ بامتداد ناعم',
      fr: 'Résonance harmonique apaisante',
      es: 'Tono armónico profundo y calmo',
      de: 'Tiefer, ruhiger Obertonklang',
      tr: 'Derin ve dingin armonik tını',
    },
  },
  {
    id: 'qalart_sound_09_vibraphone_ping',
    index: 9,
    assetPath: '/assets/sounds/qalart_sound_09_vibraphone_ping.mp3',
    name: {
      en: 'Bistro Vibraphone Ping',
      ar: 'رنة الفيبرافون الراقية',
      fr: 'Vibraphone bistrot',
      es: 'Vibráfono bistró',
      de: 'Bistro-Vibraphon',
      tr: 'Bistro Vibrafon',
    },
    desc: {
      en: 'Cozy shimmering vibraphone chord',
      ar: 'وتر فيبرافون متلألئ وأنيق',
      fr: 'Accord feutré de vibraphone',
      es: 'Acorde cálido de vibráfono',
      de: 'Weicher schimmernder Vibraphonklang',
      tr: 'Sıcak ve ışıltılı vibrafon akoru',
    },
  },
  {
    id: 'qalart_sound_10_festive_handbell',
    index: 10,
    assetPath: '/assets/sounds/qalart_sound_10_festive_handbell.mp3',
    name: {
      en: 'Festive Handbell Double',
      ar: 'جرس اليد المبهج',
      fr: 'Cloche à main festive',
      es: 'Campana manual alegre',
      de: 'Festliche Handglocke',
      tr: 'Neşeli El Zili',
    },
    desc: {
      en: 'Cheerful bright golden double ring',
      ar: 'رنة ذهبية مزدوجة مبهجة وواضحة',
      fr: 'Double sonnerie dorée joyeuse',
      es: 'Doble repique dorado alegre',
      de: 'Fröhlicher goldener Doppelklang',
      tr: 'Neşeli altın çift zil sesi',
    },
  },
];

export function getAlertSoundById(id?: string | null): AlertSoundOption {
  if (id) {
    const found = ALERT_SOUNDS.find((s) => s.id === id);
    if (found) return found;
  }
  return ALERT_SOUNDS[0]!;
}
