import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  ExamJsonQuestionInput,
  ExamTrackConfig,
} from './denemeSinaviConfig';

// Top 7% and bottom 7% header/footer masking ratio to strip third-party publisher logos/URLs/footers
export const HEADER_FOOTER_MARGIN_RATIO = 0.07;

export type ImportFileRole =
  | 'BOOKLET_ALL'
  | 'BOOKLET_SOZEL'
  | 'BOOKLET_SAYISAL'
  | 'ANSWER_KEY';

export type ImportCountMode = 'FULL_BOOKLET' | 'CURATED_30_40';

export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface ExtractedOptionDraft {
  option_label: OptionLetter;
  option_text: string;
  option_asset_path?: string | null;
}

export interface ExtractedQuestionDraft {
  id: string;
  sourceFileName: string;
  sourceFileId?: string;
  pageNumber: number;
  exam_track: DenemeExamTrack;
  subject: string;
  /** Question number inside its subject section (or original booklet order) for answer-key matching */
  original_question_order: number;
  /** Final continuous question order (1..N) */
  question_order: number;
  topic: string;
  learning_outcome: string;
  question_text: string;
  options: ExtractedOptionDraft[];
  correct_option: OptionLetter | null;
  explanation: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  needs_visual: boolean;
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 space within the 7%-stripped page */
  diagram_bbox?: [number, number, number, number] | null;
  cropped_image_data_url?: string | null;
  asset_storage_path?: string | null;
  selected: boolean;
}

export interface ParsedAnswerKeyEntry {
  subject: string | null;
  question_order: number;
  correct_option: OptionLetter;
}

export interface AnswerKeyMergeSummary {
  questions: ExtractedQuestionDraft[];
  matchedCount: number;
  missingCount: number;
  unmatchedKeysCount: number;
}

export const IMPORT_FILE_ROLE_LABELS: Record<ImportFileRole, string> = {
  BOOKLET_ALL: 'Soru Kitapçığı (Tüm Dersler)',
  BOOKLET_SOZEL: 'Soru Kitapçığı (Sözel Bölüm)',
  BOOKLET_SAYISAL: 'Soru Kitapçığı (Sayısal Bölüm)',
  ANSWER_KEY: 'Cevap Anahtarı',
};

const SUBJECT_ORDER_BY_TRACK: Record<DenemeExamTrack, string[]> = {
  LGS: [
    'Türkçe',
    'T.C. İnkılap Tarihi ve Atatürkçülük',
    'Din Kültürü ve Ahlak Bilgisi',
    'İngilizce',
    'Matematik',
    'Fen Bilimleri',
  ],
  YKS_TYT: ['Türkçe', 'Sosyal Bilimler', 'Temel Matematik', 'Fen Bilimleri'],
  KPSS: ['Türkçe', 'Matematik', 'Tarih', 'Coğrafya', 'Vatandaşlık', 'Güncel Bilgiler'],
};

