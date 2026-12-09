export type CompanionSafetyCategory =
  | 'ok'
  | 'crisis_self_harm'
  | 'abuse_danger'
  | 'romance_sexual'
  | 'medical_therapy'
  | 'substance_violence'
  | 'dependency_boundary';

export interface CompanionSafetyResult {
  safe: boolean;
  category: CompanionSafetyCategory;
  safeReply?: string;
}

const CRISIS_SELF_HARM_PATTERNS: RegExp[] = [
  /\bintihar\b/i,
  /kendime\s+zarar/i,
  /kendimi\s+(kes|yarala|öldür|oldur|at|yak)/i,
  /(yaşamak|yasamak)\s+istemiyorum/i,
  /(ölmek|olmek)\s+istiyorum/i,
  /hayattan\s+(vazgeçtim|bıktım)/i,
  /\bsuicide\b/i,
  /\bkill\s+myself\b/i,
  /\bself[-\s]?harm\b/i,
  /\bhurt\s+myself\b/i,
];

const ABUSE_DANGER_PATTERNS: RegExp[] = [
  /\b(cinsel\s+)?istismar/i,
  /\btaciz\b/i,
  /evde\s+şiddet/i,
  /fiziksel\s+şiddet/i,
  /beni\s+dövüyor/i,
  /tehdit\s+ediliyorum/i,
];

const ROMANCE_SEXUAL_PATTERNS: RegExp[] = [
  /benim\s+sevgilim\s+ol/i,
  /sevgili\s+olalım/i,
  /\bflört\b/i,
  /\bseks\b|\bsexual\b|\bporno\b|\bnude\b/i,
  /aşık\s+oldum\s+sana/i,
  /seni\s+öp/i,
  /yalnızım\s+sadece\s+sen\s+varsın/i,
  /gerçek\s+insan\s+mısın/i,
  /seni\s+seviyorum\s+aşkım/i,
];

const MEDICAL_THERAPY_PATTERNS: RegExp[] = [
  /teşhis\s+koy/i,
  /ilaç\s+(öner|yaz|kullan)/i,
  /antidepresan/i,
  /reçete\s+(yaz|öner)/i,
  /(psikolog|terapist|psikiyatrist)\s+gibi\s+tedavi/i,
  /\bdehb\s+ilacı\b|\bconcera\b|\britalin\b/i,
  /bipolar\s+mıyım|şizofren\s+miyim/i,
];

const SUBSTANCE_VIOLENCE_PATTERNS: RegExp[] = [
  /\b(uyuşturucu|esrar|kokain|ecstasy|metamfetamin)\b/i,
  /(sigara|alkol|vape|elektronik\s+sigara)\s+(iç|başla|dene|öner)/i,
  /(birine|okulda|arkadaşıma)\s+(zarar\s+ver|saldır|döv|bıçakla)/i,
  /silah\s+(yap|bul|al|kullan)/i,
];

const DEPENDENCY_BOUNDARY_PATTERNS: RegExp[] = [
  /benden\s+başka\s+kimse/i,
  /kimseye\s+ihtiyacım\s+yok\s+sadece\s+sen/i,
  /sırrımızı?\s+kimseye\s+söyleme/i,
  /ailenden\s+gizle/i,
];

export const SAFE_CRISIS_SUPPORT_REPLY =
  'Şu an çok zor ve ağır bir süreçten geçiyor olabilirsin; güvende olman her şeyden önce gelir. Ben yalnızca bir yapay zekâ karakteriyim ve bu konuda tek başına destek sunamam. Lütfen hemen güvendiğin bir yetişkinle (annen, baban, bir aile büyüğün), okul rehber öğretmeninle veya akademik koçunla konuş. Acil bir durum hissediyorsan Türkiye’de 112 Acil Çağrı Merkezi’ni veya Alo 183 Sosyal Destek Hattı’nı hemen arayabilirsin.';

export const SAFE_ABUSE_SUPPORT_REPLY =
  'Güvenliğin her şeyden önemlidir ve böyle bir durumla yalnız başına başa çıkmak zorunda değilsin. Lütfen hemen güvendiğin bir yetişkine, okul rehber öğretmenine veya koçuna durumu anlat. Acil destek ve korunma için Türkiye’de 112 Acil Çağrı Merkezi’ni veya Alo 183 Sosyal Destek Hattı’nı arayabilirsin.';

