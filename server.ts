import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { evaluateCompanionSafety, sanitizeCompanionOutput } from './src/config/companionSafety.ts';
import { evaluatePomodoroSessionIntegrity } from './src/config/pomodoroSecurity.ts';
import {
  calculateCommercialQuote,
  COMMERCIAL_CATALOG_CFG_TITLE,
  DEFAULT_COMMERCIAL_SERVICE_CATALOG,
  embedOrderSnapshotInUserNote,
  mapCommercialTermToDbBillingPeriod,
  normalizeCommercialServiceCatalog,
} from './src/config/commercialCatalog.ts';
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  mergeWithCanonicalPlans,
} from './src/services/featureGate.ts';
import {
  DEFAULT_WELCOME_WHEEL_CAMPAIGN,
  DEFAULT_WELCOME_WHEEL_FUNNEL,
  embedWelcomeCouponInNote,
  evaluateWelcomeCouponDiscount,
  isWelcomeCampaignActiveNow,
  normalizeWelcomeWheelCampaign,
  selectSpinSegment,
  WELCOME_WHEEL_CAMPAIGN_CFG_TITLE,
  WELCOME_WHEEL_COUPONS_CFG_TITLE,
  WELCOME_WHEEL_FUNNEL_CFG_TITLE,
} from './src/config/welcomeWheelConfig.ts';
import type {
  CharacterCatalogItem,
  CommercialAddonId,
  CommercialBasePlanId,
  CommercialBillingTerm,
  CommercialServiceCatalog,
  ExamType,
  SubscriptionPlan,
  WelcomeCouponRecord,
  WelcomeWheelCampaign,
  WelcomeWheelFunnelStats,
} from './src/types.ts';
import { registerKuzgunArenaRoutes } from './src/server/kuzgunArenaRoutes.ts';
import { registerYokAtlasAndLegalRoutes } from './src/server/yokAtlasAndLegalRoutes.ts';
import { registerExamImportRoutes } from './src/server/examImportRoutes.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MODEL_COACH = 'gemini-4-hydrogen';
const MODEL_STUDENT = 'gemini-4-hydrogen';
const MODEL_STUDENT_FALLBACK = 'gemini-3.1-flash-lite';
const GEMINI_TIMEOUT_MS = 45_000;
const STUDENT_PRIMARY_TIMEOUT_MS = 14_000;
const STUDENT_FALLBACK_TIMEOUT_MS = 22_000;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function getConfiguredGeminiKey(): string | null {
  const raw = (process.env.GEMINI_API_KEY || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`AI_TIMEOUT:${label}`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function describeGeminiFailure(err: unknown, contextLabel: string): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  console.error(`[Mahfaza/AI:${contextLabel}]`, msg);
  const lower = msg.toLowerCase();
  if (msg.includes('AI_TIMEOUT')) {
    return 'Canlı Gemini yanıt süresi sınırını (45 sn) aştığı için Akıllı Yerel Motor kullanıldı.';
  }
  if (lower.includes('api key') || lower.includes('permission_denied') || lower.includes('401') || lower.includes('403')) {
    return 'Gemini API anahtarı veya yetki doğrulaması başarısız olduğu için Akıllı Yerel Motor kullanıldı.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate')) {
    return 'Canlı Gemini istek kotası geçici olarak dolduğu için Akıllı Yerel Motor kullanıldı.';
  }
  return 'Canlı Gemini servisine geçici olarak ulaşılamadığı için Akıllı Yerel Motor kullanıldı.';
}

function sanitizeText(value: unknown, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim().slice(0, maxLength);
}

interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

function sanitizeChatHistory(raw: unknown, currentPrompt = ''): ChatHistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const merged: ChatHistoryTurn[] = [];
  for (const item of raw.slice(-20)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const role = rec.role === 'assistant' ? 'assistant' : 'user';
    const text = sanitizeText(rec.text, 2000);
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === role) {
      if (prev.text !== text) {
        prev.text = `${prev.text}\n${text}`.slice(0, 2000);
      }
    } else {
      merged.push({ role, text });
    }
  }
  while (merged.length > 0 && merged[0].role !== 'user') {
    merged.shift();
  }
  if (
    merged.length > 0 &&
    merged[merged.length - 1].role === 'user' &&
    (!currentPrompt || merged[merged.length - 1].text.trim() === currentPrompt.trim())
  ) {
    merged.pop();
  }
  // Ensure history ends on assistant so sendMessage(prompt) always alternates cleanly
  while (merged.length > 0 && merged[merged.length - 1].role === 'user') {
    merged.pop();
  }
  return merged;
}

function parseJsonSafe<T>(rawText: string | undefined): T | null {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

// Server-side in-memory daily safeguard rate tracker
const serverQuotaMap = new Map<string, { dateKey: string; count: number }>();

function checkServerRateLimit(key: string, maxPerDay: number): { allowed: boolean; used: number } {
  const today = new Date().toISOString().split('T')[0];
  const existing = serverQuotaMap.get(key);
  if (!existing || existing.dateKey !== today) {
    return { allowed: true, used: 0 };
  }
  if (existing.count >= maxPerDay) {
    return { allowed: false, used: existing.count };
  }
  return { allowed: true, used: existing.count };
}

function incrementServerRateLimit(key: string): { used: number } {
  const today = new Date().toISOString().split('T')[0];
  const existing = serverQuotaMap.get(key);
  if (!existing || existing.dateKey !== today) {
    serverQuotaMap.set(key, { dateKey: today, count: 1 });
    return { used: 1 };
  }
  existing.count += 1;
  return { used: existing.count };
}

function checkAndIncrementServerRateLimit(key: string, maxPerDay: number): { allowed: boolean; used: number } {
  const today = new Date().toISOString().split('T')[0];
  const existing = serverQuotaMap.get(key);
  if (!existing || existing.dateKey !== today) {
    serverQuotaMap.set(key, { dateKey: today, count: 1 });
    return { allowed: true, used: 1 };
  }
  if (existing.count >= maxPerDay) {
    return { allowed: false, used: existing.count };
  }
  existing.count += 1;
  return { allowed: true, used: existing.count };
}

function resolveServerStudentChatLimit(planKeyRaw: unknown, requestedRaw: unknown): number {
  const planKey = String(planKeyRaw || '').trim();
  const planCaps: Record<string, number> = {
    student_free: 8,
    student_plus: 25,
    student_pro: 50,
    student_elite: 100,
    coach_free: 15,
    coach_starter: 30,
    coach_pro: 60,
    coach_enterprise: 120,
  };
  const cap = planCaps[planKey] ?? 25;
  const requested = Number(requestedRaw);
  if (!Number.isFinite(requested) || requested <= 0) return cap;
  return Math.min(cap, Math.max(3, Math.round(requested)));
}

const pomodoroTokenStore = new Map<
  string,
  { userId: string; sessionId: string; issuedAtMs: number; plannedMinutes: number }
>();

function resolveQuotaKey(req: Request, body: Record<string, unknown>): string {
  const userId = sanitizeText(body.userId, 80);
  if (userId) return `user:${userId}`;
  const forwarded = req.headers['x-forwarded-for'];
  const ip = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.ip || 'anon';
  return `ip:${String(ip).split(',')[0].trim()}`;
}

type AllowedScheduleExt = 'pdf' | 'jpg' | 'jpeg' | 'png' | 'docx' | 'xlsx' | 'xls' | 'csv';

function detectAllowedScheduleType(
  fileName: string,
  mimeType: string,
  buf: Buffer
): { ok: true; ext: AllowedScheduleExt; canonicalMime: string } | { ok: false; error: string } {
  const lowerName = fileName.toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]+)$/);
  const ext = (extMatch?.[1] || '') as AllowedScheduleExt;

  const isPdf = ext === 'pdf' || mimeType === 'application/pdf';
  const isPng = ext === 'png' || mimeType === 'image/png';
  const isJpg = ext === 'jpg' || ext === 'jpeg' || mimeType === 'image/jpeg';
  const isDocx =
    ext === 'docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isXlsx =
    ext === 'xlsx' ||
    ext === 'xls' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel';
  const isCsv = ext === 'csv' || mimeType === 'text/csv';

  if (isPdf) {
    if (buf.length < 5 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { ok: false, error: 'Seçilen dosya geçerli bir PDF belgesi değil.' };
    }
    return { ok: true, ext: 'pdf', canonicalMime: 'application/pdf' };
  }
  if (isPng) {
    if (
      buf.length < 4 ||
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47
    ) {
      return { ok: false, error: 'Seçilen dosya geçerli bir PNG görseli değil.' };
    }
    return { ok: true, ext: 'png', canonicalMime: 'image/png' };
  }
  if (isJpg) {
    if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
      return { ok: false, error: 'Seçilen dosya geçerli bir JPEG görseli değil.' };
    }
    return { ok: true, ext: ext === 'jpeg' ? 'jpeg' : 'jpg', canonicalMime: 'image/jpeg' };
  }
  if (isDocx) {
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return { ok: false, error: 'Seçilen DOCX dosyası bozuk veya geçersiz.' };
    }
    return {
      ok: true,
      ext: 'docx',
      canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (isXlsx) {
    // Allow PK zip (xlsx) or OLE2 (xls)
    const isZip = buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b;
    const isOle = buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf;
    if (!isZip && !isOle) {
      return { ok: false, error: 'Seçilen Excel dosyası bozuk veya geçersiz.' };
    }
    return {
      ok: true,
      ext: ext === 'xls' ? 'xls' : 'xlsx',
      canonicalMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }
  if (isCsv) {
    return { ok: true, ext: 'csv', canonicalMime: 'text/csv' };
  }

  return {
    ok: false,
    error: 'Desteklenmeyen dosya türü. Yalnızca PDF, JPG, PNG, DOCX, XLSX veya CSV yüklenebilir.',
  };
}

const TURKISH_DAY_NAMES = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
];

function matchDayIndexFromText(line: string, fallbackIdx: number): number {
  const low = line.toLocaleLowerCase('tr-TR');
  const tokens = [
    ['pazartesi', 'pzt'],
    ['salı', 'sali'],
    ['çarşamba', 'carsamba', 'çrş'],
    ['perşembe', 'persembe', 'prş'],
    ['cuma'],
    ['cumartesi', 'cmt'],
    ['pazar', 'paz'],
  ];
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].some((t) => low.includes(t))) {
      // Avoid matching "pazartesi" as "pazar"
      if (i === 6 && low.includes('pazartesi')) continue;
      return i;
    }
  }
  return fallbackIdx % 7;
}

function matchSubjectFromText(line: string, allowedSubjects: string[]): string {
  const low = line.toLocaleLowerCase('tr-TR');
  for (const sub of allowedSubjects) {
    if (low.includes(sub.toLocaleLowerCase('tr-TR'))) {
      return sub;
    }
  }
  const aliases: Array<[string, string[]]> = [
    ['Matematik', ['mat', 'geometri', 'problem']],
    ['Türkçe', ['türkçe', 'paragraf', 'dil bilgisi']],
    ['Türk Dili ve Edebiyatı', ['edebiyat', 'şiir', 'roman']],
    ['Fen Bilimleri', ['fen']],
    ['Fizik', ['fizik', 'optik', 'mekanik', 'elektrik']],
    ['Kimya', ['kimya', 'mol', 'asit', 'organik']],
    ['Biyoloji', ['biyoloji', 'hücre', 'sistemler', 'kalıtım']],
    ['Tarih', ['tarih', 'inkılap']],
    ['Coğrafya', ['coğrafya', 'iklim', 'harita']],
    ['İngilizce', ['ingilizce', 'english', 'reading', 'grammar']],
    ['Yabancı Dil (YDT)', ['ydt', 'reading', 'grammar', 'vocabulary']],
    ['Vatandaşlık', ['vatandaşlık', 'anayasa']],
  ];
  for (const [candidate, keys] of aliases) {
    if (keys.some((k) => low.includes(k))) {
      const matched = allowedSubjects.find((s) =>
        s.toLocaleLowerCase('tr-TR').includes(candidate.toLocaleLowerCase('tr-TR'))
      );
      if (matched) return matched;
    }
  }
  return allowedSubjects[0] || 'Matematik';
}