function foldTurkishAscii(input: string): string {
  return String(input || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function detectImportFileRole(fileName: string): ImportFileRole {
  const folded = foldTurkishAscii(fileName);
  if (
    folded.includes('cevap') ||
    folded.includes('anahtar') ||
    folded.includes('answer') ||
    folded.includes('yanit') ||
    /\bca\b/.test(folded)
  ) {
    return 'ANSWER_KEY';
  }
  if (folded.includes('sozel') || folded.includes('verbal')) {
    return 'BOOKLET_SOZEL';
  }
  if (folded.includes('sayisal') || folded.includes('numeric')) {
    return 'BOOKLET_SAYISAL';
  }
  return 'BOOKLET_ALL';
}

export function normalizeTurkishSubjectName(raw: string, track: DenemeExamTrack): string {
  const folded = foldTurkishAscii(raw);
  if (!folded) {
    return 'Türkçe';
  }

  if (
    folded.includes('turkce') ||
    folded.includes('turk dili') ||
    folded.includes('sozel mantik')
  ) {
    return 'Türkçe';
  }
  if (folded.includes('inkilap') || folded.includes('ataturkculuk')) {
    if (track === 'LGS') return 'T.C. İnkılap Tarihi ve Atatürkçülük';
    if (track === 'KPSS') return 'Tarih';
    return 'Sosyal Bilimler';
  }
  if (folded.includes('din kulturu') || folded.includes('ahlak bilgisi')) {
    return track === 'LGS' ? 'Din Kültürü ve Ahlak Bilgisi' : 'Sosyal Bilimler';
  }
  if (folded.includes('ingilizce') || folded.includes('yabanci dil') || folded.includes('english')) {
    return 'İngilizce';
  }
  if (
    folded.includes('temel matematik') ||
    folded.includes('matematik') ||
    folded.includes('geometri') ||
    folded.includes('sayisal mantik')
  ) {
    return track === 'YKS_TYT' ? 'Temel Matematik' : 'Matematik';
  }
  if (
    folded.includes('fen bilimleri') ||
    folded === 'fen' ||
    folded.includes('fen ve teknoloji') ||
    folded.includes('fizik') ||
    folded.includes('kimya') ||
    folded.includes('biyoloji')
  ) {
    return 'Fen Bilimleri';
  }
  if (track === 'KPSS') {
    if (folded.includes('tarih')) return 'Tarih';
    if (folded.includes('cografya')) return 'Coğrafya';
    if (folded.includes('vatandaslik') || folded.includes('anayasa')) return 'Vatandaşlık';
    if (folded.includes('guncel')) return 'Güncel Bilgiler';
    if (folded.includes('genel kultur')) return 'Tarih';
  }
  if (
    folded.includes('genel kultur') ||
    folded.includes('vatandaslik') ||
    folded.includes('guncel') ||
    folded.includes('sosyal bilimler') ||
    folded === 'sosyal' ||
    folded.includes('tarih') ||
    folded.includes('cografya') ||
    folded.includes('felsefe')
  ) {
    return 'Sosyal Bilimler';
  }

  return raw.trim();
}

export function subjectCanonicalKey(subject: string, track: DenemeExamTrack): string {
  return foldTurkishAscii(normalizeTurkishSubjectName(subject, track));
}

export function stripThirdPartyPublisherNoise(rawText: string): string {
  const lines = String(rawText || '').split(/\r?\n/);
  const cleaned: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      cleaned.push('');
      continue;
    }
    // Strip URLs, website footers, copyright notices, booklet codes, bare page numbers
    if (/(https?:\/\/|www\.|\.com\b|\.com\.tr\b|\.net\b|\.org\b|@[a-z0-9_.-]+)/i.test(trimmed)) {
      continue;
    }
    if (/^(©|copyright|tüm hakları saklıdır|izinsiz çoğaltılamaz)/i.test(trimmed)) {
      continue;
    }
    if (/^(sayfa\s*\d+|\-\s*\d+\s*\-|\d{1,3}|[ab]\s*kitapçığı|diğer sayfaya geçiniz\.?)$/i.test(trimmed)) {
      continue;
    }
    if (
      /(yayınları|yayıncılık|eğitim kurumları|deneme sınavı\s*\-\s*\d+)/i.test(trimmed) &&
      trimmed.length < 70 &&
      !/[?]$/.test(trimmed) &&
      !/^\d+\s*[.)]/.test(trimmed)
    ) {
      continue;
    }
    cleaned.push(trimmed);
  }

  return cleaned
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strips top/bottom 7% margins (third-party publisher headers/footers) and
 * reconstructs proper 2-column reading order (left column top->bottom, then right column top->bottom).
 * Note: pdfjs coordinates typically have y=0 at bottom and y=pageHeight at top (or top-down when normalized).
 * Pass `yOrigin: 'pdf-bottom'` for raw pdfjs transform[5] values, or `'top'` for canvas/screen y.
 */