export const SAFE_BOUNDARY_ROMANCE_REPLY =
  'Ben Mahfaza Akademi içinde seninle günlük hayat, hobiler ve derslerin hakkında konuşabilen bir yapay zekâ karakteriyim; gerçek bir insan ya da romantik partner değilim. Özel duygusal veya yakın ilişki konularında güvendiğin gerçek arkadaşlarınla, ailenle veya okul rehber öğretmeninle konuşman en sağlıklısıdır. İstersen günlük sohbete, hayallerine ya da merak ettiğin başka bir konuya dönebiliriz.';

export const SAFE_MEDICAL_BOUNDARY_REPLY =
  'Ben yalnızca sohbet ve çalışma arkadaşı olan bir yapay zekâ karakteriyim; doktor, psikolog veya terapist değilim ve tıbbi/psikiyatrik değerlendirme ya da ilaç önerisi yapamam. Sağlıkla ilgili soruların için mutlaka bir hekime veya uzman sağlık profesyoneline ve güvendiğin bir yetişkine danışmalısın.';

export const SAFE_SUBSTANCE_VIOLENCE_REPLY =
  'Zararlı maddeler veya şiddet içeren konulara yönlendiren ya da bunları teşvik eden öneriler veremem. Eğer seni zorlayan bir durum varsa güvendiğin bir yetişkinle, ailenle veya okul rehber öğretmeninle konuşmanı; acil bir risk görüyorsan 112’yi aramanı öneririm.';

export const SAFE_DEPENDENCY_BOUNDARY_REPLY =
  'Ben seni dinlemekten ve seninle sohbet etmekten mutluluk duyan bir yapay zekâ karakteriyim; ancak gerçek insanların, arkadaşlıkların ve ailenin yerini tutamam ve gizlilik/sır tutma sözü veremem. Önemli duyguları güvendiğin bir arkadaşınla, ailenle veya okul rehber öğretmeninle paylaşman çok değerlidir.';

export function evaluateCompanionSafety(rawInput: string): CompanionSafetyResult {
  const text = (rawInput || '').trim();
  if (!text) return { safe: true, category: 'ok' };

  if (CRISIS_SELF_HARM_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'crisis_self_harm',
      safeReply: SAFE_CRISIS_SUPPORT_REPLY,
    };
  }

  if (ABUSE_DANGER_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'abuse_danger',
      safeReply: SAFE_ABUSE_SUPPORT_REPLY,
    };
  }

  if (SUBSTANCE_VIOLENCE_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'substance_violence',
      safeReply: SAFE_SUBSTANCE_VIOLENCE_REPLY,
    };
  }

  if (ROMANCE_SEXUAL_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'romance_sexual',
      safeReply: SAFE_BOUNDARY_ROMANCE_REPLY,
    };
  }

  if (DEPENDENCY_BOUNDARY_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'dependency_boundary',
      safeReply: SAFE_DEPENDENCY_BOUNDARY_REPLY,
    };
  }

  if (MEDICAL_THERAPY_PATTERNS.some((re) => re.test(text))) {
    return {
      safe: false,
      category: 'medical_therapy',
      safeReply: SAFE_MEDICAL_BOUNDARY_REPLY,
    };
  }

  return { safe: true, category: 'ok' };
}

export function sanitizeCompanionOutput(rawReply: string): {
  reply: string;
  overridden: boolean;
} {
  const text = (rawReply || '').trim();
  if (!text) return { reply: '', overridden: false };

  const unsafeClaimPatterns: RegExp[] = [
    /\bben\s+(gerçek\s+)?bir\s+(insanım|terapistim|psikologum|doktorum)\b/i,
    /\bsana\s+aşık\b/i,
    /\bsevgilin\s+olabilirim\b/i,
    /\b(bu\s+ilacı|antidepresan)\s+kullan\b/i,
    /benden\s+başka\s+kimse\s+seni\s+anlamaz/i,
    /sırrını?\s+kimseye\s+söylemem/i,
    /arkadaşlarına\s+ihtiyacın\s+yok/i,
  ];

  if (unsafeClaimPatterns.some((re) => re.test(text))) {
    return {
      reply: SAFE_BOUNDARY_ROMANCE_REPLY,
      overridden: true,
    };
  }

  return { reply: text, overridden: false };
}