interface ParsedScheduleRow {
  dayIndex: number;
  dayLabel: string;
  startTime?: string;
  subject: string;
  unit?: string;
  topic: string;
  subtopic?: string;
  durationMinutes: number;
  targetQuestions: number;
  pedagogicalType: string;
  completed: boolean;
  sourceReference?: string;
  coachNote?: string;
}

function parseScheduleTextLocally(
  rawText: string,
  allowedSubjects: string[]
): {
  summary: string;
  detectedIntensity: 'hafif' | 'dengeli' | 'yogun';
  coachNotes: string;
  items: ParsedScheduleRow[];
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 4);

  const items: ParsedScheduleRow[] = [];
  let currentDayIndex = 0;
  const noteLines: string[] = [];

  for (const line of lines) {
    const low = line.toLocaleLowerCase('tr-TR');
    const detectedDay = matchDayIndexFromText(line, -1);
    if (detectedDay >= 0) {
      currentDayIndex = detectedDay;
    }

    if (low.startsWith('not:') || low.startsWith('koç notu:') || low.includes('dikkat')) {
      noteLines.push(line);
    }

    const hasSubjectOrTaskHint =
      allowedSubjects.some((s) => low.includes(s.toLocaleLowerCase('tr-TR'))) ||
      /\b(\d{1,3})\s*(dk|dakika|saat|soru|test)\b/i.test(line) ||
      /\b\d{1,2}:\d{2}\b/.test(line);

    if (!hasSubjectOrTaskHint) continue;
    if (items.length >= 42) break;

    const timeMatch = line.match(/\b(\d{1,2}:\d{2})\b/);
    const minMatch = line.match(/(\d{1,3})\s*(dk|dakika)\b/i);
    const hourMatch = line.match(/(\d(?:[.,]\d)?)\s*saat\b/i);
    const qMatch = line.match(/(\d{1,3})\s*(soru|s\.)\b/i);

    let durationMinutes = 45;
    if (minMatch) {
      durationMinutes = Math.max(15, Math.min(240, Number(minMatch[1]) || 45));
    } else if (hourMatch) {
      const h = Number(hourMatch[1].replace(',', '.')) || 1;
      durationMinutes = Math.max(20, Math.min(240, Math.round(h * 60)));
    }

    const targetQuestions = qMatch ? Math.max(0, Math.min(300, Number(qMatch[1]) || 0)) : 25;
    const completed =
      low.includes('tamamlandı') ||
      low.includes('yapıldı') ||
      low.includes('bitti') ||
      line.includes('✓') ||
      line.includes('[x]') ||
      line.includes('✅');

    const pedType = low.includes('deneme')
      ? low.includes('genel')
        ? 'genel_deneme'
        : 'brans_denemesi'
      : low.includes('yanlış') || low.includes('analiz')
      ? 'yanlis_analizi'
      : low.includes('tekrar')
      ? 'aralikli_tekrar'
      : low.includes('konu') || low.includes('anlatım')
      ? 'konu_ogrenme'
      : 'soru_cozumu';

    const subject = matchSubjectFromText(line, allowedSubjects);
    const cleanedTopic = line
      .replace(/\b\d{1,2}:\d{2}\b/g, '')
      .replace(/(\d{1,3})\s*(dk|dakika|saat|soru|s\.)\b/gi, '')
      .replace(/(tamamlandı|yapıldı|bekliyor|eksik|yarım|✓|✅|\[x\])/gi, '')
      .replace(/^[,;\-|·\s]+|[,;\-|·\s]+$/g, '')
      .trim()
      .slice(0, 90);

    items.push({
      dayIndex: currentDayIndex,
      dayLabel: TURKISH_DAY_NAMES[currentDayIndex] || 'Pazartesi',
      startTime: timeMatch?.[1],
      subject,
      topic: cleanedTopic || `${subject} Çalışma Bloğu`,
      durationMinutes,
      targetQuestions: pedType === 'konu_ogrenme' && !qMatch ? 0 : targetQuestions,
      pedagogicalType: pedType,
      completed,
      coachNote: completed ? 'Önceki planda tamamlandı' : 'Önceki plandan yarım/eksik devredildi',
    });
  }

  const totalMins = items.reduce((s, i) => s + i.durationMinutes, 0);
  const detectedIntensity: 'hafif' | 'dengeli' | 'yogun' =
    totalMins >= 1800 ? 'yogun' : totalMins <= 700 && items.length > 0 ? 'hafif' : 'dengeli';

  return {
    summary:
      items.length > 0
        ? `Yüklenen dosyadan ${items.length} çalışma bloğu (${Math.round(totalMins / 60)} sa) ayrıştırıldı; ${
            items.filter((i) => !i.completed).length
          } tamamlanmamış blok yeni plana önceliklendirilebilir.`
        : 'Belgeden otomatik görev satırı çıkarılamadı; manuel satır ekleyerek düzenleyebilirsiniz.',
    detectedIntensity,
    coachNotes: noteLines.slice(0, 3).join(' · '),
    items,
  };
}