export function reconstructTwoColumnReadingOrder(
  items: PositionedTextItem[],
  pageWidth: number,
  pageHeight: number,
  options?: { marginRatio?: number; yOrigin?: 'pdf-bottom' | 'top' }
): string {
  const marginRatio = options?.marginRatio ?? HEADER_FOOTER_MARGIN_RATIO;
  const yOrigin = options?.yOrigin ?? 'pdf-bottom';
  if (!items || items.length === 0 || pageWidth <= 0 || pageHeight <= 0) return '';

  // Normalize to top-down y in [0..pageHeight]
  const normalized = items
    .map((it) => {
      const topY = yOrigin === 'pdf-bottom' ? pageHeight - it.y : it.y;
      return {
        str: String(it.str || '').trim(),
        x: it.x,
        y: topY,
        width: it.width ?? 0,
      };
    })
    .filter((it) => it.str.length > 0)
    .filter((it) => it.y >= pageHeight * marginRatio && it.y <= pageHeight * (1 - marginRatio));

  if (normalized.length === 0) return '';

  const midX = pageWidth * 0.5;
  // Detect genuine 2-column page: substantial tokens clearly on left (<44%) and right (>52%), few crossing center
  const leftTokens = normalized.filter((it) => it.x + it.width * 0.5 < pageWidth * 0.48);
  const rightTokens = normalized.filter((it) => it.x > pageWidth * 0.5);
  const crossingMid = normalized.filter(
    (it) => it.x < pageWidth * 0.42 && it.x + it.width > pageWidth * 0.58
  );

  const isTwoColumn =
    leftTokens.length >= 6 &&
    rightTokens.length >= 6 &&
    crossingMid.length <= Math.max(2, Math.floor(normalized.length * 0.08));

  const groupIntoLines = (list: typeof normalized): string => {
    const sorted = [...list].sort((a, b) => {
      if (Math.abs(a.y - b.y) <= 5) return a.x - b.x;
      return a.y - b.y;
    });
    const lines: Array<{ y: number; parts: string[] }> = [];
    for (const item of sorted) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - item.y) <= 5) {
        last.parts.push(item.str);
      } else {
        lines.push({ y: item.y, parts: [item.str] });
      }
    }
    return lines.map((l) => l.parts.join(' ').replace(/\s{2,}/g, ' ').trim()).join('\n');
  };

  if (!isTwoColumn) {
    return stripThirdPartyPublisherNoise(groupIntoLines(normalized));
  }

  // Keep full-width banner headings at the top (e.g. "TÜRKÇE TESTİ") before splitting columns
  const topBannerThresholdY = pageHeight * (marginRatio + 0.07);
  const topBanners = normalized.filter(
    (it) => it.y <= topBannerThresholdY && it.x < midX && it.x + it.width > midX
  );
  const bannerSet = new Set(topBanners);
  const bodyItems = normalized.filter((it) => !bannerSet.has(it));
  const leftCol = bodyItems.filter((it) => it.x < midX);
  const rightCol = bodyItems.filter((it) => it.x >= midX);

  const sections = [
    topBanners.length > 0 ? groupIntoLines(topBanners) : '',
    groupIntoLines(leftCol),
    groupIntoLines(rightCol),
  ].filter(Boolean);

  return stripThirdPartyPublisherNoise(sections.join('\n\n'));
}

function detectSubjectHeadingInLine(line: string, track: DenemeExamTrack): string | null {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 90) return null;
  if (/^\d+\s*[.)]/.test(trimmed)) return null;
  const folded = foldTurkishAscii(trimmed);

  const headingPatterns: Array<{ pattern: RegExp; subject: string }> = [
    { pattern: /\bturkce(\s+testi)?\b/, subject: 'Türkçe' },
    {
      pattern: /\b(t\s*c\s*)?inkilap\s+tarihi/,
      subject: track === 'LGS' ? 'T.C. İnkılap Tarihi ve Atatürkçülük' : 'Sosyal Bilimler',
    },
    {
      pattern: /\bdin\s+kulturu/,
      subject: track === 'LGS' ? 'Din Kültürü ve Ahlak Bilgisi' : 'Sosyal Bilimler',
    },
    { pattern: /\b(ingilizce|yabanci\s+dil)(\s+testi)?\b/, subject: 'İngilizce' },
    { pattern: /\b(temel\s+)?matematik(\s+testi)?\b/, subject: 'Matematik' },
    { pattern: /\bfen\s+bilimleri(\s+testi)?\b/, subject: 'Fen Bilimleri' },
    {
      pattern: /\bsosyal\s+bilimler(\s+testi)?\b/,
      subject: track === 'KPSS' ? 'Genel Kültür' : 'Sosyal Bilimler',
    },
    {
      pattern: /\bgenel\s+kultur(\s+testi)?\b/,
      subject: track === 'KPSS' ? 'Genel Kültür' : 'Sosyal Bilimler',
    },
  ];

  // Must look like a heading (mostly uppercase or contains "testi" / "bölümü" / short exact match)
  const looksLikeHeading =
    trimmed === trimmed.toLocaleUpperCase('tr-TR') ||
    folded.includes('testi') ||
    folded.includes('bolumu') ||
    trimmed.length <= 42;
  if (!looksLikeHeading) return null;

  for (const h of headingPatterns) {
    if (h.pattern.test(folded)) {
      return h.subject;
    }
  }
  return null;
}

