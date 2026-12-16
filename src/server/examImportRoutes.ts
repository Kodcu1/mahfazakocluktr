import type { Express, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import type { VerifiedAuthUser } from './yokAtlasAndLegalRoutes.ts';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
} from '../config/denemeSinaviConfig.ts';
import {
  normalizeTurkishSubjectName,
  OptionLetter,
  ParsedAnswerKeyEntry,
} from '../config/bookletImportConfig.ts';

const SUPER_ADMIN_EMAIL = 'mahfaza.co@gmail.com';
const MODEL_EXAM_PARSER = 'gemini-4-hydrogen';
const MAX_IMAGE_BASE64_CHARS = 12 * 1024 * 1024; // ~9MB binary image ceiling
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_TRACKS = new Set<DenemeExamTrack>(['LGS', 'YKS_TYT', 'KPSS']);

export interface ExamImportRouteDeps {
  verifySupabaseBearerUser: (req: Request) => Promise<VerifiedAuthUser>;
  getConfiguredGeminiKey: () => string | null;
}

function createServerGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeJsonText(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

function normalizeBbox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [ymin, xmin, ymax, xmax] = nums.map((n) => Math.max(0, Math.min(1000, Math.round(n))));
  if (ymax - ymin < 25 || xmax - xmin < 25) return null;
  return [ymin, xmin, ymax, xmax];
}