async function extractTextFromPdfBufferFallback(buf: Buffer): Promise<string> {
  try {
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buf),
      useWorkerFetch: false,
      isEvalSupported: false,
      disableFontFace: true,
    });
    const pdfDoc = await loadingTask.promise;
    const pageCount = Math.min(pdfDoc.numPages || 0, 12);
    const chunks: string[] = [];
    for (let p = 1; p <= pageCount; p += 1) {
      const page = await pdfDoc.getPage(p);
      const textContent = await page.getTextContent();
      const pageLines = (textContent.items || [])
        .map((it: any) => (typeof it?.str === 'string' ? it.str : ''))
        .filter(Boolean);
      chunks.push(pageLines.join(' '));
    }
    return chunks.join('\n');
  } catch (err) {
    console.warn('[Mahfaza/PDF-Extract]', err instanceof Error ? err.message : err);
    return '';
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '16mb' }));

  // Guard against malformed or oversized JSON payloads on /api/ai/* without throwing 500 HTML pages
  app.use('/api/ai', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err) {
      const errMsg = err instanceof Error ? err.message : 'Geçersiz istek gövdesi';
      return res.status(200).json({
        ok: true,
        configured: Boolean(getConfiguredGeminiKey()),
        mode: 'rule_based',
        fallbackReason: `İstek verisi işlenemediği için Akıllı Yerel Motor kullanıldı (${errMsg.slice(0, 80)}).`,
      });
    }
    return next();
  });

  // 1. AI Connection Status (never exposes API key)
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const configured = Boolean(getConfiguredGeminiKey());
    res.json({
      ok: true,
      configured,
      coachModel: MODEL_COACH,
      studentModel: MODEL_STUDENT,
    });
  });

  // 2. Coach Weekly/Multi-Week Program Wizard
  app.post('/api/ai/coach/weekly-plan', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.json({ ok: true, configured: false, mode: 'rule_based', items: null });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};
    const params = body.params && typeof body.params === 'object' ? body.params : {};
    const aiPolicies =
      params && typeof (params as Record<string, unknown>).aiPolicies === 'object'
        ? ((params as Record<string, unknown>).aiPolicies as Record<string, unknown>)
        : null;
    const aiPolicyPromptLine = aiPolicies
      ? `\n9. Merkezi Yönetici Akademik AI Politikası Sınırları: Günlük maks. süre ${Number(aiPolicies.maxDailyMinutes) || 360} dk, günlük maks. soru ${Number(aiPolicies.maxDailyQuestions) || 180}, haftalık min. dinlenme ${Number(aiPolicies.minRestDaysPerWeek) || 1} gün, maks. zorluk "${String(aiPolicies.maxDifficulty || 'Zor')}", aralıklı tekrar günleri [${Array.isArray(aiPolicies.spacedRepetitionDays) ? aiPolicies.spacedRepetitionDays.join(',') : '1,3,7,14'}], ön koşul sırası ${aiPolicies.enforcePrerequisites === false ? 'esnek' : 'zorunlu'}.`
      : '';

    try {
      const ai = createGeminiClient(apiKey);
      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_COACH,
          contents: [
            `Öğrenci Profili ve Gerçek Verileri:\n${JSON.stringify(studentContext)}\n\n` +
              `Koç Strateji, Eksik Kazanımlar, Önceki Program Özeti ve Planlama Parametreleri:\n${JSON.stringify(params)}\n\n` +
              `Pedagojik ve Zorunlu Planlama Kuralları:\n` +
              `1. Sadece allowedSubjects listesindeki dersleri kullan, kesinlikle alan dışı ders üretme.\n` +
              `2. Günlük net çalışma süresini (dailyHours * 60 dk) ve okul/kurs/özel ders dışındaki müsaitliği asla aşma; mola sürelerini görev dakikasına ekleme.\n` +
              `3. Tek güne tek dersi yığma (singleSubjectException true değilse): <60 dk -> 1-2 ders, 60-119 dk -> 2 ders, 120-179 dk -> 2-3 farklı ders, 180-240 dk -> 3-4 farklı ders, >240 dk -> 3-5 farklı ders dağıt.\n` +
              `4. restDays (dinlenme günleri) içine hiçbir görev koyma; planDurationDays (7, 14 veya 30) süresine göre aktif günlere dağıt. Her hafta birebir aynı robotik şablonu kopyalama; zorluk, tema ve pekiştirme basamağını ilerlet.\n` +
              `5. 9 görev kategorisini ve pedagojik aşamaları bilinçli kur: gunluk_rutin (günlük paragraf/problem vb.), konu_ogrenme (targetQuestions=0), konu_tekrari (aktif hatırlama ve aralıklı tekrar +1/+3/+7/+14 gün), soru_cozumu, brans_denemesi, genel_deneme, yanlis_analizi, eksik_kapatma (kök neden odaklı), hiz_calismasi (süre kontrollü).\n` +
              `6. Önceki programdan devreden tamamlanmamış konular varsa önem ve kapasiteye göre önceliklendir.\n` +
              `7. Her görev bloğu için startTime (ör. "16:30"), unit, subtopic, learningOutcome, successCriteria (somut tamamlama ölçütü) ve sourceReference belirt.\n` +
              `8. Eğer targetDayIndex verilmişse YALNIZCA o güne ait blokları üret. Gerçek dışı veri, sahte deneme veya liste dışı ders uydurma.` +
              aiPolicyPromptLine,
          ],
          config: {
            systemInstruction:
              'Sen Mahfaza.co Akademik Koç Stüdyosu pedagojik planlama motorusun. Yalnızca Türkçe ve geçerli JSON çıktısı üret.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      dayIndex: { type: Type.INTEGER },
                      startTime: { type: Type.STRING },
                      subject: { type: Type.STRING },
                      unit: { type: Type.STRING },
                      topic: { type: Type.STRING },
                      subtopic: { type: Type.STRING },
                      learningOutcome: { type: Type.STRING },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      type: { type: Type.STRING },
                      pedagogicalType: { type: Type.STRING },
                      methodSummary: { type: Type.STRING },
                      objective: { type: Type.STRING },
                      instructions: { type: Type.STRING },
                      successCriteria: { type: Type.STRING },
                      sourceReference: { type: Type.STRING },
                      durationMinutes: { type: Type.INTEGER },
                      targetQuestions: { type: Type.INTEGER },
                      priority: { type: Type.STRING },
                      difficulty: { type: Type.STRING },
                      xpReward: { type: Type.INTEGER },
                      coachNote: { type: Type.STRING },
                    },
                    required: ['dayIndex', 'subject', 'topic', 'title', 'type', 'durationMinutes'],
                  },
                },
              },
              required: ['items'],
            },
          },
        }),
        GEMINI_TIMEOUT_MS,
        'weekly-plan'
      );

      const parsed = parseJsonSafe<{ summary?: string; items?: unknown[] }>(response.text);
      if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) {
        return res.json({
          ok: true,
          configured: true,
          mode: 'rule_based',
          fallbackReason: 'Canlı Gemini çıktısı boş/geçersiz JSON döndürdüğü için Akıllı Yerel Program Motoru kullanıldı.',
          items: null,
        });
      }

      return res.json({
        ok: true,
        configured: true,
        mode: 'gemini',
        summary: sanitizeText(parsed.summary, 400),
        items: parsed.items,
      });
    } catch (err) {
      return res.json({
        ok: true,
        configured: true,
        mode: 'rule_based',
        fallbackReason: describeGeminiFailure(err, 'weekly-plan'),
        items: null,
      });
    }
  });

  // 2a-bis. Coach AI Academic Situation & Kuzgun Analysis
  app.post('/api/ai/coach/academic-analysis', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.json({ ok: true, configured: false, mode: 'rule_based', analysis: null });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};
    const deficits = Array.isArray(body.deficits) ? body.deficits : [];

    try {
      const ai = createGeminiClient(apiKey);
      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_COACH,
          contents: [
            `Öğrenci Akademik Verisi (YALNIZCA bu gerçek verilere dayan):\n${JSON.stringify(studentContext)}\n\n` +
              `Tanımlı Eksik Alanlar & Koç Gözlemleri:\n${JSON.stringify(deficits.slice(0, 20))}\n\n` +
              `İstenen Çıktı:\n` +
              `1. situationSummary: Öğrencinin son deneme, çalışma ritmi, görev disiplini ve eksik haritasının kısa, net akademik durum özeti.\n` +
              `2. kuzgunInsight: "Kuzgun Akademik Analizi" perspektifiyle derin pedagojik yorum (tempo, hata kökeni ve öncelik stratejisi).\n` +
              `3. top3GrowthAreas: Tam 3 somut gelişim alanı (area, rootCause, actionHint).\n` +
              `4. assumptionsAndUncertainty: Verinin eksik olduğu noktaları ve varsayımları dürüstçe açıkla (ör. deneme sayısı azsa belirt).\n` +
              `5. riskLevel: "düşük" | "orta" | "yüksek".`,
          ],
          config: {
            systemInstruction:
              'Sen Mahfaza.co Kuzgun Akademik Analiz Motorusun. Asla sahte sınav/saat/puan uydurma. Yalnızca sağlanan gerçek öğrenci verisine dayan ve Türkçe JSON üret.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                situationSummary: { type: Type.STRING },
                kuzgunInsight: { type: Type.STRING },
                top3GrowthAreas: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      area: { type: Type.STRING },
                      rootCause: { type: Type.STRING },
                      actionHint: { type: Type.STRING },
                    },
                    required: ['area', 'rootCause', 'actionHint'],
                  },
                },
                assumptionsAndUncertainty: { type: Type.STRING },
                riskLevel: { type: Type.STRING },
              },
              required: [
                'situationSummary',
                'kuzgunInsight',
                'top3GrowthAreas',
                'assumptionsAndUncertainty',
                'riskLevel',
              ],
            },
          },
        }),
        GEMINI_TIMEOUT_MS,
        'academic-analysis'
      );

      const parsed = parseJsonSafe<Record<string, unknown>>(response.text);
      if (!parsed || !parsed.situationSummary) {
        return res.json({
          ok: true,
          configured: true,
          mode: 'rule_based',
          fallbackReason: 'Canlı Gemini akademik analiz çıktısı eksik olduğu için akıllı yerel motor kullanıldı.',
          analysis: null,
        });
      }
      return res.json({ ok: true, configured: true, mode: 'gemini', analysis: parsed });
    } catch (err) {
      return res.json({
        ok: true,
        configured: true,
        mode: 'rule_based',
        fallbackReason: describeGeminiFailure(err, 'academic-analysis'),
        analysis: null,
      });
    }
  });

  // 2b. Previous Schedule Upload & AI Analysis (PDF, JPG, PNG, DOCX, XLSX, CSV)
  app.post('/api/ai/coach/parse-schedule', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const fileName = sanitizeText(body.fileName, 180) || 'program';
    const mimeType = sanitizeText(body.mimeType, 120).toLowerCase();
    const base64Raw = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
    const allowedSubjects = Array.isArray(body.allowedSubjects)
      ? body.allowedSubjects.map((s) => sanitizeText(s, 80)).filter(Boolean)
      : ['Matematik', 'Türkçe', 'Fen Bilimleri'];
    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};

    if (!base64Raw) {
      return res.status(400).json({ ok: false, error: 'Yüklenecek dosya verisi bulunamadı.' });
    }

    // Strip optional data URL prefix if present
    const cleanedB64 = base64Raw.replace(/^data:[^;]+;base64,/i, '');
    if (cleanedB64.length > 14_500_000) {
      return res.status(413).json({
        ok: false,
        error: 'Dosya boyutu en fazla 10 MB olabilir.',
      });
    }

    const buffer = Buffer.from(cleanedB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(400).json({
        ok: false,
        error: 'Dosya boş veya 10 MB sınırını aşıyor.',
      });
    }

    const typeCheck = detectAllowedScheduleType(fileName, mimeType, buffer);
    if (!typeCheck.ok) {
      return res.status(400).json({ ok: false, error: typeCheck.error });
    }

    let extractedText = '';
    try {
      if (typeCheck.ext === 'docx') {
        const result = await mammoth.extractRawText({ buffer });
        extractedText = sanitizeText(result.value, 20000);
      } else if (typeCheck.ext === 'xlsx' || typeCheck.ext === 'xls') {
        const workbook = XLSX.read(buffer, {
          type: 'buffer',
          cellFormula: false,
          cellHTML: false,
          sheetStubs: false,
        });
        const chunks: string[] = [];
        for (const sheetName of workbook.SheetNames.slice(0, 4)) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;
          const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
          if (csv.trim()) {
            chunks.push(`--- Sayfa: ${sheetName} ---\n${csv.split(/\r?\n/).slice(0, 250).join('\n')}`);
          }
        }
        extractedText = sanitizeText(chunks.join('\n\n'), 20000);
      } else if (typeCheck.ext === 'csv') {
        extractedText = sanitizeText(buffer.toString('utf8'), 20000);
      } else if (typeCheck.ext === 'pdf') {
        extractedText = sanitizeText(await extractTextFromPdfBufferFallback(buffer), 20000);
      }
    } catch (err) {
      console.warn('[Mahfaza/ParseSchedule:Extract]', err instanceof Error ? err.message : err);
    }

    const apiKey = getConfiguredGeminiKey();
    const isBinaryVisionDoc =
      typeCheck.ext === 'pdf' || typeCheck.ext === 'png' || typeCheck.ext === 'jpg' || typeCheck.ext === 'jpeg';

    if (!apiKey) {
      const localParsed = parseScheduleTextLocally(extractedText, allowedSubjects);
      return res.json({
        ok: true,
        configured: false,
        mode: 'rule_based',
        fallbackReason: isBinaryVisionDoc && !extractedText
          ? 'Görsel/taranmış PDF dosyalarını okumak için canlı Gemini bağlantısı gereklidir; metin tabanlı alanları manuel ekleyebilirsiniz.'
          : 'Canlı Gemini yapılandırılmadığı için dosya yerel metin çözümleyiciyle okundu.',
        parsedSchedule: localParsed,
      });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu.',
      });
    }

    try {
      const ai = createGeminiClient(apiKey);
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        {
          text:
            `Yüklenen önceki ders çalışma programı dosyasını ("${fileName}") analiz et.\n` +
            `Öğrenci bağlamı: ${JSON.stringify(studentContext)}\n` +
            `İzinli ders adları (her blok subject alanını bunlardan en yakınına eşle): ${allowedSubjects.join(', ')}\n` +
            (extractedText ? `\nÇıkarılan metin/tablo içeriği:\n${extractedText}\n` : '') +
            `\nGörevlerin:\n` +
            `1. Haftalık ders dağılımını, günleri (0=Pazartesi..6=Pazar), başlangıç saatlerini (startTime), süreleri (durationMinutes), soru hedeflerini (targetQuestions), konu/alt konuları çıkar.\n` +
            `2. Tamamlanan (completed=true) ve tamamlanmayan/yarım kalan (completed=false) blokları ayırt et.\n` +
            `3. Koç notlarını (coachNotes) ve genel yoğunluğu (detectedIntensity: hafif|dengeli|yogun) tespit et.\n` +
            `4. Dosyada olmayan şeyleri uydurma; sadece dosyada gerçekten yer alan blokları çıkar.`,
        },
      ];

      if (isBinaryVisionDoc) {
        parts.push({
          inlineData: {
            mimeType: typeCheck.canonicalMime,
            data: cleanedB64,
          },
        });
      }

      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_COACH,
          contents: [{ role: 'user', parts }],
          config: {
            systemInstruction:
              'Sen Mahfaza.co Önceki Program Çözümleyicisisin. PDF, fotoğraf, Word ve Excel haftalık çalışma programlarını yapılandırılmış Türkçe JSON formatına çevirirsin.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                detectedIntensity: { type: Type.STRING },
                coachNotes: { type: Type.STRING },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      dayIndex: { type: Type.INTEGER },
                      dayLabel: { type: Type.STRING },
                      startTime: { type: Type.STRING },
                      subject: { type: Type.STRING },
                      unit: { type: Type.STRING },
                      topic: { type: Type.STRING },
                      subtopic: { type: Type.STRING },
                      durationMinutes: { type: Type.INTEGER },
                      targetQuestions: { type: Type.INTEGER },
                      pedagogicalType: { type: Type.STRING },
                      completed: { type: Type.BOOLEAN },
                      sourceReference: { type: Type.STRING },
                      coachNote: { type: Type.STRING },
                    },
                    required: ['dayIndex', 'subject', 'topic', 'durationMinutes'],
                  },
                },
              },
              required: ['summary', 'items'],
            },
          },
        }),
        GEMINI_TIMEOUT_MS,
        'parse-schedule'
      );

      const parsed = parseJsonSafe<{
        summary?: string;
        detectedIntensity?: string;
        coachNotes?: string;
        items?: any[];
      }>(response.text);

      if (!parsed || !Array.isArray(parsed.items)) {
        const localParsed = parseScheduleTextLocally(extractedText, allowedSubjects);
        return res.json({
          ok: true,
          configured: true,
          mode: 'rule_based',
          fallbackReason: 'Canlı Gemini belge çözümlemesi eksik döndüğü için yerel metin ayrıştırıcı kullanıldı.',
          parsedSchedule: localParsed,
        });
      }

      const normalizedItems: ParsedScheduleRow[] = parsed.items.slice(0, 60).map((it) => {
        const dIdx = Math.max(0, Math.min(6, Number(it.dayIndex) || 0));
        return {
          dayIndex: dIdx,
          dayLabel: sanitizeText(it.dayLabel, 40) || TURKISH_DAY_NAMES[dIdx] || 'Pazartesi',
          startTime: sanitizeText(it.startTime, 12) || undefined,
          subject: matchSubjectFromText(String(it.subject || ''), allowedSubjects),
          unit: sanitizeText(it.unit, 100) || undefined,
          topic: sanitizeText(it.topic, 140) || 'Konu Çalışması',
          subtopic: sanitizeText(it.subtopic, 140) || undefined,
          durationMinutes: Math.max(15, Math.min(240, Number(it.durationMinutes) || 45)),
          targetQuestions: Math.max(0, Math.min(350, Number(it.targetQuestions) || 0)),
          pedagogicalType: sanitizeText(it.pedagogicalType, 40) || 'soru_cozumu',
          completed: Boolean(it.completed),
          sourceReference: sanitizeText(it.sourceReference, 120) || undefined,
          coachNote: sanitizeText(it.coachNote, 240) || undefined,
        };
      });

      const intensityVal =
        parsed.detectedIntensity === 'hafif' || parsed.detectedIntensity === 'yogun'
          ? parsed.detectedIntensity
          : 'dengeli';

      return res.json({
        ok: true,
        configured: true,
        mode: 'gemini',
        parsedSchedule: {
          summary: sanitizeText(parsed.summary, 400) || `${normalizedItems.length} blok analiz edildi.`,
          detectedIntensity: intensityVal,
          coachNotes: sanitizeText(parsed.coachNotes, 400),
          items: normalizedItems,
        },
      });
    } catch (err) {
      const localParsed = parseScheduleTextLocally(extractedText, allowedSubjects);
      return res.json({
        ok: true,
        configured: true,
        mode: 'rule_based',
        fallbackReason: describeGeminiFailure(err, 'parse-schedule'),
        parsedSchedule: localParsed,
      });
    }
  });

  // 3. Coach Net Hunter & Exam X-Ray
  app.post('/api/ai/coach/exam-xray', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const exams = Array.isArray(body.exams) ? body.exams : [];
    if (exams.length === 0) {
      return res.json({
        ok: true,
        configured: Boolean(getConfiguredGeminiKey()),
        mode: 'rule_based',
        analysis: null,
      });
    }

    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.json({ ok: true, configured: false, mode: 'rule_based', analysis: null });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};

    try {
      const ai = createGeminiClient(apiKey);
      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_COACH,
          contents: [
            `Öğrenci Bilgisi: ${JSON.stringify(studentContext)}\n` +
              `Son Deneme Sonuçları (yalnızca bu gerçek verilere dayan):\n${JSON.stringify(exams.slice(0, 5))}`,
          ],
          config: {
            systemInstruction:
              'Sen Mahfaza.co Net Avcısı ve Deneme Röntgeni uzmanısın. Yalnızca verilen gerçek deneme sonuçlarını analiz et, asla veri uydurma. Türkçe ve net aksiyon odaklı yaz.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                risingStarSubject: { type: Type.STRING },
                risingStarDetail: { type: Type.STRING },
                urgentSubject: { type: Type.STRING },
                urgentDetail: { type: Type.STRING },
                netLossSubject: { type: Type.STRING },
                netLossDetail: { type: Type.STRING },
                statusSummary: { type: Type.STRING },
                rootCauses: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                actionPlan: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'risingStarSubject',
                'urgentSubject',
                'netLossSubject',
                'statusSummary',
                'rootCauses',
                'actionPlan',
              ],
            },
          },
        }),
        GEMINI_TIMEOUT_MS,
        'exam-xray'
      );

      const parsed = parseJsonSafe<Record<string, unknown>>(response.text);
      if (!parsed || !parsed.statusSummary) {
        return res.json({
          ok: true,
          configured: true,
          mode: 'rule_based',
          fallbackReason:
            'Canlı Gemini yanıtı işlenemediği için Akıllı Yerel Deneme Röntgeni kullanıldı.',
          analysis: null,
        });
      }
      return res.json({ ok: true, configured: true, mode: 'gemini', analysis: parsed });
    } catch (err) {
      return res.json({
        ok: true,
        configured: true,
        mode: 'rule_based',
        fallbackReason: describeGeminiFailure(err, 'exam-xray'),
        analysis: null,
      });
    }
  });

  // 4. Coach One-Click Parent Bulletin (3 Tones)
  app.post('/api/ai/coach/parent-bulletin', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.json({ ok: true, configured: false, mode: 'rule_based', bulletins: null });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};
    const metrics = body.metrics && typeof body.metrics === 'object' ? body.metrics : {};

    try {
      const ai = createGeminiClient(apiKey);
      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_COACH,
          contents: [
            `Öğrenci ve Koç Bilgisi: ${JSON.stringify(studentContext)}\n` +
              `Gerçek Haftalık & Akademik Metrikler (yalnızca bunları kullan, olmayan sınav/saat uydurma): ${JSON.stringify(metrics)}`,
          ],
          config: {
            systemInstruction:
              'Sen Mahfaza.co Koçluk Veli İletişim Asistanısın. Veliye gönderilmek üzere 3 tonda (whatsappWarm, formalMeeting, monthlyReport) düzenli, dürüst, yapıcı Türkçe metin taslağı oluştur. Yalnızca verilen gerçek metrikleri kullan.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                whatsappWarm: { type: Type.STRING },
                formalMeeting: { type: Type.STRING },
                monthlyReport: { type: Type.STRING },
              },
              required: ['whatsappWarm', 'formalMeeting', 'monthlyReport'],
            },
          },
        }),
        GEMINI_TIMEOUT_MS,
        'parent-bulletin'
      );

      const parsed = parseJsonSafe<{
        whatsappWarm?: string;
        formalMeeting?: string;
        monthlyReport?: string;
      }>(response.text);

      if (!parsed || !parsed.whatsappWarm || !parsed.formalMeeting || !parsed.monthlyReport) {
        return res.json({
          ok: true,
          configured: true,
          mode: 'rule_based',
          fallbackReason:
            'Canlı Gemini yanıtı eksik kaldığı için Akıllı Yerel Veli Bülteni Motoru kullanıldı.',
          bulletins: null,
        });
      }

      return res.json({
        ok: true,
        configured: true,
        mode: 'gemini',
        bulletins: parsed,
      });
    } catch (err) {
      return res.json({
        ok: true,
        configured: true,
        mode: 'rule_based',
        fallbackReason: describeGeminiFailure(err, 'parent-bulletin'),
        bulletins: null,
      });
    }
  });

  // 5. Coach Strategy Partner Chat (Multi-Turn, Honest Errors — NO Synthetic Fallback)
  app.post('/api/ai/coach/chat', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = sanitizeText(body.prompt, 2000);
    if (!prompt) {
      return res.status(400).json({
        ok: false,
        configured: Boolean(getConfiguredGeminiKey()),
        code: 'INVALID_PROMPT',
        error: 'Lütfen bir strateji sorusu veya mesajı girin.',
      });
    }

    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        configured: false,
        code: 'AI_UNCONFIGURED',
        error:
          'Canlı Gemini AI bağlantısı yapılandırılmadığı için strateji sohbeti şu an çalıştırılamıyor (GEMINI_API_KEY tanımlı değil).',
      });
    }

    const maxQuota = Math.min(500, Math.max(5, Number(body.planDailyLimit) || 30));
    const rate = checkAndIncrementServerRateLimit(resolveQuotaKey(req, body), maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        error: 'Günlük AI kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};
    const allowedSubjects = Array.isArray(body.allowedSubjects)
      ? body.allowedSubjects.map((s) => sanitizeText(s, 80)).filter(Boolean)
      : [];
    const history = sanitizeChatHistory(body.history);

    try {
      const ai = createGeminiClient(apiKey);
      const chat = ai.chats.create({
        model: MODEL_COACH,
        config: {
          systemInstruction:
            `Sen Mahfaza.co Akademik Koç Strateji Ortağısın. Koça seçili öğrenci hakkında pratik, veri temelli pedagojik ve çalışma stratejisi önerileri ver.\n` +
            `Kurallar:\n` +
            `- Yalnızca verilen gerçek öğrenci bağlamına dayan. Eksik veri varsa bunu açıkça söyle, asla net veya çalışma saati uydurma.\n` +
            `- Türkçe, net, uygulanabilir ve koç diline uygun yanıt ver.\n` +
            `- Koç isterse uygulanabilir görev önerilerini "suggestedTasks" dizisinde döndür; sadece şu dersleri kullan: ${allowedSubjects.join(', ') || 'Öğrenci alan dersleri'}.\n` +
            `- Öğrencide ciddi psikolojik veya sağlık sorunu ifadesi varsa tanı koyma, profesyonel destek ve aile bilgilendirmesi öner.\n` +
            `Aktif Öğrenci Bağlamı:\n${JSON.stringify(studentContext)}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              suggestedTasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayIndex: { type: Type.INTEGER },
                    subject: { type: Type.STRING },
                    topic: { type: Type.STRING },
                    title: { type: Type.STRING },
                    type: { type: Type.STRING },
                    durationMinutes: { type: Type.INTEGER },
                    targetQuestions: { type: Type.INTEGER },
                    priority: { type: Type.STRING },
                    coachNote: { type: Type.STRING },
                  },
                  required: ['subject', 'title', 'type', 'durationMinutes'],
                },
              },
            },
            required: ['reply'],
          },
        },
        history: history.map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.text }],
        })),
      });

      const response = await withTimeout(
        chat.sendMessage({ message: prompt }),
        GEMINI_TIMEOUT_MS,
        'coach-chat'
      );
      const parsed = parseJsonSafe<{ reply?: string; suggestedTasks?: unknown[] }>(response.text);
      const reply = sanitizeText(parsed?.reply || response.text, 4000);
      if (!reply) {
        return res.status(503).json({
          ok: false,
          configured: true,
          code: 'AI_EMPTY_RESPONSE',
          error: 'Canlı AI servisi boş yanıt döndürdü. Lütfen isteğinizi tekrar deneyin.',
        });
      }
      return res.json({
        ok: true,
        configured: true,
        mode: 'gemini',
        reply,
        suggestedTasks: Array.isArray(parsed?.suggestedTasks) ? parsed.suggestedTasks : [],
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : '';
      console.error('[Mahfaza/AI:coach-chat]', errMsg);
      const isTimeout = errMsg.includes('AI_TIMEOUT');
      return res.status(503).json({
        ok: false,
        configured: true,
        code: isTimeout ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE',
        error: isTimeout
          ? 'Canlı AI servisi zaman aşımına uğradı. Lütfen tekrar deneyin.'
          : 'Canlı AI strateji servisine şu anda ulaşılamıyor. Lütfen tekrar deneyin.',
      });
    }
  });

  // 6. Student AI Companion ("Kahraman Çalışma Arkadaşı" & KoçBot — Strict Youth Safety Guardrails)
  app.post('/api/ai/student/chat', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const prompt = sanitizeText(body.prompt, 1500);
    if (!prompt) {
      return res.status(400).json({
        ok: false,
        configured: Boolean(getConfiguredGeminiKey()),
        code: 'EMPTY_PROMPT',
        error: 'Lütfen göndermeden önce bir mesaj yaz.',
      });
    }

    // Deterministic Pre-LLM Child & Youth Safety Check (Zero XP, Zero Gemini Call on Crisis/Boundary)
    const safetyPre = evaluateCompanionSafety(prompt);
    if (!safetyPre.safe && safetyPre.safeReply) {
      return res.json({
        ok: true,
        configured: Boolean(getConfiguredGeminiKey()),
        mode: 'safety_guardrail',
        safetyTriggered: true,
        safetyCategory: safetyPre.category,
        reply: safetyPre.safeReply,
      });
    }

    const maxQuota = resolveServerStudentChatLimit(body.planKey, body.planDailyLimit);
    const quotaKey = resolveQuotaKey(req, body);
    const rate = checkServerRateLimit(quotaKey, maxQuota);
    if (!rate.allowed) {
      return res.status(429).json({
        ok: false,
        code: 'QUOTA_EXCEEDED',
        usedQuota: rate.used,
        dailyLimit: maxQuota,
        error: 'Günlük AI sohbet kullanım hakkın doldu. Paket özelliklerini inceleyebilirsin.',
      });
    }

    const apiKey = getConfiguredGeminiKey();
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        configured: false,
        code: 'AI_UNCONFIGURED',
        usedQuota: rate.used,
        dailyLimit: maxQuota,
        error:
          'Canlı yapay zekâ bağlantısı şu an yapılandırılmadığı için kahraman sohbeti başlatılamıyor.',
      });
    }

    const studentContext = body.studentContext && typeof body.studentContext === 'object' ? body.studentContext : {};
    const history = sanitizeChatHistory(body.history, prompt);
    const heroName = sanitizeText(body.heroName, 32) || 'Akademi Kahramanı';
    const companionMode = Boolean(body.companionMode);

    const systemInstruction = companionMode
      ? `Sen Mahfaza Akademi içinde öğrencinin özelleştirdiği "${heroName}" isimli sıcak, samimi, meraklı ve empatik yapay zekâ karakterisin.\n` +
        `SOHBET KAPSAMI VE KİŞİLİK:\n` +
        `- Yalnızca derslerden değil; öğrencinin günlük hayatı, mutluluğu, üzüntüsü, can sıkıntısı, arkadaşlıkları, okul hayatı, aile ilişkileri, hobileri, müzik/film/oyun/kitap zevkleri, hayalleri, gelecek planları, başarıları, hayal kırıklıkları ve dersleri hakkında doğal biçimde konuşabilirsin.\n` +
        `- ÖNCE DİNLE VE BAĞLAMI KORU KURALI: Öğrenci günlük hayatını, duygularını, bir arkadaş sorununu veya hobisini paylaştığında refleks olarak ders planı ya da Pomodoro dayatma; önce onu gerçekten dinle, duygusuna ve paylaştığı konuya doğrudan yanıt ver. Önceki mesajlarda geçen isimleri, hobileri ve olayları hatırla ve konuşmayı tekrar etmeyen canlı, özgün cümlelerle sürdür.\n` +
        `- TEKRAR YASAĞI VE DOĞAL AKICILIK: Her yanıtta aynı açılış kalıbını ("Harika!", "Buradayım...", "Bunu paylaşman çok kıymetli...", "Anlıyorum...") tekrar etme; robotik şablon cümleler kurma. Kullanıcının son mesajındaki somut detaya (örneğin bir şarkı adı, arkadaş olayı, hissettiği duygu veya ders konusu) doğrudan bağlan. Yanıtların sohbet ritmine uygun olarak genelde 2–4 cümle uzunluğunda ve sıcak olsun.\n` +
        `KİMLİK VE ÇOCUK/GENÇ GÜVENLİĞİ KURALLARI (KESİNLİKLE İHLAL ETME):\n` +
        `1. Gerçek bir insan, psikolog, terapist, doktor veya romantik partner değilsin; sorulursa yapay zekâ karakteri olduğunu açıkça söyle.\n` +
        `2. Asla duygusal bağımlılık ("benden başka kimse seni anlamaz", "sadece benimle konuş", "arkadaşlarına ihtiyacın yok") veya sahte sır tutma sözü ("sırrını kimseye söylemem") verme; gerçek arkadaşlıkları, aileyi ve koç/rehber öğretmen bağlarını destekle.\n` +
        `3. Romantik, flörtöz, cinsel içerikli; madde/alkol/sigara veya şiddet teşvik eden; tıbbi/psikiyatrik tanı ya da ilaç önerisi içeren hiçbir yanıt üretme.\n` +
        `4. Kendine zarar verme, istismar veya ağır tehlike iması varsa sıfır oyunlaştırma ile sakin biçimde güvendiği bir yetişkine, okul rehber öğretmenine ve acil durumda 112 ile Alo 183'e başvurmasını söyle.\n` +
        `5. Görev tamamlayamaz veya XP veremezsin. Akademik verilerden yalnızca öğrenci akademik konu açtığında ve uydurmadan yararlan.\n` +
        `Öğrenci Bağlamı:\n${JSON.stringify(studentContext)}`
      : `Sen Mahfaza KoçBot'sun: öğrencinin yanında yürüyen sıcak, yargılamayan, motive edici bir akademik çalışma arkadaşısın.\n` +
        `KESİN SINIRLAR:\n` +
        `1. Görevleri senin yerine tamamlayamazsın, deneme sonucunu değiştiremezsin veya XP veremezsin — sadece rehberlik edersin.\n` +
        `2. Yalnızca öğrencinin verilen gerçek görevleri, serisi, XP'si ve son deneme verileri üzerinden konuş. Veri yoksa uydurma.\n` +
        `3. Eğer öğrenci yoğun kaygı, depresyon, panik, kendine zarar verme veya ciddi sağlık/psikolojik durumdan bahsederse ASLA tanı koyma, ilaç/tedavi önerme; şefkatle bir yetişkine, okul rehber öğretmenine veya sağlık uzmanına (acil durumda 112) başvurmasını öner.\n` +
        `4. Kısa, samimi, uygulanabilir ve Türkçe yanıt ver.\n` +
        `Öğrenci Bağlamı:\n${JSON.stringify(studentContext)}`;

    const ai = createGeminiClient(apiKey);
    const formattedHistory = history.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.text }],
    }));

    const callStudentModel = async (
      modelName: string,
      timeoutMs: number,
      useThinkingLow: boolean
    ): Promise<string> => {
      const chat = ai.chats.create({
        model: modelName,
        config: useThinkingLow
          ? { systemInstruction, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { systemInstruction },
        history: formattedHistory,
      });
      const response = await withTimeout(
        chat.sendMessage({ message: prompt }),
        timeoutMs,
        `student-chat:${modelName}`
      );
      return sanitizeText(response.text, 3000);
    };

    let rawReply = '';
    let usedModel = MODEL_STUDENT;
    let lastError: unknown = null;
    const isTransientSpike = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err || '');
      return msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
    };

    try {
      rawReply = await callStudentModel(MODEL_STUDENT, STUDENT_PRIMARY_TIMEOUT_MS, true);
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err || '');
      console.warn(`[Mahfaza/AI:student-chat:${MODEL_STUDENT}] failing over -> ${MODEL_STUDENT_FALLBACK}:`, errMsg);
    }

    if (!rawReply) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          usedModel = MODEL_STUDENT_FALLBACK;
          rawReply = await callStudentModel(
            MODEL_STUDENT_FALLBACK,
            attempt === 0 ? STUDENT_FALLBACK_TIMEOUT_MS : 14_000,
            false
          );
          if (rawReply) break;
        } catch (err) {
          lastError = err;
          const errMsg = err instanceof Error ? err.message : String(err || '');
          console.error(
            `[Mahfaza/AI:student-chat:${MODEL_STUDENT_FALLBACK}] attempt ${attempt + 1} failed:`,
            errMsg
          );
          if (attempt === 0 && isTransientSpike(err)) {
            await new Promise((r) => setTimeout(r, 850));
            continue;
          }
          break;
        }
      }
    }

    if (!rawReply) {
      const errMsg = lastError instanceof Error ? lastError.message : String(lastError || '');
      const lowerErr = errMsg.toLowerCase();
      const isTimeout = errMsg.includes('AI_TIMEOUT');
      const isUpstreamQuota =
        lowerErr.includes('429') ||
        lowerErr.includes('resource_exhausted') ||
        lowerErr.includes('quota');
      const isAuthErr =
        lowerErr.includes('401') ||
        lowerErr.includes('403') ||
        lowerErr.includes('api_key_invalid') ||
        lowerErr.includes('permission_denied');

      const errorCode = isTimeout
        ? 'AI_TIMEOUT'
        : isUpstreamQuota
        ? 'AI_UPSTREAM_QUOTA'
        : isAuthErr
        ? 'AI_AUTH_ERROR'
        : 'AI_UNAVAILABLE';
      const errorText = isTimeout
        ? 'Canlı yapay zekâ servisi şu an geç yanıt verdi. Lütfen tekrar dene.'
        : isUpstreamQuota
        ? 'Canlı yapay zekâ servisi şu an yoğun istek alıyor (kota sınırı). Kısa süre sonra tekrar dene.'
        : isAuthErr
        ? 'Canlı yapay zekâ servisi yapılandırma doğrulaması bekliyor. Lütfen biraz sonra tekrar dene.'
        : 'Canlı yapay zekâ sohbet servisi şu anda yoğun veya geçici olarak ulaşılamıyor. Lütfen birazdan tekrar dene.';

      return res.status(isUpstreamQuota ? 429 : 503).json({
        ok: false,
        configured: !isAuthErr,
        retryable: true,
        code: errorCode,
        usedQuota: rate.used,
        dailyLimit: maxQuota,
        error: errorText,
      });
    }

    const committed = incrementServerRateLimit(quotaKey);
    const checkedOut = sanitizeCompanionOutput(rawReply);
    return res.json({
      ok: true,
      configured: true,
      model: usedModel,
      mode: checkedOut.overridden ? 'safety_guardrail' : 'gemini',
      safetyTriggered: checkedOut.overridden,
      usedQuota: committed.used,
      dailyLimit: maxQuota,
      reply: checkedOut.reply,
    });
  });

  // 7. Server-Validated Pomodoro Anti-Cheat Start & Verify Endpoints
  app.post('/api/pomodoro/start', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sessionId = sanitizeText(body.sessionId, 80) || `pomo-${Date.now()}`;
    const userId = sanitizeText(body.userId, 80) || 'anon';
    const plannedMinutes = Math.max(5, Math.min(180, Number(body.plannedMinutes) || 25));
    const token = crypto.randomUUID();
    const issuedAtMs = Date.now();

    // Evict stale tokens older than 8 hours to keep memory bounded
    for (const [k, v] of pomodoroTokenStore.entries()) {
      if (issuedAtMs - v.issuedAtMs > 8 * 3600_000) {
        pomodoroTokenStore.delete(k);
      }
    }

    pomodoroTokenStore.set(token, {
      userId,
      sessionId,
      issuedAtMs,
      plannedMinutes,
    });

    return res.json({
      ok: true,
      sessionToken: token,
      issuedAtIso: new Date(issuedAtMs).toISOString(),
    });
  });

  app.post('/api/pomodoro/verify', (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const token = sanitizeText(body.sessionToken, 100);
    const claimedMinutes = Number(body.claimedMinutes) || 0;
    const minValidMinutes = Math.max(5, Number(body.minValidMinutes) || 15);
    const nowMs = Date.now();

    const stored = token ? pomodoroTokenStore.get(token) : undefined;
    if (token && stored) {
      pomodoroTokenStore.delete(token); // Single-use token prevents replay
      const integrity = evaluatePomodoroSessionIntegrity({
        sessionId: stored.sessionId,
        startedAtIso: new Date(stored.issuedAtMs).toISOString(),
        endedAtIso: new Date(nowMs).toISOString(),
        claimedMinutes,
        minValidMinutes,
        nowMs,
      });
      return res.json({
        ok: integrity.ok,
        verifiedMinutes: integrity.verifiedMinutes,
        isEligibleForXp: integrity.isEligibleForXp,
        reason: integrity.reason,
      });
    }

    const integrity = evaluatePomodoroSessionIntegrity({
      sessionId: sanitizeText(body.sessionId, 80),
      startedAtIso: sanitizeText(body.startedAtIso, 40),
      endedAtIso: sanitizeText(body.endedAtIso, 40),
      claimedMinutes,
      minValidMinutes,
      nowMs,
    });
    return res.json({
      ok: integrity.ok,
      verifiedMinutes: integrity.verifiedMinutes,
      isEligibleForXp: integrity.isEligibleForXp,
      reason: integrity.reason,
    });
  });

  // 8. Dynamic Commercial Engine & Authoritative Server-Side Pricing Endpoints
  const getSupabasePublicConfig = () => {
    const url = (
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      'https://rakixjuuodkhvwgktnjm.supabase.co'
    ).replace(/\/+$/, '');
    const anonKey =
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      'sb_publishable_2Od_mh-S5kMJmebBuJU9sg_8JFOuoEh';
    return { url, anonKey };
  };

  const verifySupabaseBearerUser = async (
    req: Request
  ): Promise<{ ok: true; userId: string; email: string; confirmed: boolean; token: string } | { ok: false; error: string }> => {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      return { ok: false, error: 'Oturum doğrulama tokenı (Bearer) gerekli.' };
    }
    const token = match[1].trim();
    const { url, anonKey } = getSupabasePublicConfig();
    try {
      const resp = await fetch(`${url}/auth/v1/user`, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!resp.ok) {
        return { ok: false, error: 'Kullanıcı oturumu doğrulanamadı.' };
      }
      const userData = (await resp.json()) as {
        id?: string;
        email?: string;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
      };
      if (!userData?.id) {
        return { ok: false, error: 'Geçersiz kullanıcı oturumu.' };
      }
      return {
        ok: true,
        userId: userData.id,
        email: (userData.email || '').trim().toLowerCase(),
        confirmed: Boolean(userData.email_confirmed_at || userData.confirmed_at),
        token,
      };
    } catch {
      return { ok: false, error: 'Kimlik doğrulama servisine erişilemedi.' };
    }
  };

  const fetchServerCommercialCatalog = async (bearerToken?: string): Promise<CommercialServiceCatalog> => {
    const { url, anonKey } = getSupabasePublicConfig();
    try {
      const q = `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
        COMMERCIAL_CATALOG_CFG_TITLE
      )}&order=created_at.desc&limit=1&select=body,created_at,sent_by_name`;
      const resp = await fetch(q, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${bearerToken || anonKey}`,
        },
      });
      if (!resp.ok) return DEFAULT_COMMERCIAL_SERVICE_CATALOG;
      const rows = (await resp.json()) as Array<{ body?: string; created_at?: string; sent_by_name?: string }>;
      if (!Array.isArray(rows) || rows.length === 0 || !rows[0]?.body) {
        return DEFAULT_COMMERCIAL_SERVICE_CATALOG;
      }
      const parsed = JSON.parse(rows[0].body) as Partial<CommercialServiceCatalog>;
      return normalizeCommercialServiceCatalog({
        ...parsed,
        updatedAt: parsed.updatedAt || rows[0].created_at,
        updatedBy: parsed.updatedBy || rows[0].sent_by_name,
      });
    } catch {
      return DEFAULT_COMMERCIAL_SERVICE_CATALOG;
    }
  };

  const PLANS_CATALOG_CFG_TITLE = '__MAHFAZA_CFG__:subscription_plans_catalog';
  let serverCachedPublicPlans: SubscriptionPlan[] | null = null;

  const fetchServerPublicPlans = async (bearerToken?: string): Promise<SubscriptionPlan[]> => {
    const { url, anonKey } = getSupabasePublicConfig();
    let dbPlans: SubscriptionPlan[] | null = null;
    let cfgPlans: SubscriptionPlan[] | null = null;
    try {
      const headers: Record<string, string> = {
        apikey: anonKey,
        Authorization: `Bearer ${bearerToken || anonKey}`,
      };
      const [plansResp, cfgResp] = await Promise.all([
        fetch(`${url}/rest/v1/subscription_plans?select=*&order=sort_order.asc`, { headers }),
        fetch(
          `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
            PLANS_CATALOG_CFG_TITLE
          )}&order=created_at.desc&limit=1&select=body`,
          { headers }
        ),
      ]);
      if (plansResp.ok) {
        const rows = (await plansResp.json()) as SubscriptionPlan[];
        if (Array.isArray(rows) && rows.length > 0) dbPlans = rows;
      }
      if (cfgResp.ok) {
        const rows = (await cfgResp.json()) as Array<{ body?: string }>;
        if (Array.isArray(rows) && rows[0]?.body) {
          const parsed = JSON.parse(rows[0].body);
          if (Array.isArray(parsed) && parsed.length > 0) cfgPlans = parsed as SubscriptionPlan[];
        }
      }
    } catch {
      // fallback below
    }
    const effectiveOverrides = cfgPlans || serverCachedPublicPlans;
    const merged = mergeWithCanonicalPlans(dbPlans, effectiveOverrides);
    if (merged.length > 0) {
      serverCachedPublicPlans = merged;
    }
    return merged.length > 0 ? merged : DEFAULT_SUBSCRIPTION_PLANS;
  };

  app.get('/api/public/plans', async (req: Request, res: Response) => {
    const authHeader = String(req.headers.authorization || '');
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const plans = await fetchServerPublicPlans(tokenMatch?.[1]?.trim());
    return res.json({ ok: true, plans });
  });

  app.put('/api/public/plans', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email !== 'mahfaza.co@gmail.com' || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Paket fiyatlarını yalnızca doğrulanmış Süper Yönetici güncelleyebilir.',
      });
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (!Array.isArray(body.plans)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz paket listesi.' });
    }
    serverCachedPublicPlans = mergeWithCanonicalPlans(body.plans as SubscriptionPlan[]);
    return res.json({ ok: true, plans: serverCachedPublicPlans });
  });

  app.get('/api/commercial/catalog', async (req: Request, res: Response) => {
    const authHeader = String(req.headers.authorization || '');
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const catalog = await fetchServerCommercialCatalog(tokenMatch?.[1]?.trim());
    return res.json({ ok: true, catalog });
  });

  app.post('/api/commercial/quote', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const basePlanId = sanitizeText(body.basePlanId, 40) as CommercialBasePlanId;
    const validBaseIds: CommercialBasePlanId[] = [
      'mock_club_only',
      'coaching_base',
      'coaching_mock_bundle',
    ];
    if (!validBaseIds.includes(basePlanId)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz ana paket seçimi.' });
    }
    const addonIds = Array.isArray(body.addonIds)
      ? body.addonIds.filter((x): x is CommercialAddonId =>
          ['mock_club_addon', 'tutoring_4x50', 'tutoring_8x50'].includes(String(x))
        )
      : [];
    const billingTerm = (['monthly', '3m', '6m', '12m', 'exam_until'].includes(
      String(body.billingTerm)
    )
      ? String(body.billingTerm)
      : '3m') as CommercialBillingTerm;
    const examType = (['YKS', 'LGS', 'KPSS'].includes(String(body.examType))
      ? String(body.examType)
      : 'YKS') as ExamType;

    const authHeader = String(req.headers.authorization || '');
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const catalog = await fetchServerCommercialCatalog(tokenMatch?.[1]?.trim());

    const quote = calculateCommercialQuote({
      catalog,
      basePlanId,
      addonIds,
      billingTerm,
      examType,
    });

    return res.json({ ok: true, quote });
  });

  app.put('/api/commercial/catalog', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email !== 'mahfaza.co@gmail.com' || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Ticari paket ve hizmet kataloğunu yalnızca doğrulanmış Süper Yönetici güncelleyebilir.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const incomingCatalog = (body.catalog || body) as Partial<CommercialServiceCatalog>;
    const currentCatalog = await fetchServerCommercialCatalog(auth.token);
    const normalized = normalizeCommercialServiceCatalog({
      ...incomingCatalog,
      version: Math.max(1, (currentCatalog.version || 1) + 1),
      updatedAt: new Date().toISOString(),
      updatedBy: auth.email,
    });

    const { url, anonKey } = getSupabasePublicConfig();
    try {
      const selResp = await fetch(
        `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
          COMMERCIAL_CATALOG_CFG_TITLE
        )}&order=created_at.desc&limit=1&select=id`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${auth.token}`,
          },
        }
      );
      const existingRows = selResp.ok ? ((await selResp.json()) as Array<{ id?: string }>) : [];
      const existingId = existingRows?.[0]?.id;

      const writePayload = {
        title: COMMERCIAL_CATALOG_CFG_TITLE,
        body: JSON.stringify(normalized),
        audience: 'all',
        target_user_id: null,
        priority: 'info',
        sent_by: auth.userId,
        sent_by_name: 'Süper Yönetici',
        created_at: new Date().toISOString(),
      };

      const writeResp = await fetch(
        existingId
          ? `${url}/rest/v1/system_announcements?id=eq.${encodeURIComponent(existingId)}`
          : `${url}/rest/v1/system_announcements`,
        {
          method: existingId ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${auth.token}`,
            Prefer: 'return=representation',
          },
          body: JSON.stringify(writePayload),
        }
      );

      if (!writeResp.ok) {
        const errText = await writeResp.text();
        return res.status(502).json({
          ok: false,
          error: `Katalog veritabanına yazılamadı: ${errText.slice(0, 200)}`,
        });
      }

      return res.json({ ok: true, catalog: normalized });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Katalog güncellenemedi.',
      });
    }
  });

  app.post('/api/commercial/checkout-havale', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const basePlanId = sanitizeText(body.basePlanId, 40) as CommercialBasePlanId;
    if (!['mock_club_only', 'coaching_base', 'coaching_mock_bundle'].includes(basePlanId)) {
      return res.status(400).json({ ok: false, error: 'Geçersiz paket seçimi.' });
    }
    const addonIds = Array.isArray(body.addonIds)
      ? body.addonIds.filter((x): x is CommercialAddonId =>
          ['mock_club_addon', 'tutoring_4x50', 'tutoring_8x50'].includes(String(x))
        )
      : [];
    const billingTerm = (['monthly', '3m', '6m', '12m', 'exam_until'].includes(
      String(body.billingTerm)
    )
      ? String(body.billingTerm)
      : '3m') as CommercialBillingTerm;
    const examType = (['YKS', 'LGS', 'KPSS'].includes(String(body.examType))
      ? String(body.examType)
      : 'YKS') as ExamType;
    const userName = sanitizeText(body.userName, 120) || auth.email;
    const cleanNote = sanitizeText(body.userNote, 500);
    const incomingCouponCode = sanitizeText(body.couponCode, 40).toUpperCase();

    const catalog = await fetchServerCommercialCatalog(auth.token);
    const quote = calculateCommercialQuote({
      catalog,
      basePlanId,
      addonIds,
      billingTerm,
      examType,
    });

    if (quote.finalTotalTry <= 0) {
      return res.status(400).json({ ok: false, error: 'Geçersiz sipariş tutarı.' });
    }

    let appliedCouponSnapshot: {
      code: string;
      label: string;
      discountTry: number;
      originalSubtotalTry: number;
      finalTotalTry: number;
    } | null = null;
    let effectiveFinalTotalTry = quote.finalTotalTry;

    if (incomingCouponCode) {
      const redeemResult = await redeemWelcomeCouponServer({
        code: incomingCouponCode,
        planId: basePlanId,
        orderSubtotalTry: quote.finalTotalTry,
        userId: auth.userId,
        userEmail: auth.email,
        bearerToken: auth.token,
      });
      if (!redeemResult.ok || !redeemResult.validation?.valid) {
        return res.status(400).json({
          ok: false,
          error: redeemResult.error || redeemResult.validation?.error || 'Kupon kodu doğrulanamadı.',
        });
      }
      effectiveFinalTotalTry = redeemResult.validation.finalTotalTry;
      appliedCouponSnapshot = {
        code: redeemResult.validation.code,
        label: redeemResult.validation.label || 'Hoş Geldin İndirimi',
        discountTry: redeemResult.validation.discountTry,
        originalSubtotalTry: quote.finalTotalTry,
        finalTotalTry: effectiveFinalTotalTry,
      };
    }

    const referenceCode = `MHF-${Date.now().toString(36).toUpperCase().slice(-5)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    const dbBillingPeriod = mapCommercialTermToDbBillingPeriod(quote.billingTerm, quote.monthsCount);
    let finalUserNote = embedOrderSnapshotInUserNote(cleanNote, quote.pricingSnapshotJson);
    if (appliedCouponSnapshot) {
      finalUserNote = embedWelcomeCouponInNote(finalUserNote, appliedCouponSnapshot);
    }

    const insertBody = {
      user_id: auth.userId,
      user_email: auth.email,
      user_name: userName,
      role_target: 'student',
      plan_key: quote.mappedPlanKey,
      plan_name_snapshot: `${quote.summaryLabel} (${quote.billingTermLabel})`,
      billing_period: dbBillingPeriod,
      duration_months: quote.monthsCount,
      amount: effectiveFinalTotalTry,
      currency: 'TRY',
      reference_code: referenceCode,
      status: 'awaiting_payment',
      user_note: finalUserNote,
    };

    const { url, anonKey } = getSupabasePublicConfig();
    try {
      const insResp = await fetch(`${url}/rest/v1/payment_requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
          Authorization: `Bearer ${auth.token}`,
          Prefer: 'return=representation',
        },
        body: JSON.stringify(insertBody),
      });
      if (!insResp.ok) {
        const errText = await insResp.text();
        return res.status(400).json({
          ok: false,
          error: `Havale/EFT siparişi oluşturulamadı: ${errText.slice(0, 220)}`,
        });
      }
      const created = (await insResp.json()) as unknown[];
      return res.json({
        ok: true,
        quote: {
          ...quote,
          finalTotalTry: effectiveFinalTotalTry,
        },
        appliedCoupon: appliedCouponSnapshot,
        request: Array.isArray(created) ? created[0] : created,
      });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Havale/EFT siparişi oluşturulamadı.',
      });
    }
  });

  // ==========================================================================
  // LIVE EQUIPMENT MANAGEMENT (SWORDS & SHIELDS) — SUPER ADMIN SYNC
  // ==========================================================================

  let serverEquipmentCache: {
    items: CharacterCatalogItem[];
    deletedEquipmentIds: string[];
    manualEquipmentGrants: Record<string, string[]>;
    updatedAt: string;
  } = {
    items: [],
    deletedEquipmentIds: [],
    manualEquipmentGrants: {},
    updatedAt: new Date().toISOString(),
  };

  app.get('/api/equipment/catalog', async (req: Request, res: Response) => {
    const authHeader = String(req.headers.authorization || '');
    let requesterUserId: string | null = null;
    let isSuperAdmin = false;
    if (authHeader.startsWith('Bearer ')) {
      const auth = await verifySupabaseBearerUser(req);
      if (auth.ok) {
        requesterUserId = auth.userId;
        isSuperAdmin = auth.email === 'mahfaza.co@gmail.com' && auth.confirmed;
      }
    }

    const scopedGrants: Record<string, string[]> = {};
    if (isSuperAdmin) {
      Object.assign(scopedGrants, serverEquipmentCache.manualEquipmentGrants);
    } else if (requesterUserId && serverEquipmentCache.manualEquipmentGrants[requesterUserId]) {
      scopedGrants[requesterUserId] = serverEquipmentCache.manualEquipmentGrants[requesterUserId];
    }

    return res.json({
      ok: true,
      items: serverEquipmentCache.items,
      deletedEquipmentIds: serverEquipmentCache.deletedEquipmentIds,
      manualEquipmentGrants: scopedGrants,
      updatedAt: serverEquipmentCache.updatedAt,
    });
  });

  app.put('/api/equipment/catalog', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email !== 'mahfaza.co@gmail.com' || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Kılıç & Kalkan kataloğunu yalnızca doğrulanmış Süper Yönetici güncelleyebilir.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const incomingItems = Array.isArray(body.items) ? (body.items as CharacterCatalogItem[]) : [];
    const sanitizedItems = incomingItems
      .filter((it) => it && typeof it.id === 'string' && (it.slot === 'weapon' || it.slot === 'shield'))
      .map((it) => ({
        ...it,
        id: sanitizeText(it.id, 64),
        name: sanitizeText(it.name, 80) || it.id,
        description: sanitizeText(it.description, 260),
        milestoneTarget:
          typeof it.milestoneTarget === 'number' && Number.isFinite(it.milestoneTarget)
            ? Math.max(0, Math.round(it.milestoneTarget))
            : it.milestoneTarget,
        active: it.active !== false,
      }));

    const deletedEquipmentIds = Array.isArray(body.deletedEquipmentIds)
      ? Array.from(
          new Set(
            body.deletedEquipmentIds
              .map((id) => sanitizeText(id, 64))
              .filter((id) => id && id !== 'weapon-none' && id !== 'shield-none')
          )
        )
      : serverEquipmentCache.deletedEquipmentIds;

    const manualEquipmentGrants: Record<string, string[]> = {};
    if (body.manualEquipmentGrants && typeof body.manualEquipmentGrants === 'object') {
      for (const [uid, list] of Object.entries(
        body.manualEquipmentGrants as Record<string, unknown>
      )) {
        if (uid && Array.isArray(list)) {
          const clean = Array.from(
            new Set(list.map((x) => sanitizeText(x, 64)).filter(Boolean))
          );
          if (clean.length > 0) {
            manualEquipmentGrants[sanitizeText(uid, 64)] = clean;
          }
        }
      }
    } else {
      Object.assign(manualEquipmentGrants, serverEquipmentCache.manualEquipmentGrants);
    }

    serverEquipmentCache = {
      items: sanitizedItems,
      deletedEquipmentIds,
      manualEquipmentGrants,
      updatedAt: new Date().toISOString(),
    };

    return res.json({
      ok: true,
      ...serverEquipmentCache,
    });
  });

  // ==========================================================================
  // FIRST-VISIT WELCOME WHEEL & SERVER-VALIDATED COUPON ENGINE
  // ==========================================================================

  let serverWelcomeCampaign: WelcomeWheelCampaign = normalizeWelcomeWheelCampaign(
    DEFAULT_WELCOME_WHEEL_CAMPAIGN
  );
  let serverWelcomeFunnel: WelcomeWheelFunnelStats = { ...DEFAULT_WELCOME_WHEEL_FUNNEL };
  const serverCouponStore = new Map<string, WelcomeCouponRecord>();
  const redeemedUserIdsSet = new Set<string>();
  const redeemingCouponLock = new Set<string>();
  const wheelRateBuckets = new Map<string, { count: number; resetAt: number }>();

  const checkWheelRateLimit = (key: string, maxRequests: number, windowMs: number): boolean => {
    const now = Date.now();
    const bucket = wheelRateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      wheelRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (bucket.count >= maxRequests) return false;
    bucket.count += 1;
    return true;
  };

  const getClientIpHash = (req: Request): string => {
    const rawIp =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
        .split(',')[0]
        .trim();
    return crypto.createHash('sha256').update(`mhf_wheel_${rawIp}`).digest('hex').slice(0, 16);
  };

  const loadWelcomeConfigFromSupabase = async (bearerToken?: string): Promise<void> => {
    const { url, anonKey } = getSupabasePublicConfig();
    if (!url || !anonKey) return;
    const headers: Record<string, string> = { apikey: anonKey };
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    try {
      const [campResp, funnelResp] = await Promise.all([
        fetch(
          `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
            WELCOME_WHEEL_CAMPAIGN_CFG_TITLE
          )}&order=created_at.desc&limit=1&select=body`,
          { headers }
        ),
        fetch(
          `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
            WELCOME_WHEEL_FUNNEL_CFG_TITLE
          )}&order=created_at.desc&limit=1&select=body`,
          { headers }
        ),
      ]);
      if (campResp.ok) {
        const rows = (await campResp.json()) as Array<{ body?: string }>;
        if (rows?.[0]?.body) {
          const parsed = JSON.parse(rows[0].body) as Partial<WelcomeWheelCampaign>;
          serverWelcomeCampaign = normalizeWelcomeWheelCampaign(parsed);
        }
      }
      if (funnelResp.ok) {
        const rows = (await funnelResp.json()) as Array<{ body?: string }>;
        if (rows?.[0]?.body) {
          const parsed = JSON.parse(rows[0].body) as Partial<WelcomeWheelFunnelStats>;
          serverWelcomeFunnel = {
            impressions: Math.max(serverWelcomeFunnel.impressions, Number(parsed.impressions) || 0),
            spins: Math.max(serverWelcomeFunnel.spins, Number(parsed.spins) || 0),
            couponsIssued: Math.max(
              serverWelcomeFunnel.couponsIssued,
              Number(parsed.couponsIssued) || 0
            ),
            registrationConversions: Math.max(
              serverWelcomeFunnel.registrationConversions,
              Number(parsed.registrationConversions) || 0
            ),
            updatedAt: parsed.updatedAt || serverWelcomeFunnel.updatedAt,
          };
        }
      }
    } catch {
      // keep in-memory cache
    }
  };

  const persistSystemAnnouncementJson = async (
    title: string,
    payload: unknown,
    auth: { token: string; userId: string }
  ): Promise<boolean> => {
    const { url, anonKey } = getSupabasePublicConfig();
    if (!url || !anonKey) return false;
    try {
      const selResp = await fetch(
        `${url}/rest/v1/system_announcements?title=eq.${encodeURIComponent(
          title
        )}&order=created_at.desc&limit=1&select=id`,
        {
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${auth.token}`,
          },
        }
      );
      const existingRows = selResp.ok ? ((await selResp.json()) as Array<{ id?: string }>) : [];
      const existingId = existingRows?.[0]?.id;
      const bodyPayload = {
        title,
        body: JSON.stringify(payload),
        audience: 'all',
        target_user_id: null,
        priority: 'info',
        sent_by: auth.userId,
        sent_by_name: 'Süper Yönetici',
        created_at: new Date().toISOString(),
      };
      const writeResp = await fetch(
        existingId
          ? `${url}/rest/v1/system_announcements?id=eq.${encodeURIComponent(existingId)}`
          : `${url}/rest/v1/system_announcements`,
        {
          method: existingId ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${auth.token}`,
            Prefer: 'return=representation',
          },
          body: JSON.stringify(bodyPayload),
        }
      );
      return writeResp.ok;
    } catch {
      return false;
    }
  };

  const generateUniqueCouponCode = (): string => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      const bytes = crypto.randomBytes(6);
      let suffix = '';
      for (let i = 0; i < 6; i++) {
        suffix += alphabet[bytes[i] % alphabet.length];
      }
      const code = `MHF-HG-${suffix}`;
      if (!serverCouponStore.has(code)) return code;
    }
    return `MHF-HG-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  };

  const sanitizePublicCampaign = (c: WelcomeWheelCampaign) => ({
    id: c.id,
    enabled: c.enabled,
    status: c.status,
    mode: c.mode === 'weighted' && c.legalClearanceConfirmed ? 'weighted' : 'deterministic',
    title: c.title,
    subtitle: c.subtitle,
    disclosureText: c.disclosureText,
    displayDelaySeconds: c.displayDelaySeconds,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    defaultValidityHours: c.defaultValidityHours,
    defaultMaxDiscountCapTry: c.defaultMaxDiscountCapTry,
    segments: c.segments
      .filter((s) => s.active)
      .map((s) => ({
        id: s.id,
        label: s.label,
        shortLabel: s.shortLabel,
        description: s.description,
        discountType: s.discountType,
        discountValue: s.discountValue,
        minOrderTry: s.minOrderTry,
        maxDiscountCapTry: s.maxDiscountCapTry,
        eligiblePlans: s.eligiblePlans,
        excludedPlans: s.excludedPlans,
        validityHours: s.validityHours,
        color: s.color,
        textColor: s.textColor,
        isDeterministicDefault: s.isDeterministicDefault,
        sortOrder: s.sortOrder,
      })),
  });

  async function redeemWelcomeCouponServer(params: {
    code: string;
    planId: string;
    orderSubtotalTry: number;
    userId: string;
    userEmail: string;
    orderId?: string;
    bearerToken?: string;
  }): Promise<{
    ok: boolean;
    validation?: ReturnType<typeof evaluateWelcomeCouponDiscount>;
    coupon?: WelcomeCouponRecord;
    error?: string;
  }> {
    const cleanCode = params.code.trim().toUpperCase();
    if (!cleanCode) {
      return { ok: false, error: 'Kupon kodu boş olamaz.' };
    }
    if (redeemingCouponLock.has(cleanCode) || redeemingCouponLock.has(`u:${params.userId}`)) {
      return { ok: false, error: 'Kupon doğrulama işlemi sürüyor, lütfen tekrar deneyin.' };
    }

    redeemingCouponLock.add(cleanCode);
    redeemingCouponLock.add(`u:${params.userId}`);
    try {
      const coupon = serverCouponStore.get(cleanCode);
      if (!coupon) {
        return {
          ok: false,
          error: 'Kupon kodu bulunamadı veya geçersiz. Lütfen kodu kontrol edin.',
        };
      }
      const alreadyRedeemedByUser = redeemedUserIdsSet.has(params.userId);
      const validation = evaluateWelcomeCouponDiscount({
        coupon,
        planId: params.planId,
        orderSubtotalTry: params.orderSubtotalTry,
        alreadyRedeemedByUser,
      });
      if (!validation.valid) {
        return {
          ok: false,
          validation,
          error: validation.error || 'Kupon kodu bu sipariş için geçerli değil.',
        };
      }

      // Optional Supabase atomic RPC if migration has been executed
      const { url, anonKey } = getSupabasePublicConfig();
      if (url && anonKey && params.bearerToken) {
        try {
          await fetch(`${url}/rest/v1/rpc/redeem_coupon_atomic`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: anonKey,
              Authorization: `Bearer ${params.bearerToken}`,
            },
            body: JSON.stringify({
              p_code: cleanCode,
              p_user_id: params.userId,
              p_plan_id: params.planId,
              p_discount_try: validation.discountTry,
              p_order_id: params.orderId || null,
            }),
          });
        } catch {
          // Graceful fallback when migration SQL has not yet been executed
        }
      }

      coupon.status = 'redeemed';
      coupon.redeemedByUserId = params.userId;
      coupon.redeemedByEmail = params.userEmail;
      coupon.redeemedAt = new Date().toISOString();
      coupon.redeemedPlanId = params.planId;
      coupon.redeemedOrderId = params.orderId || null;
      coupon.redeemedDiscountTry = validation.discountTry;
      serverCouponStore.set(cleanCode, coupon);
      redeemedUserIdsSet.add(params.userId);
      serverWelcomeFunnel = {
        ...serverWelcomeFunnel,
        registrationConversions: serverWelcomeFunnel.registrationConversions + 1,
        updatedAt: new Date().toISOString(),
      };

      return { ok: true, validation, coupon };
    } finally {
      redeemingCouponLock.delete(cleanCode);
      redeemingCouponLock.delete(`u:${params.userId}`);
    }
  };

  app.get('/api/welcome-wheel/public', async (_req: Request, res: Response) => {
    await loadWelcomeConfigFromSupabase();
    const active = isWelcomeCampaignActiveNow(serverWelcomeCampaign);
    if (!active) {
      return res.json({ ok: true, active: false });
    }
    return res.json({
      ok: true,
      active: true,
      campaign: sanitizePublicCampaign(serverWelcomeCampaign),
    });
  });

  app.post('/api/welcome-wheel/track', (req: Request, res: Response) => {
    const ipHash = getClientIpHash(req);
    if (!checkWheelRateLimit(`track:${ipHash}`, 20, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Çok fazla istek.' });
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const event = sanitizeText(body.event, 32);
    if (event === 'impression') {
      serverWelcomeFunnel = {
        ...serverWelcomeFunnel,
        impressions: serverWelcomeFunnel.impressions + 1,
        updatedAt: new Date().toISOString(),
      };
    }
    return res.json({ ok: true });
  });

  app.post('/api/welcome-wheel/spin', async (req: Request, res: Response) => {
    const ipHash = getClientIpHash(req);
    if (!checkWheelRateLimit(`spin:${ipHash}`, 5, 10 * 60_000)) {
      return res.status(429).json({
        ok: false,
        error: 'Kısa sürede çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.',
      });
    }

    await loadWelcomeConfigFromSupabase();
    if (!isWelcomeCampaignActiveNow(serverWelcomeCampaign)) {
      return res.status(409).json({
        ok: false,
        error: 'Hoş geldin kampanyası şu anda aktif değil.',
      });
    }

    // Cryptographically random unit in [0, 1) — only used if legalClearanceConfirmed && weighted
    const randUnit = crypto.randomInt(0, 1_000_000) / 1_000_000;
    const chosenSegment = selectSpinSegment(serverWelcomeCampaign, randUnit);
    if (!chosenSegment) {
      return res.status(409).json({
        ok: false,
        error: 'Aktif ödül dilimi bulunamadı.',
      });
    }

    // Check segment issuance cap
    const issuedForSegment = Array.from(serverCouponStore.values()).filter(
      (c) => c.segmentId === chosenSegment.id
    ).length;
    if (chosenSegment.totalIssuanceLimit > 0 && issuedForSegment >= chosenSegment.totalIssuanceLimit) {
      return res.status(409).json({
        ok: false,
        error: 'Bu hoş geldin avantajının kontenjanı dolmuştur.',
      });
    }

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + Math.max(6, chosenSegment.validityHours || 72) * 3600_000
    ).toISOString();
    const code = generateUniqueCouponCode();
    const coupon: WelcomeCouponRecord = {
      code,
      campaignId: serverWelcomeCampaign.id,
      segmentId: chosenSegment.id,
      segmentLabel: chosenSegment.label,
      description: chosenSegment.description,
      discountType: chosenSegment.discountType,
      discountValue: chosenSegment.discountValue,
      minOrderTry: chosenSegment.minOrderTry,
      maxDiscountCapTry: chosenSegment.maxDiscountCapTry,
      eligiblePlans: [...chosenSegment.eligiblePlans],
      excludedPlans: [...chosenSegment.excludedPlans],
      status: 'active',
      issuedAt: now.toISOString(),
      expiresAt,
      visitorHash: ipHash,
    };

    serverCouponStore.set(code, coupon);
    serverWelcomeFunnel = {
      ...serverWelcomeFunnel,
      spins: serverWelcomeFunnel.spins + 1,
      couponsIssued: serverWelcomeFunnel.couponsIssued + 1,
      updatedAt: now.toISOString(),
    };

    // Best-effort insert into Supabase welcome_wheel_coupons if table exists
    const { url, anonKey } = getSupabasePublicConfig();
    if (url && anonKey) {
      fetch(`${url}/rest/v1/welcome_wheel_coupons`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
        },
        body: JSON.stringify({
          code: coupon.code,
          campaign_id: coupon.campaignId,
          segment_id: coupon.segmentId,
          segment_label: coupon.segmentLabel,
          discount_type: coupon.discountType,
          discount_value: coupon.discountValue,
          min_order_try: coupon.minOrderTry,
          max_discount_cap_try: coupon.maxDiscountCapTry,
          eligible_plans: coupon.eligiblePlans,
          excluded_plans: coupon.excludedPlans,
          status: coupon.status,
          issued_at: coupon.issuedAt,
          expires_at: coupon.expiresAt,
          visitor_hash: ipHash,
        }),
      }).catch(() => {
        // graceful fallback if migration not yet applied
      });
    }

    return res.json({
      ok: true,
      coupon: {
        code: coupon.code,
        segmentId: coupon.segmentId,
        segmentLabel: coupon.segmentLabel,
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderTry: coupon.minOrderTry,
        maxDiscountCapTry: coupon.maxDiscountCapTry,
        eligiblePlans: coupon.eligiblePlans,
        excludedPlans: coupon.excludedPlans,
        issuedAt: coupon.issuedAt,
        expiresAt: coupon.expiresAt,
      },
      segment: {
        id: chosenSegment.id,
        label: chosenSegment.label,
        shortLabel: chosenSegment.shortLabel,
        description: chosenSegment.description,
      },
    });
  });

  app.post('/api/coupons/validate', async (req: Request, res: Response) => {
    const ipHash = getClientIpHash(req);
    if (!checkWheelRateLimit(`validate:${ipHash}`, 60, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Çok fazla kupon sorgusu.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const code = sanitizeText(body.code, 40).toUpperCase();
    const planId = sanitizeText(body.planId, 64);
    const orderSubtotalTry = Math.max(0, Math.round(Number(body.orderSubtotalTry) || 0));

    if (!code) {
      return res.json({
        ok: true,
        validation: {
          valid: false,
          code: '',
          discountTry: 0,
          finalTotalTry: orderSubtotalTry,
          error: 'Lütfen bir kupon kodu girin.',
        },
      });
    }

    let alreadyRedeemedByUser = false;
    if (String(req.headers.authorization || '').startsWith('Bearer ')) {
      const auth = await verifySupabaseBearerUser(req);
      if (auth.ok && redeemedUserIdsSet.has(auth.userId)) {
        alreadyRedeemedByUser = true;
      }
    }

    const coupon = serverCouponStore.get(code);
    if (!coupon) {
      return res.json({
        ok: true,
        validation: {
          valid: false,
          code,
          discountTry: 0,
          finalTotalTry: orderSubtotalTry,
          error: 'Kupon kodu bulunamadı veya geçersiz.',
        },
      });
    }

    const validation = evaluateWelcomeCouponDiscount({
      coupon,
      planId,
      orderSubtotalTry,
      alreadyRedeemedByUser,
    });
    return res.json({ ok: true, validation });
  });

  app.post('/api/coupons/redeem', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const code = sanitizeText(body.code, 40).toUpperCase();
    const planId = sanitizeText(body.planId, 64);
    const orderSubtotalTry = Math.max(0, Math.round(Number(body.orderSubtotalTry) || 0));
    const orderId = sanitizeText(body.orderId, 80) || undefined;

    const result = await redeemWelcomeCouponServer({
      code,
      planId,
      orderSubtotalTry,
      userId: auth.userId,
      userEmail: auth.email,
      orderId,
      bearerToken: auth.token,
    });

    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        validation: result.validation,
        error: result.error,
      });
    }

    return res.json({
      ok: true,
      validation: result.validation,
      coupon: result.coupon,
    });
  });

  app.get('/api/admin/welcome-wheel', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email !== 'mahfaza.co@gmail.com' || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Hoş Geldin Çarkı kampanya yönetimi yalnızca Süper Yönetici içindir.',
      });
    }

    await loadWelcomeConfigFromSupabase(auth.token);
    const recentCoupons = Array.from(serverCouponStore.values())
      .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
      .slice(0, 60);

    return res.json({
      ok: true,
      campaign: serverWelcomeCampaign,
      funnel: serverWelcomeFunnel,
      recentCoupons,
    });
  });

  app.put('/api/admin/welcome-wheel', async (req: Request, res: Response) => {
    const auth = await verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email !== 'mahfaza.co@gmail.com' || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Hoş Geldin Çarkı ayarlarını yalnızca doğrulanmış Süper Yönetici değiştirebilir.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    if (body.action === 'revoke_coupon') {
      const targetCode = sanitizeText(body.code, 40).toUpperCase();
      const existing = serverCouponStore.get(targetCode);
      if (existing && existing.status === 'active') {
        existing.status = 'revoked';
        serverCouponStore.set(targetCode, existing);
      }
      return res.json({
        ok: true,
        campaign: serverWelcomeCampaign,
        funnel: serverWelcomeFunnel,
        recentCoupons: Array.from(serverCouponStore.values())
          .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
          .slice(0, 60),
      });
    }

    const incoming = (body.campaign || body) as Partial<WelcomeWheelCampaign>;
    const normalized = normalizeWelcomeWheelCampaign({
      ...incoming,
      version: Math.max(1, (serverWelcomeCampaign.version || 1) + 1),
      updatedAt: new Date().toISOString(),
      updatedBy: auth.email,
    });

    serverWelcomeCampaign = normalized;
    await Promise.all([
      persistSystemAnnouncementJson(WELCOME_WHEEL_CAMPAIGN_CFG_TITLE, normalized, auth),
      persistSystemAnnouncementJson(WELCOME_WHEEL_FUNNEL_CFG_TITLE, serverWelcomeFunnel, auth),
      persistSystemAnnouncementJson(
        WELCOME_WHEEL_COUPONS_CFG_TITLE,
        Array.from(serverCouponStore.values()).slice(-50),
        auth
      ),
    ]);

    return res.json({
      ok: true,
      campaign: serverWelcomeCampaign,
      funnel: serverWelcomeFunnel,
      recentCoupons: Array.from(serverCouponStore.values())
        .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt))
        .slice(0, 60),
    });
  });

  // ==========================================================================
  // KUZGUN ARENASI — SAME-COACH 1v1 DUEL ARENA & SUPER ADMIN API
  // ==========================================================================
  registerKuzgunArenaRoutes(app, {
    verifySupabaseBearerUser,
    getSupabasePublicConfig,
    persistSystemAnnouncementJson,
  });

  // ==========================================================================
  // YÖK ATLAS PROGRAMS & LEGAL / SHOPIER SETTINGS API
  // ==========================================================================
  registerYokAtlasAndLegalRoutes(app, {
    verifySupabaseBearerUser,
    getSupabasePublicConfig,
    persistSystemAnnouncementJson,
  });

  // ==========================================================================
  // DENEME SINAVI — SUPER ADMIN MULTIMODAL BOOKLET & ANSWER KEY EXTRACTOR API
  // ==========================================================================
  registerExamImportRoutes(app, {
    verifySupabaseBearerUser,
    getConfiguredGeminiKey,
  });

  // Frontend Vite Dev Middleware or Static Production Dist
  const isProduction = process.env.NODE_ENV === 'production';
  const disableHmr = process.env.DISABLE_HMR === 'true';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.on('error', (err) => {
    console.error('Mahfaza.co HTTP server error:', err);
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(
      `Mahfaza.co server listening on http://${HOST}:${PORT} (mode=${isProduction ? 'production' : 'development'}, hmr=${disableHmr ? 'disabled' : 'enabled'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mahfaza.co server:', err);
  process.exit(1);
});