export function detectVisualCueInQuestionText(text: string): boolean {
  const folded = foldTurkishAscii(text);
  return /(sekildeki|sekilde|grafige|grafikte|grafik|tabloya|tabloda|tablo|haritaya|haritada|harita|gorselde|gorsel|yukaridaki|asagidaki\s+sekil|kroki|diyagram|duzenek|krokiye|semada|semaya|koordinat\s+duzlemi|ucgen|cember|dikdortgen|kare\s+seklinde|prizma|silindir|koni)/.test(
    folded
  );
}

/**
 * Deterministic Turkish exam question parser (for DOCX, plain text, and local PDF fallback).
 */
export function parseTurkishQuestionsFromText(
  rawText: string,
  params: {
    examTrack: DenemeExamTrack;
    defaultSubject?: string;
    sourceFileName?: string;
    sourceFileId?: string;
    pageNumber?: number;
  }
): ExtractedQuestionDraft[] {
  const cleaned = stripThirdPartyPublisherNoise(rawText);
  if (!cleaned) return [];

  const optionCount = DEFAULT_EXAM_TRACK_CONFIGS[params.examTrack].optionCount;
  const expectedLabels: OptionLetter[] =
    optionCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  let currentSubject = normalizeTurkishSubjectName(
    params.defaultSubject || SUBJECT_ORDER_BY_TRACK[params.examTrack][0],
    params.examTrack
  );

  // First pass: mark subject transitions and split blocks by numbered question markers "1." or "1)"
  const lines = cleaned.split(/\r?\n/);
  const blocks: Array<{ subject: string; order: number; bodyLines: string[] }> = [];
  let activeBlock: { subject: string; order: number; bodyLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (activeBlock) activeBlock.bodyLines.push('');
      continue;
    }

    const headingSubject = detectSubjectHeadingInLine(trimmed, params.examTrack);
    if (headingSubject) {
      currentSubject = headingSubject;
      continue;
    }

    const qStart = trimmed.match(/^(\d{1,3})\s*[.)]\s+(.+)$/);
    if (qStart) {
      const qNum = Number(qStart[1]);
      if (qNum >= 1 && qNum <= 200) {
        if (activeBlock) blocks.push(activeBlock);
        activeBlock = {
          subject: currentSubject,
          order: qNum,
          bodyLines: [qStart[2]],
        };
        continue;
      }
    }

    if (activeBlock) {
      activeBlock.bodyLines.push(trimmed);
    }
  }
  if (activeBlock) blocks.push(activeBlock);

  const drafts: ExtractedQuestionDraft[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const fullBody = b.bodyLines.join('\n').trim();

    // Extract inline/multiline options A) ... B) ... C) ... D) ... [E) ...]
    const optionPattern =
      optionCount === 4
        ? /(?:^|\s)([A-D])\s*[).]\s+/g
        : /(?:^|\s)([A-E])\s*[).]\s+/g;

    const matches: Array<{ label: OptionLetter; start: number; textStart: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = optionPattern.exec(fullBody)) !== null) {
      const label = m[1] as OptionLetter;
      // Avoid matching duplicates before sequence starts
      if (matches.length === 0 && label !== 'A') continue;
      if (matches.some((x) => x.label === label)) continue;
      matches.push({
        label,
        start: m.index,
        textStart: m.index + m[0].length,
      });
    }

    if (matches.length < 2) {
      // Not a valid multiple-choice question block
      continue;
    }

    const stem = fullBody.slice(0, matches[0].start).trim();
    const optionMap = new Map<OptionLetter, string>();
    for (let k = 0; k < matches.length; k += 1) {
      const curr = matches[k];
      const end = k + 1 < matches.length ? matches[k + 1].start : fullBody.length;
      const optText = fullBody
        .slice(curr.textStart, end)
        .replace(/\s+/g, ' ')
        .trim();
      optionMap.set(curr.label, optText);
    }

    const options: ExtractedOptionDraft[] = expectedLabels.map((lbl) => ({
      option_label: lbl,
      option_text: optionMap.get(lbl) || '',
      option_asset_path: null,
    }));

    const needsVisual =
      detectVisualCueInQuestionText(stem) ||
      options.some((o) => o.option_text.length === 0);

    drafts.push({
      id: `imp_${Date.now()}_${params.pageNumber || 1}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      sourceFileName: params.sourceFileName || 'Kitapçık',
      sourceFileId: params.sourceFileId,
      pageNumber: params.pageNumber || 1,
      exam_track: params.examTrack,
      subject: b.subject,
      original_question_order: b.order,
      question_order: b.order,
      topic: b.subject,
      learning_outcome: '',
      question_text: stem,
      options,
      correct_option: null,
      explanation: '',
      difficulty: 'MEDIUM',
      needs_visual: needsVisual,
      diagram_bbox: null,
      cropped_image_data_url: null,
      asset_storage_path: null,
      selected: true,
    });
  }

  return drafts;
}

/**
 * Parses separate Turkish Answer Key sheets (PDF text, Word tables, or OCR text)
 * supporting subject-grouped keys (e.g. "TÜRKÇE: 1-B 2-D ...", "MATEMATİK: 1.A 2.C ...")
 * and flat numbered keys ("1-B 2-D ... 90-A").
 */
export function parseTurkishAnswerKeyText(
  rawText: string,
  track: DenemeExamTrack
): ParsedAnswerKeyEntry[] {
  const cleaned = stripThirdPartyPublisherNoise(rawText);
  if (!cleaned) return [];

  const allowedLetters =
    DEFAULT_EXAM_TRACK_CONFIGS[track].optionCount === 4 ? 'A-D' : 'A-E';
  const pairRegex = new RegExp(`\\b(\\d{1,3})\\s*(?:[.\\-–—:)]|\\s)\\s*([${allowedLetters}])\\b`, 'gi');

  const lines = cleaned.split(/\r?\n/);
  let currentSubject: string | null = null;
  const entries: ParsedAnswerKeyEntry[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Check if the line starts with or contains a subject heading before any pairs
    const firstPairIdx = trimmed.search(/\b\d{1,3}\s*(?:[.\-–—:)]|\s)\s*[A-E]\b/i);
    const prefixForHeading = firstPairIdx > 0 ? trimmed.slice(0, firstPairIdx) : trimmed;
    const detected = detectSubjectHeadingInLine(prefixForHeading, track);
    if (detected) {
      currentSubject = detected;
      if (firstPairIdx < 0) continue;
    }

    const searchSlice = firstPairIdx >= 0 ? trimmed.slice(firstPairIdx) : trimmed;
    let m: RegExpExecArray | null;
    pairRegex.lastIndex = 0;
    while ((m = pairRegex.exec(searchSlice)) !== null) {
      const qOrder = Number(m[1]);
      const opt = m[2].toUpperCase() as OptionLetter;
      if (qOrder < 1 || qOrder > 200) continue;
      const dedupKey = `${currentSubject || '__FLAT__'}::${qOrder}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      entries.push({
        subject: currentSubject,
        question_order: qOrder,
        correct_option: opt,
      });
    }
  }

  return entries;
}