export function registerExamImportRoutes(app: Express, deps: ExamImportRouteDeps) {
  app.post('/api/admin/exam-import/extract', async (req: Request, res: Response) => {
    // 1. Strict Super Admin Authentication
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      return res.status(401).json({ ok: false, error: auth.error });
    }
    if (auth.email.toLowerCase() !== SUPER_ADMIN_EMAIL || !auth.confirmed) {
      return res.status(403).json({
        ok: false,
        error: 'Akıllı Kitapçık Ayrıştırıcı yalnızca doğrulanmış Süper Yönetici yetkisiyle kullanılabilir.',
      });
    }

    const apiKey = deps.getConfiguredGeminiKey();
    if (!apiKey) {
      return res.status(503).json({
        ok: false,
        code: 'GEMINI_NOT_CONFIGURED',
        error: 'Sunucuda GEMINI_API_KEY tanımlı değil.',
      });
    }

    // 2. Input validation
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const mode = String(body.mode || 'questions_page');
    const rawTrack = String(body.examTrack || 'YKS_TYT').toUpperCase() as DenemeExamTrack;
    const examTrack: DenemeExamTrack = VALID_TRACKS.has(rawTrack) ? rawTrack : 'YKS_TYT';
    const optionCount = DEFAULT_EXAM_TRACK_CONFIGS[examTrack].optionCount;
    const optionLabels: OptionLetter[] =
      optionCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

    const currentSubjectHint =
      typeof body.currentSubjectHint === 'string' ? body.currentSubjectHint.slice(0, 80) : '';
    const pageNumber = Math.max(1, Math.min(300, Number(body.pageNumber || 1) || 1));
    const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : 'image/png';
    const rawText = typeof body.rawText === 'string' ? body.rawText.slice(0, 40_000) : '';

    if (imageBase64) {
      if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return res.status(413).json({ ok: false, error: 'Sayfa görseli boyut sınırını aşıyor.' });
      }
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        return res.status(400).json({ ok: false, error: 'Desteklenmeyen görsel MIME türü.' });
      }
    }

    if (!imageBase64 && !rawText.trim()) {
      return res.status(400).json({ ok: false, error: 'Çözümlenecek görsel veya metin içeriği boş.' });
    }

    const ai = createServerGeminiClient(apiKey);

    try {
      if (mode === 'answer_key_page' || mode === 'answer_key_text') {
        const promptText = `Bu belge bir Türk sınavı (${examTrack}, ${optionCount} şıklı: ${optionLabels.join('-')}) CEVAP ANAHTARIDIR.
Tüm ders başlıklarını (örn: Türkçe, T.C. İnkılap Tarihi ve Atatürkçülük, Din Kültürü ve Ahlak Bilgisi, İngilizce, Matematik, Fen Bilimleri, Sosyal Bilimler, Genel Kültür) ve her ders altındaki soru numarası -> doğru şık eşleştirmelerini eksiksiz çıkar.
Eğer ders başlığı yoksa subject değerini null bırak.
Sadece geçerli JSON döndür.${rawText ? `\n\nMETİN:\n${rawText}` : ''}`;

        const inputBlocks: Array<
          | { type: 'image'; mime_type: string; data: string }
          | { type: 'text'; text: string }
        > = [];
        if (imageBase64) {
          inputBlocks.push({
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          });
        }
        inputBlocks.push({ type: 'text', text: promptText });

        const interaction = await ai.interactions.create({
          model: MODEL_EXAM_PARSER,
          input: inputBlocks,
          system_instruction:
            'Sen Türk LGS, YKS-TYT ve KPSS sınav kitapçıkları için uzman bir optik/belge ayrıştırıcısın. Yayınevi adlarını, web adreslerini ve reklam metinlerini yoksay; yalnızca doğru cevap anahtarı kayıtlarını çıkar.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                entries: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      subject: { type: 'string' },
                      question_order: { type: 'integer' },
                      correct_option: { type: 'string' },
                    },
                    required: ['question_order', 'correct_option'],
                  },
                },
              },
              required: ['entries'],
            },
          },
        });

        const parsed = JSON.parse(sanitizeJsonText(interaction.output_text) || '{"entries":[]}') as {
          entries?: Array<{ subject?: string | null; question_order?: number; correct_option?: string }>;
        };

        const entries: ParsedAnswerKeyEntry[] = [];
        for (const item of parsed.entries || []) {
          const order = Number(item.question_order);
          const opt = String(item.correct_option || '').trim().toUpperCase() as OptionLetter;
          if (!Number.isFinite(order) || order < 1 || order > 200) continue;
          if (!optionLabels.includes(opt)) continue;
          entries.push({
            subject: item.subject ? normalizeTurkishSubjectName(item.subject, examTrack) : null,
            question_order: Math.round(order),
            correct_option: opt,
          });
        }

        return res.json({ ok: true, mode, entries });
      }

      // Default: questions_page (2-column Turkish exam booklet page extraction + diagram bbox)
      const promptText = `Bu sayfa bir ${examTrack} deneme sınavı kitapçığının ${pageNumber}. sayfasıdır (${optionCount} şıklı: ${optionLabels.join(', ')}).
${currentSubjectHint ? `Önceki sayfadan devam eden varsayılan branş: "${currentSubjectHint}". Sayfada yeni bir ders başlığı (TÜRKÇE, T.C. İNKILAP TARİHİ, DİN KÜLTÜRÜ, İNGİLİZCE, MATEMATİK, FEN BİLİMLERİ, SOSYAL BİLİMLER, GENEL KÜLTÜR) varsa onu kullan.` : ''}

KURALLAR:
1. Sayfa 2 sütunlu ise MUTLAKA önce SOL SÜTUNU yukarıdan aşağıya, sonra SAĞ SÜTUNU yukarıdan aşağıya oku.
2. Yayınevi logosu, web sitesi (www.*), sayfa numarası, "A KİTAPÇIĞI", "Diğer sayfaya geçiniz" gibi 3. parti metinleri TAMAMEN TEMİZLE.
3. Her soru için: question_order (soru numarası), subject (branş), topic (kısa konu adı), question_text (soru metni), options (${optionLabels.join(', ')} şıkları), needs_visual (soruda şekil/grafik/harita/tablo/geometri çizimi/görsel şık varsa true), diagram_bbox (needs_visual=true ise görselin/şeklin/tablonun bulunduğu dikdörtgeni [ymin, xmin, ymax, xmax] biçiminde 0-1000 normalize koordinat olarak ver; görsel yoksa null).
4. Bu bir soru kitapçığıdır; soru metninde açıkça yazmıyorsa cevap uydurma.
5. Sayfada hiç sınav sorusu yoksa (ör. kapak sayfası) boş questions dizisi döndür.${rawText ? `\n\nSAYFA METNİ:\n${rawText}` : ''}`;

      const inputBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];
      if (imageBase64) {
        inputBlocks.push({
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        });
      }
      inputBlocks.push({ type: 'text', text: promptText });

      const interaction = await ai.interactions.create({
        model: MODEL_EXAM_PARSER,
        input: inputBlocks,
        system_instruction:
          'Sen Türk LGS, YKS-TYT ve KPSS sınav kitapçıklarını yüksek doğrulukla yapılandıran uzman bir multimodal belge ayrıştırıcısın. Matematiksel ifadeleri ve Türkçe karakterleri koru, 3. parti yayınevi izlerini çıkar.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detected_subject: { type: 'string' },
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question_order: { type: 'integer' },
                    subject: { type: 'string' },
                    topic: { type: 'string' },
                    question_text: { type: 'string' },
                    options: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          option_label: { type: 'string' },
                          option_text: { type: 'string' },
                        },
                        required: ['option_label', 'option_text'],
                      },
                    },
                    needs_visual: { type: 'boolean' },
                    diagram_bbox: {
                      type: 'array',
                      items: { type: 'integer' },
                    },
                  },
                  required: ['question_order', 'subject', 'question_text', 'options'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const parsed = JSON.parse(
        sanitizeJsonText(interaction.output_text) || '{"questions":[]}'
      ) as {
        detected_subject?: string;
        questions?: Array<{
          question_order?: number;
          subject?: string;
          topic?: string;
          question_text?: string;
          options?: Array<{ option_label?: string; option_text?: string }>;
          needs_visual?: boolean;
          diagram_bbox?: unknown;
        }>;
      };

      const detectedSubject = parsed.detected_subject
        ? normalizeTurkishSubjectName(parsed.detected_subject, examTrack)
        : currentSubjectHint || '';

      const normalizedQuestions = (parsed.questions || [])
        .map((q) => {
          const qOrder = Number(q.question_order);
          if (!Number.isFinite(qOrder) || qOrder < 1 || qOrder > 200) return null;
          const optMap = new Map<OptionLetter, string>();
          for (const opt of q.options || []) {
            const lbl = String(opt.option_label || '').trim().toUpperCase() as OptionLetter;
            if (optionLabels.includes(lbl)) {
              optMap.set(lbl, String(opt.option_text || '').trim());
            }
          }
          const subject = normalizeTurkishSubjectName(
            q.subject || detectedSubject || 'Türkçe',
            examTrack
          );
          return {
            question_order: Math.round(qOrder),
            subject,
            topic: String(q.topic || subject).trim().slice(0, 120),
            question_text: String(q.question_text || '').trim(),
            options: optionLabels.map((lbl) => ({
              option_label: lbl,
              option_text: optMap.get(lbl) || '',
            })),
            needs_visual: Boolean(q.needs_visual),
            diagram_bbox: normalizeBbox(q.diagram_bbox),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      return res.json({
        ok: true,
        mode,
        detected_subject: detectedSubject,
        questions: normalizedQuestions,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Multimodal belge çözümleme hatası.';
      console.error('[Mahfaza/ExamImport]', msg);
      return res.status(502).json({
        ok: false,
        error: `Gemini belge ayrıştırma hatası: ${msg.slice(0, 180)}`,
      });
    }
  });
}