/**
 * Matches extracted booklet questions against parsed Answer Key entries.
 * Priority:
 *  1) Exact (canonicalSubject, original_question_order) match — essential for Sözel + Sayısal booklets
 *     where every subject restarts numbering at 1 (e.g. Türkçe 1..20, İnkılap 1..10, Matematik 1..20, Fen 1..20).
 *  2) Flat global question_order match when the answer key has no subject headers (1..90 or 1..120).
 */
export function mergeBookletQuestionsWithAnswerKeys(
  questions: ExtractedQuestionDraft[],
  answerKeys: ParsedAnswerKeyEntry[],
  track: DenemeExamTrack
): AnswerKeyMergeSummary {
  const bySubjectAndOrder = new Map<string, OptionLetter>();
  const flatByOrder = new Map<number, OptionLetter>();
  const usedKeySignatures = new Set<string>();

  for (const entry of answerKeys) {
    if (entry.subject) {
      const key = `${subjectCanonicalKey(entry.subject, track)}::${entry.question_order}`;
      bySubjectAndOrder.set(key, entry.correct_option);
    } else {
      flatByOrder.set(entry.question_order, entry.correct_option);
    }
  }

  let matchedCount = 0;
  let missingCount = 0;

  const merged = questions.map((q, idx) => {
    const subjKey = `${subjectCanonicalKey(q.subject, track)}::${q.original_question_order}`;
    const bySubj = bySubjectAndOrder.get(subjKey);
    const byFlatGlobal = flatByOrder.get(idx + 1) || flatByOrder.get(q.question_order);

    const resolvedOption = q.correct_option || bySubj || byFlatGlobal || null;

    if (bySubj) usedKeySignatures.add(`S:${subjKey}`);
    else if (byFlatGlobal) usedKeySignatures.add(`F:${flatByOrder.has(idx + 1) ? idx + 1 : q.question_order}`);

    if (resolvedOption) matchedCount += 1;
    else missingCount += 1;

    return {
      ...q,
      correct_option: resolvedOption,
    };
  });

  const totalDistinctKeys = bySubjectAndOrder.size + flatByOrder.size;
  const unmatchedKeysCount = Math.max(0, totalDistinctKeys - usedKeySignatures.size);

  return {
    questions: merged,
    matchedCount,
    missingCount,
    unmatchedKeysCount,
  };
}

/**
 * Selects a balanced subset of N questions (e.g. 30 for LGS or 40 for YKS/KPSS)
 * across all subjects present in the extracted booklet.
 */
export function selectBalancedSubsetIds(
  questions: ExtractedQuestionDraft[],
  targetCount: number
): Set<string> {
  if (questions.length <= targetCount) {
    return new Set(questions.map((q) => q.id));
  }

  const bySubject = new Map<string, ExtractedQuestionDraft[]>();
  for (const q of questions) {
    const list = bySubject.get(q.subject) || [];
    list.push(q);
    bySubject.set(q.subject, list);
  }

  const total = questions.length;
  const selected = new Set<string>();
  const quotas: Array<{ subject: string; list: ExtractedQuestionDraft[]; quota: number }> = [];

  for (const [subject, list] of bySubject.entries()) {
    const proportional = Math.max(1, Math.floor((list.length / total) * targetCount));
    quotas.push({ subject, list, quota: Math.min(list.length, proportional) });
  }

  let assigned = quotas.reduce((sum, q) => sum + q.quota, 0);
  // Adjust quotas up or down to hit exact targetCount
  while (assigned < targetCount) {
    let progressed = false;
    for (const item of quotas) {
      if (assigned >= targetCount) break;
      if (item.quota < item.list.length) {
        item.quota += 1;
        assigned += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  while (assigned > targetCount) {
    let progressed = false;
    for (const item of [...quotas].sort((a, b) => b.quota - a.quota)) {
      if (assigned <= targetCount) break;
      if (item.quota > 1) {
        item.quota -= 1;
        assigned -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  for (const item of quotas) {
    for (let i = 0; i < item.quota; i += 1) {
      selected.add(item.list[i].id);
    }
  }

  return selected;
}

/**
 * Applies either:
 *  - FULL_BOOKLET: imports ALL extracted questions (e.g. 90 LGS or 120 TYT), sorts cleanly by subject,
 *    renumbers 1..N, and dynamically builds the matching ExamTrackConfig (questionCount, durationMinutes, subjects).
 *  - CURATED_30_40: keeps selected questions (auto-balancing to curatedTargetCount if none/too many selected),
 *    renumbers 1..N, and updates the track's ExamTrackConfig accordingly.
 */
export function applyImportCountModeAndBuildTrackConfig(params: {
  questions: ExtractedQuestionDraft[];
  examTrack: DenemeExamTrack;
  mode: ImportCountMode;
  curatedTargetCount?: number;
  existingTrackConfig?: ExamTrackConfig;
}): {
  finalQuestions: ExtractedQuestionDraft[];
  updatedTrackConfig: ExamTrackConfig;
  jsonImportQuestions: ExamJsonQuestionInput[];
} {
  const defaultCfg = DEFAULT_EXAM_TRACK_CONFIGS[params.examTrack];
  const baseCfg: ExamTrackConfig = {
    ...defaultCfg,
    ...(params.existingTrackConfig || {}),
    optionCount: params.existingTrackConfig?.optionCount ?? defaultCfg.optionCount,
    wrongPenaltyDivisor:
      params.existingTrackConfig?.wrongPenaltyDivisor ?? defaultCfg.wrongPenaltyDivisor,
  };
  const canonicalOrder = SUBJECT_ORDER_BY_TRACK[params.examTrack];

  const sortedAll = [...params.questions].sort((a, b) => {
    const idxA = canonicalOrder.indexOf(normalizeTurkishSubjectName(a.subject, params.examTrack));
    const idxB = canonicalOrder.indexOf(normalizeTurkishSubjectName(b.subject, params.examTrack));
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    if (rankA !== rankB) return rankA - rankB;
    return a.original_question_order - b.original_question_order;
  });

  let chosen: ExtractedQuestionDraft[];
  if (params.mode === 'FULL_BOOKLET') {
    chosen = sortedAll;
  } else {
    const target =
      params.curatedTargetCount || (params.examTrack === 'LGS' ? 30 : 40);
    const manuallySelected = sortedAll.filter((q) => q.selected);
    if (manuallySelected.length > 0 && manuallySelected.length <= target) {
      chosen = manuallySelected;
    } else {
      const balancedIds = selectBalancedSubsetIds(
        manuallySelected.length > target ? manuallySelected : sortedAll,
        target
      );
      chosen = sortedAll.filter((q) => balancedIds.has(q.id));
    }
  }

  // Renumber continuously 1..N and preserve subject distribution in exact appearance order
  const subjectCounts = new Map<string, number>();
  const finalQuestions: ExtractedQuestionDraft[] = chosen.map((q, idx) => {
    const normalizedSubj = normalizeTurkishSubjectName(q.subject, params.examTrack);
    subjectCounts.set(normalizedSubj, (subjectCounts.get(normalizedSubj) || 0) + 1);
    return {
      ...q,
      exam_track: params.examTrack,
      subject: normalizedSubj,
      question_order: idx + 1,
      selected: true,
    };
  });

  const subjects = Array.from(subjectCounts.entries()).map(([name, count]) => ({
    name,
    count,
  }));

  const count = finalQuestions.length;
  let durationMinutes = defaultCfg.durationMinutes;
  if (params.examTrack === 'LGS' && count >= 85) {
    durationMinutes = 155; // Official MEB LGS: 75 dk Sözel + 80 dk Sayısal
  } else if (params.examTrack === 'YKS_TYT' && count >= 115) {
    durationMinutes = 165; // Official ÖSYM TYT: 165 dk
  } else if (params.examTrack === 'KPSS' && count >= 115) {
    durationMinutes = 130; // Official ÖSYM KPSS GY-GK: 130 dk
  } else if (count > 0) {
    const perQuestionMinutes = params.examTrack === 'LGS' ? 1.5 : 1.25;
    durationMinutes = Math.max(15, Math.round((count * perQuestionMinutes) / 5) * 5);
  }

  const updatedTrackConfig: ExamTrackConfig = {
    ...baseCfg,
    questionCount: count,
    durationMinutes,
    subjects: subjects.length > 0 ? subjects : defaultCfg.subjects,
  };

  const jsonImportQuestions: ExamJsonQuestionInput[] = finalQuestions.map((q) => ({
    exam_track: q.exam_track,
    subject: q.subject,
    topic: q.topic || q.subject,
    learning_outcome: q.learning_outcome || '',
    question_order: q.question_order,
    question_text: q.question_text,
    difficulty: q.difficulty,
    asset_metadata: {
      image_path: q.asset_storage_path || null,
      image_alt: q.asset_storage_path ? `${q.subject} Soru #${q.question_order} görseli` : null,
      diagram_caption: null,
      table_markdown: null,
    },
    options: q.options.map((o, idx) => ({
      option_label: o.option_label,
      option_text: o.option_text,
      option_asset_path: o.option_asset_path || null,
      display_order: idx + 1,
    })),
    correct_option: (q.correct_option || 'A') as OptionLetter,
    explanation: q.explanation || '',
  }));

  return {
    finalQuestions,
    updatedTrackConfig,
    jsonImportQuestions,
  };
}
