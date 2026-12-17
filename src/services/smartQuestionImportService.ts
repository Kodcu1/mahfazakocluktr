import { installMapGetOrInsertPolyfills } from '../utils/mapPolyfill';
installMapGetOrInsertPolyfills();

import { supabase } from '../lib/supabase';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  ExamTrackConfig,
  validateExamJsonImport,
} from '../config/denemeSinaviConfig';
import {
  applyImportCountModeAndBuildTrackConfig,
  detectImportFileRole,
  ExtractedQuestionDraft,
  HEADER_FOOTER_MARGIN_RATIO,
  ImportCountMode,
  ImportFileRole,
  mergeBookletQuestionsWithAnswerKeys,
  normalizeTurkishSubjectName,
  OptionLetter,
  ParsedAnswerKeyEntry,
  parseTurkishAnswerKeyText,
  parseTurkishQuestionsFromText,
  PositionedTextItem,
  reconstructTwoColumnReadingOrder,
} from '../config/bookletImportConfig';
import {
  importExamQuestionsBulkAtomic,
  uploadExamAssetFile,
} from './denemeSinaviService';

export interface QueuedImportFile {
  id: string;
  file: File;
  fileName: string;
  sizeBytes: number;
  kind: 'PDF' | 'DOCX' | 'IMAGE' | 'JSON';
  role: ImportFileRole;
}

export interface RenderedBookletPage {
  id: string;
  fileId: string;
  fileName: string;
  pageNumber: number;
  kind?: 'PDF' | 'IMAGE';
  marginRatio?: number;
  /** Stripped (top/bottom 7% header/footer removed) page image as data URL (rendered on-demand for PDF pages) */
  dataUrl: string;
  width: number;
  height: number;
}

export interface SmartBatchImportProgress {
  currentFileIndex: number;
  totalFiles: number;
  fileName: string;
  currentPage?: number;
  totalPages?: number;
  phaseLabel: string;
}

export interface SmartBatchImportResult {
  questions: ExtractedQuestionDraft[];
  answerKeys: ParsedAnswerKeyEntry[];
  renderedPages: RenderedBookletPage[];
  matchedCount: number;
  missingCount: number;
  usedMultimodalAi: boolean;
  warnings: string[];
}

export function classifyImportFileKind(file: File): QueuedImportFile['kind'] | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return 'PDF';
  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'DOCX';
  }
  if (lower.endsWith('.json') || file.type === 'application/json') return 'JSON';
  if (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp)$/i.test(lower)
  ) {
    return 'IMAGE';
  }
  return null;
}

export function buildQueuedImportFiles(fileList: FileList | File[]): QueuedImportFile[] {
  const files = Array.from(fileList);
  const queued: QueuedImportFile[] = [];
  for (const file of files) {
    const kind = classifyImportFileKind(file);
    if (!kind) continue;
    queued.push({
      id: `impfile_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      fileName: file.name,
      sizeBytes: file.size,
      kind,
      role: detectImportFileRole(file.name),
    });
  }
  return queued;
}

function defaultSubjectForRole(role: ImportFileRole, track: DenemeExamTrack): string {
  if (role === 'BOOKLET_SAYISAL') return 'Matematik';
  if (role === 'BOOKLET_SOZEL') return 'Türkçe';
  return DEFAULT_EXAM_TRACK_CONFIGS[track].subjects[0]?.name || 'Türkçe';
}

let pdfWorkerConfigured = false;
let mainThreadWorkerLoaded = false;

async function enableMainThreadPdfWorker(): Promise<void> {
  installMapGetOrInsertPolyfills();
  if (mainThreadWorkerLoaded) return;
  const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  (globalThis as Record<string, unknown>).pdfjsWorker = workerMod;
  mainThreadWorkerLoaded = true;
}

async function loadPdfJs() {
  installMapGetOrInsertPolyfills();
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!pdfWorkerConfigured && typeof window !== 'undefined') {
    try {
      if (typeof Worker === 'undefined') {
        await enableMainThreadPdfWorker();
      } else {
        const workerUrlMod = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
        const resolvedWorkerUrl = workerUrlMod?.default;
        if (resolvedWorkerUrl) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = resolvedWorkerUrl;
        } else {
          await enableMainThreadPdfWorker();
        }
      }
      pdfWorkerConfigured = true;
    } catch {
      try {
        await enableMainThreadPdfWorker();
        pdfWorkerConfigured = true;
      } catch {
        // Fallback: pdfjs handles inline worker initialization
      }
    }
  }
  return pdfjsLib;
}

/**
 * Opens a PDF document safely. If the external Web Worker fails to initialize
 * (e.g. inside restricted preview iframes or strict CSP environments), it automatically
 * switches to PDF.js's main-thread fake-worker mode and retries with a fresh byte copy.
 */
async function openPdfDocumentSafely(arrayBuf: ArrayBuffer) {
  const pdfjsLib = await loadPdfJs();
  const baseParams = {
    isEvalSupported: false,
    useSystemFonts: true,
  };

  try {
    return await pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuf.slice(0)),
      ...baseParams,
    }).promise;
  } catch (workerErr) {
    // Retry seamlessly in main-thread worker mode when Web Worker execution is blocked or incompatible
    try {
      await enableMainThreadPdfWorker();
      return await pdfjsLib.getDocument({
        data: new Uint8Array(arrayBuf.slice(0)),
        ...baseParams,
      }).promise;
    } catch (fallbackErr) {
      throw fallbackErr instanceof Error ? fallbackErr : workerErr;
    }
  }
}

/**
 * Fast text-only 2-column extraction for a single PDF page (no canvas rendering in memory).
 * Strips top/bottom publisher header/footer margins via coordinate filtering.
 */
async function extractFastPdfPageText(
  pdfDoc: { getPage: (n: number) => Promise<unknown> },
  pageNumber: number,
  marginRatio = HEADER_FOOTER_MARGIN_RATIO
): Promise<string> {
  const page = (await pdfDoc.getPage(pageNumber)) as {
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    getTextContent: () => Promise<{
      items: Array<{ str?: string; transform?: number[]; width?: number; height?: number }>;
    }>;
    cleanup?: () => void;
  };

  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const positioned: PositionedTextItem[] = (textContent.items || [])
      .filter(
        (it) =>
          typeof it.str === 'string' &&
          it.str.trim().length > 0 &&
          Array.isArray(it.transform)
      )
      .map((it) => ({
        str: String(it.str || ''),
        x: Number(it.transform?.[4] || 0),
        y: Number(it.transform?.[5] || 0),
        width: Number(it.width || 0),
        height: Number(it.height || 10),
      }));

    return reconstructTwoColumnReadingOrder(
      positioned,
      baseViewport.width,
      baseViewport.height,
      { marginRatio, yOrigin: 'pdf-bottom' }
    );
  } catch {
    return '';
  } finally {
    try {
      page.cleanup?.();
    } catch {
      // ignore page cleanup errors
    }
  }
}

/**
 * Renders ONLY a single requested PDF page on demand onto an offscreen canvas,
 * masking/stripping top/bottom publisher header/footer margins.
 * Used exclusively when the admin clicks "Görsel Ekle" for a specific question.
 */
export async function renderSinglePdfPageOnDemand(
  file: File,
  pageNumber: number,
  marginRatio = HEADER_FOOTER_MARGIN_RATIO
): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const arrayBuf = await file.arrayBuffer();
  let pdfDoc: Awaited<ReturnType<typeof openPdfDocumentSafely>> | null = null;
  try {
    pdfDoc = await openPdfDocumentSafely(arrayBuf);
    const clampedPage = Math.max(1, Math.min(pdfDoc.numPages, pageNumber));
    const page = (await pdfDoc.getPage(clampedPage)) as unknown as {
      getViewport: (opts: { scale: number }) => { width: number; height: number };
      render: (opts: unknown) => { promise: Promise<void> };
      cleanup?: () => void;
    };

    const baseViewport = page.getViewport({ scale: 1 });
    const renderScale = Math.min(2.0, Math.max(1.35, 1300 / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale: renderScale });

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = Math.max(1, Math.round(viewport.width));
    fullCanvas.height = Math.max(1, Math.round(viewport.height));
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) throw new Error('Canvas bağlamı oluşturulamadı.');

    fullCtx.fillStyle = '#FFFFFF';
    fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
    await page.render({ canvasContext: fullCtx, viewport, canvas: fullCanvas }).promise;

    const cropY = Math.round(fullCanvas.height * marginRatio);
    const cropH = Math.max(100, fullCanvas.height - cropY * 2);
    const strippedCanvas = document.createElement('canvas');
    strippedCanvas.width = fullCanvas.width;
    strippedCanvas.height = cropH;
    const strippedCtx = strippedCanvas.getContext('2d');
    if (!strippedCtx) throw new Error('Kırpma tuvali oluşturulamadı.');

    strippedCtx.drawImage(
      fullCanvas,
      0,
      cropY,
      fullCanvas.width,
      cropH,
      0,
      0,
      fullCanvas.width,
      cropH
    );

    const dataUrl = strippedCanvas.toDataURL('image/jpeg', 0.86);
    const width = strippedCanvas.width;
    const height = strippedCanvas.height;

    // Immediately release canvas buffers
    fullCanvas.width = 0;
    fullCanvas.height = 0;
    strippedCanvas.width = 0;
    strippedCanvas.height = 0;
    page.cleanup?.();

    return { dataUrl, width, height };
  } finally {
    try {
      if (pdfDoc) {
        await pdfDoc.cleanup?.();
        const closable = pdfDoc as unknown as { destroy?: () => Promise<void> };
        await closable.destroy?.();
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Loads an uploaded PNG/JPEG/WebP image onto a canvas (optionally stripping top/bottom 7% margins on booklet images).
 */
async function renderUploadedImageFile(
  file: File,
  stripMargins: boolean
): Promise<{ dataUrl: string; base64: string; width: number; height: number; mimeType: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Görsel okunamadı.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onerror = () => reject(new Error('Görsel çözümlenemedi.'));
    el.onload = () => resolve(el);
    el.src = rawUrl;
  });

  const maxDim = 1650;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const scaledW = Math.max(1, Math.round(img.width * scale));
  const scaledH = Math.max(1, Math.round(img.height * scale));
  const marginY = stripMargins ? Math.round(scaledH * HEADER_FOOTER_MARGIN_RATIO) : 0;
  const outH = Math.max(80, scaledH - marginY * 2);

  const canvas = document.createElement('canvas');
  canvas.width = scaledW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas oluşturulamadı.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, scaledW, outH);
  ctx.drawImage(
    img,
    0,
    stripMargins ? Math.round(img.height * HEADER_FOOTER_MARGIN_RATIO) : 0,
    img.width,
    stripMargins ? Math.max(1, Math.round(img.height * (1 - HEADER_FOOTER_MARGIN_RATIO * 2))) : img.height,
    0,
    0,
    scaledW,
    outH
  );

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  return {
    dataUrl,
    base64: dataUrl.split(',')[1] || '',
    width: scaledW,
    height: outH,
    mimeType: 'image/jpeg',
  };
}

/**
 * Crops a normalized [ymin, xmin, ymax, xmax] (0..1000) rectangle from a rendered page dataUrl into a clean PNG data URL.
 */
export async function cropNormalizedRegionFromDataUrl(
  pageDataUrl: string,
  bbox: [number, number, number, number]
): Promise<string | null> {
  try {
    const [ymin, xmin, ymax, xmax] = bbox;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onerror = () => reject(new Error('Sayfa görseli yüklenemedi.'));
      el.onload = () => resolve(el);
      el.src = pageDataUrl;
    });

    const sx = Math.max(0, Math.round((xmin / 1000) * img.width));
    const sy = Math.max(0, Math.round((ymin / 1000) * img.height));
    const sw = Math.max(24, Math.min(img.width - sx, Math.round(((xmax - xmin) / 1000) * img.width)));
    const sh = Math.max(24, Math.min(img.height - sy, Math.round(((ymax - ymin) / 1000) * img.height)));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function getSupabaseAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  } catch {
    return null;
  }
}

interface ServerExtractQuestionsResponse {
  ok: boolean;
  detected_subject?: string;
  questions?: Array<{
    question_order: number;
    subject: string;
    topic: string;
    question_text: string;
    options: Array<{ option_label: OptionLetter; option_text: string }>;
    needs_visual: boolean;
    diagram_bbox: [number, number, number, number] | null;
  }>;
  entries?: ParsedAnswerKeyEntry[];
  code?: string;
  error?: string;
}

async function callServerMultimodalExtractor(
  payload: Record<string, unknown>,
  accessToken: string | null
): Promise<{
  available: boolean;
  data?: ServerExtractQuestionsResponse;
  error?: string;
}> {
  if (!accessToken) {
    return { available: false, error: 'Oturum jetonu bulunamadı.' };
  }
  try {
    const resp = await fetch('/api/admin/exam-import/extract', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    // Static hosting (Netlify) returns 404 or text/html -> cleanly signal fallback
    if (resp.status === 404 || resp.status === 405 || !contentType.includes('application/json')) {
      return { available: false };
    }

    const json = (await resp.json()) as ServerExtractQuestionsResponse;
    if (!resp.ok || !json.ok) {
      if (json.code === 'GEMINI_NOT_CONFIGURED') {
        return { available: false, error: json.error };
      }
      return { available: true, data: json, error: json.error || `HTTP ${resp.status}` };
    }
    return { available: true, data: json };
  } catch {
    return { available: false };
  }
}

/**
 * Processes an entire multi-file batch (e.g. Sözel.pdf + Sayısal.pdf + Cevap_Anahtari.pdf,
 * or 2-column TYT.pdf + AnswerKey.jpg, or .docx / .json).
 */
export async function processMultiFileExamImportBatch(params: {
  files: QueuedImportFile[];
  examTrack: DenemeExamTrack;
  onProgress?: (progress: SmartBatchImportProgress) => void;
}): Promise<SmartBatchImportResult> {
  const accessToken = await getSupabaseAccessToken();
  const warnings: string[] = [];
  const renderedPages: RenderedBookletPage[] = [];
  const collectedQuestions: ExtractedQuestionDraft[] = [];
  const collectedAnswerKeys: ParsedAnswerKeyEntry[] = [];

  let serverAiReachable = true;
  let usedMultimodalAi = false;

  // Sort files so booklet files process before answer keys (nice predictable progress)
  const orderedFiles = [...params.files].sort((a, b) => {
    const rank = (r: ImportFileRole) =>
      r === 'BOOKLET_SOZEL' ? 1 : r === 'BOOKLET_SAYISAL' ? 2 : r === 'BOOKLET_ALL' ? 3 : 4;
    return rank(a.role) - rank(b.role);
  });

  for (let fIdx = 0; fIdx < orderedFiles.length; fIdx += 1) {
    const item = orderedFiles[fIdx];
    const isAnswerKey = item.role === 'ANSWER_KEY';
    let currentSubjectHint = defaultSubjectForRole(item.role, params.examTrack);

    params.onProgress?.({
      currentFileIndex: fIdx + 1,
      totalFiles: orderedFiles.length,
      fileName: item.fileName,
      phaseLabel: isAnswerKey ? 'Cevap anahtarı okunuyor...' : 'Dosya hazırlanıyor...',
    });

    // 1. JSON File (supports single-track LGS/TYT/KPSS and full 330-question multi-track bundles)
    if (item.kind === 'JSON') {
      const text = await item.file.text();
      const report = validateExamJsonImport(text, { requireFull330Bundle: false });
      if (!report.valid) {
        warnings.push(`${item.fileName}: ${report.errors[0] || 'JSON doğrulama hatası.'}`);
        continue;
      }
      for (const q of report.normalizedQuestions) {
        const questionTrack = q.exam_track || params.examTrack;
        collectedQuestions.push({
          id: `imp_json_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          sourceFileName: item.fileName,
          sourceFileId: item.id,
          pageNumber: 1,
          exam_track: questionTrack,
          subject: normalizeTurkishSubjectName(q.subject, questionTrack),
          original_question_order: q.question_order,
          question_order: q.question_order,
          topic: q.topic || q.subject,
          learning_outcome: q.learning_outcome || '',
          question_text: q.question_text,
          options: q.options.map((o) => ({
            option_label: o.option_label,
            option_text: o.option_text,
            option_asset_path: o.option_asset_path || null,
          })),
          correct_option: q.correct_option,
          explanation: q.explanation || '',
          difficulty: q.difficulty || 'MEDIUM',
          needs_visual: Boolean(q.asset_metadata?.image_path),
          diagram_bbox: null,
          cropped_image_data_url: null,
          asset_storage_path: q.asset_metadata?.image_path || null,
          selected: true,
        });
      }
      continue;
    }

    // 2. Word (.docx) File — dynamically load mammoth only when a DOCX file is uploaded
    if (item.kind === 'DOCX') {
      try {
        const mammothMod = await import('mammoth');
        const mammoth = mammothMod.default || mammothMod;
        const arrayBuffer = await item.file.arrayBuffer();
        const extracted = await mammoth.extractRawText({ arrayBuffer });
        const rawText = extracted.value || '';

        if (isAnswerKey) {
          let addedFromAi = false;
          if (serverAiReachable && rawText.trim().length > 10) {
            const aiRes = await callServerMultimodalExtractor(
              {
                mode: 'answer_key_text',
                examTrack: params.examTrack,
                rawText,
              },
              accessToken
            );
            if (!aiRes.available) serverAiReachable = false;
            if (aiRes.data?.ok && Array.isArray(aiRes.data.entries) && aiRes.data.entries.length > 0) {
              collectedAnswerKeys.push(...aiRes.data.entries);
              usedMultimodalAi = true;
              addedFromAi = true;
            }
          }
          if (!addedFromAi) {
            const localKeys = parseTurkishAnswerKeyText(rawText, params.examTrack);
            collectedAnswerKeys.push(...localKeys);
          }
        } else {
          const parsed = parseTurkishQuestionsFromText(rawText, {
            examTrack: params.examTrack,
            defaultSubject: currentSubjectHint,
            sourceFileName: item.fileName,
            sourceFileId: item.id,
            pageNumber: 1,
          });
          if (parsed.length === 0) {
            warnings.push(`${item.fileName}: Word belgesinden numaralı çoktan seçmeli soru tespit edilemedi.`);
          } else {
            collectedQuestions.push(...parsed);
          }
        }
      } catch (err) {
        warnings.push(
          `${item.fileName}: Word dosyası okunamadı (${err instanceof Error ? err.message : 'hata'}).`
        );
      }
      continue;
    }

    // 3. Single Image File (PNG / JPEG / WebP)
    if (item.kind === 'IMAGE') {
      try {
        const rendered = await renderUploadedImageFile(item.file, !isAnswerKey);
        const pageId = `${item.id}_p1`;
        renderedPages.push({
          id: pageId,
          fileId: item.id,
          fileName: item.fileName,
          pageNumber: 1,
          kind: 'IMAGE',
          marginRatio: isAnswerKey ? 0 : HEADER_FOOTER_MARGIN_RATIO,
          dataUrl: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
        });

        if (serverAiReachable) {
          const aiRes = await callServerMultimodalExtractor(
            {
              mode: isAnswerKey ? 'answer_key_page' : 'questions_page',
              examTrack: params.examTrack,
              fileRole: item.role,
              pageNumber: 1,
              imageBase64: rendered.base64,
              mimeType: rendered.mimeType,
              currentSubjectHint,
            },
            accessToken
          );

          if (!aiRes.available) {
            serverAiReachable = false;
            warnings.push(
              `${item.fileName}: Görsel çözümleme için sunucu Gemini AI bağlantısı bulunamadı; görseli "Görsel Kırp / Ekle" ile manuel bağlayabilirsiniz.`
            );
          } else if (aiRes.data?.ok) {
            usedMultimodalAi = true;
            if (isAnswerKey && aiRes.data.entries) {
              collectedAnswerKeys.push(...aiRes.data.entries);
            } else if (!isAnswerKey && aiRes.data.questions) {
              for (const q of aiRes.data.questions) {
                const cropped =
                  q.needs_visual && q.diagram_bbox
                    ? await cropNormalizedRegionFromDataUrl(rendered.dataUrl, q.diagram_bbox)
                    : null;
                collectedQuestions.push({
                  id: `imp_img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                  sourceFileName: item.fileName,
                  sourceFileId: item.id,
                  pageNumber: 1,
                  exam_track: params.examTrack,
                  subject: q.subject,
                  original_question_order: q.question_order,
                  question_order: q.question_order,
                  topic: q.topic || q.subject,
                  learning_outcome: '',
                  question_text: q.question_text,
                  options: q.options.map((o) => ({
                    option_label: o.option_label,
                    option_text: o.option_text,
                    option_asset_path: null,
                  })),
                  correct_option: null,
                  explanation: '',
                  difficulty: 'MEDIUM',
                  needs_visual: q.needs_visual,
                  diagram_bbox: q.diagram_bbox,
                  cropped_image_data_url: cropped,
                  asset_storage_path: null,
                  selected: true,
                });
              }
            }
          } else if (aiRes.error) {
            warnings.push(`${item.fileName}: ${aiRes.error}`);
          }
        } else {
          warnings.push(
            `${item.fileName}: Görsel tabanlı dosya eklendi (önizleme kırpıcısında kullanılabilir).`
          );
        }
      } catch (err) {
        warnings.push(
          `${item.fileName}: Görsel işlenemedi (${err instanceof Error ? err.message : 'hata'}).`
        );
      }
      continue;
    }

    // 4. Multi-Page PDF Booklet or Answer Key PDF (FAST TEXT-ONLY PASS — zero eager canvas rendering!)
    if (item.kind === 'PDF') {
      let pdfDoc: Awaited<ReturnType<typeof openPdfDocumentSafely>> | null = null;
      try {
        const arrayBuf = await item.file.arrayBuffer();
        pdfDoc = await openPdfDocumentSafely(arrayBuf);
        const totalPages = pdfDoc.numPages;
        const pageMarginRatio = isAnswerKey ? 0.03 : HEADER_FOOTER_MARGIN_RATIO;
        let emptyTextPages = 0;

        for (let p = 1; p <= totalPages; p += 1) {
          params.onProgress?.({
            currentFileIndex: fIdx + 1,
            totalFiles: orderedFiles.length,
            fileName: item.fileName,
            currentPage: p,
            totalPages,
            phaseLabel: isAnswerKey
              ? `Cevap Anahtarı sayfa ${p}/${totalPages} metni okunuyor...`
              : `Sayfa ${p}/${totalPages} (hızlı 2 sütun metin ayrıştırma)...`,
          });

          const extractedTwoColumnText = await extractFastPdfPageText(
            pdfDoc as unknown as { getPage: (n: number) => Promise<unknown> },
            p,
            pageMarginRatio
          );

          // Register lightweight lazy page descriptor (dataUrl left empty until user clicks "Görsel Ekle")
          renderedPages.push({
            id: `${item.id}_p${p}`,
            fileId: item.id,
            fileName: item.fileName,
            pageNumber: p,
            kind: 'PDF',
            marginRatio: pageMarginRatio,
            dataUrl: '',
            width: 0,
            height: 0,
          });

          if (extractedTwoColumnText.trim().length < 12) {
            emptyTextPages += 1;
            continue;
          }

          if (isAnswerKey) {
            let addedFromAi = false;
            if (serverAiReachable && extractedTwoColumnText.trim().length > 10) {
              const aiRes = await callServerMultimodalExtractor(
                {
                  mode: 'answer_key_text',
                  examTrack: params.examTrack,
                  rawText: extractedTwoColumnText.slice(0, 12_000),
                },
                accessToken
              );
              if (!aiRes.available) serverAiReachable = false;
              if (aiRes.data?.ok && Array.isArray(aiRes.data.entries) && aiRes.data.entries.length > 0) {
                collectedAnswerKeys.push(...aiRes.data.entries);
                usedMultimodalAi = true;
                addedFromAi = true;
              }
            }
            if (!addedFromAi) {
              const localKeys = parseTurkishAnswerKeyText(extractedTwoColumnText, params.examTrack);
              collectedAnswerKeys.push(...localKeys);
            }
          } else {
            const localQs = parseTurkishQuestionsFromText(extractedTwoColumnText, {
              examTrack: params.examTrack,
              defaultSubject: currentSubjectHint,
              sourceFileName: item.fileName,
              sourceFileId: item.id,
              pageNumber: p,
            });
            if (localQs.length > 0) {
              currentSubjectHint = localQs[localQs.length - 1].subject;
              collectedQuestions.push(...localQs);
            }
          }
        }

        if (emptyTextPages > 0 && emptyTextPages === totalPages) {
          warnings.push(
            `${item.fileName}: Tarama/görsel tabanlı PDF algılandı (seçilebilir metin yok). İsterseniz sayfaları PNG/JPEG olarak yükleyebilir veya "Görsel Ekle" ile kırpabilirsiniz.`
          );
        }
      } catch (err) {
        warnings.push(
          `${item.fileName}: PDF çözümlenemedi (${err instanceof Error ? err.message : 'hata'}).`
        );
      } finally {
        try {
          if (pdfDoc) {
            await pdfDoc.cleanup?.();
            const closable = pdfDoc as unknown as { destroy?: () => Promise<void> };
            await closable.destroy?.();
          }
        } catch {
          // ignore cleanup errors
        }
      }
    }
  }

  // Merge all booklet questions with any uploaded Answer Key files
  const merged = mergeBookletQuestionsWithAnswerKeys(
    collectedQuestions,
    collectedAnswerKeys,
    params.examTrack
  );

  // Assign clean initial sequential numbers while keeping original_question_order intact
  const numbered = merged.questions.map((q, idx) => ({
    ...q,
    question_order: idx + 1,
  }));

  if (!usedMultimodalAi && orderedFiles.some((f) => f.kind === 'PDF' || f.kind === 'IMAGE')) {
    warnings.push(
      'Hızlı yerel 2 sütunlu ayrıştırıcı kullanıldı (sayfa görselleri belleği yormamak için yalnızca "Görsel Ekle" tıklandığında çizilir).'
    );
  }

  return {
    questions: numbered,
    answerKeys: collectedAnswerKeys,
    renderedPages,
    matchedCount: merged.matchedCount,
    missingCount: merged.missingCount,
    usedMultimodalAi,
    warnings,
  };
}

function dataUrlToPngFile(dataUrl: string, fileName: string): File {
  const [header, b64] = dataUrl.split(',');
  const mime = header?.match(/data:([^;]+);/)?.[1] || 'image/png';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mime });
}

/**
 * Uploads any newly cropped question diagrams to Supabase private Storage (`exam-assets`),
 * updates `scholarship_exams.exam_tracks` dynamically to match Full Booklet or Curated 30/40 counts,
 * and atomically persists questions + options + private answer keys into a new version.
 */
export async function publishSmartImportedBooklet(params: {
  examId: string;
  examTrack: DenemeExamTrack;
  existingExamTracks: Record<DenemeExamTrack, ExamTrackConfig>;
  drafts: ExtractedQuestionDraft[];
  importMode: ImportCountMode;
  curatedTargetCount?: number;
  versionNote: string;
  publishImmediately: boolean;
  overwriteExistingTrack?: boolean;
  onStatus?: (msg: string) => void;
}): Promise<{
  ok: boolean;
  versionId?: string;
  versionNumber?: number;
  importedCount?: number;
  updatedTrackConfig?: ExamTrackConfig;
  error?: string;
}> {
  // Detect whether this batch contains multiple tracks (e.g. a 330-question multi-track JSON bundle)
  const distinctTracks = Array.from(
    new Set(params.drafts.map((d) => d.exam_track).filter(Boolean))
  ) as DenemeExamTrack[];
  const tracksToProcess: DenemeExamTrack[] =
    distinctTracks.length > 0 ? distinctTracks : [params.examTrack];

  const allFinalQuestions: ExtractedQuestionDraft[] = [];
  const updatedConfigsByTrack: Partial<Record<DenemeExamTrack, ExamTrackConfig>> = {};

  for (const tr of tracksToProcess) {
    const trackDrafts =
      tracksToProcess.length === 1
        ? params.drafts
        : params.drafts.filter((d) => d.exam_track === tr);
    if (trackDrafts.length === 0) continue;

    const built = applyImportCountModeAndBuildTrackConfig({
      questions: trackDrafts,
      examTrack: tr,
      mode: tracksToProcess.length > 1 ? 'FULL_BOOKLET' : params.importMode,
      curatedTargetCount: params.curatedTargetCount,
      existingTrackConfig: params.existingExamTracks?.[tr],
    });
    allFinalQuestions.push(...built.finalQuestions);
    updatedConfigsByTrack[tr] = built.updatedTrackConfig;
  }

  if (allFinalQuestions.length === 0) {
    return { ok: false, error: 'Aktarılacak seçili soru bulunamadı.' };
  }

  const missingAnswers = allFinalQuestions.filter((q) => !q.correct_option);
  if (missingAnswers.length > 0) {
    return {
      ok: false,
      error: `${missingAnswers.length} soruda doğru cevap (cevap anahtarı) eksik. Yayınlamadan önce işaretli soruları tamamlayınız.`,
    };
  }

  // 1. Upload cropped diagram PNGs to private `exam-assets` bucket
  const hydratedDrafts: ExtractedQuestionDraft[] = [];
  let uploadedCount = 0;
  for (let i = 0; i < allFinalQuestions.length; i += 1) {
    const q = allFinalQuestions[i];
    let storagePath = q.asset_storage_path || null;
    if (!storagePath && q.cropped_image_data_url) {
      params.onStatus?.(`Görseller yükleniyor (${uploadedCount + 1}) — Soru #${q.question_order}...`);
      const pngFile = dataUrlToPngFile(
        q.cropped_image_data_url,
        `booklet_${q.exam_track.toLowerCase()}_q${q.question_order}.png`
      );
      const up = await uploadExamAssetFile(pngFile, 'questions');
      if (!up.ok || !up.storagePath) {
        return {
          ok: false,
          error: `Soru #${q.question_order} görseli yüklenemedi: ${up.error || 'Depolama hatası'}`,
        };
      }
      storagePath = up.storagePath;
      uploadedCount += 1;
    }
    hydratedDrafts.push({
      ...q,
      asset_storage_path: storagePath,
    });
  }

  // 2. Build final atomic JSON payload per track (preserving each track's clean 1..N ordering)
  const jsonImportQuestions: Array<
    ReturnType<typeof applyImportCountModeAndBuildTrackConfig>['jsonImportQuestions'][number]
  > = [];
  for (const tr of tracksToProcess) {
    const trDrafts = hydratedDrafts.filter((q) => q.exam_track === tr);
    if (trDrafts.length === 0) continue;
    const rebuilt = applyImportCountModeAndBuildTrackConfig({
      questions: trDrafts,
      examTrack: tr,
      mode: 'FULL_BOOKLET',
      existingTrackConfig: updatedConfigsByTrack[tr],
    });
    jsonImportQuestions.push(...rebuilt.jsonImportQuestions);
    updatedConfigsByTrack[tr] = rebuilt.updatedTrackConfig;
  }

  const trackSummaryLabel =
    tracksToProcess.length > 1 ? tracksToProcess.join(' + ') : tracksToProcess[0];

  params.onStatus?.(
    `${jsonImportQuestions.length} soru ve gizli cevap anahtarı yeni sürüme aktarılıyor...`
  );
  const importRes = await importExamQuestionsBulkAtomic({
    examId: params.examId,
    questions: jsonImportQuestions,
    versionNote:
      params.versionNote.trim() ||
      `Akıllı Kitapçık (${trackSummaryLabel} · ${jsonImportQuestions.length} soru)`,
    publishImmediately: params.publishImmediately,
    preserveOtherTracks: true,
    overwriteExistingTrack: params.overwriteExistingTrack !== false,
  });

  if (!importRes.ok) {
    return importRes;
  }

  // 3. Dynamically sync scholarship_exams.exam_tracks for every imported track
  params.onStatus?.('Sınav soru sayısı, süre ve ders dağılımı güncelleniyor...');
  const nextTracks: Record<DenemeExamTrack, ExamTrackConfig> = {
    ...DEFAULT_EXAM_TRACK_CONFIGS,
    ...(params.existingExamTracks || {}),
    ...updatedConfigsByTrack,
  };

  const { error: trackErr } = await supabase
    .from('scholarship_exams')
    .update({ exam_tracks: nextTracks })
    .eq('id', params.examId);

  const primaryTrackConfig =
    updatedConfigsByTrack[params.examTrack] ||
    updatedConfigsByTrack[tracksToProcess[0]] ||
    DEFAULT_EXAM_TRACK_CONFIGS[params.examTrack];

  if (trackErr) {
    return {
      ok: true,
      versionId: importRes.versionId,
      versionNumber: importRes.versionNumber,
      importedCount: importRes.importedCount,
      updatedTrackConfig: primaryTrackConfig,
      error: `Sorular aktarıldı ancak sınav ders dağılımı güncellenemedi: ${trackErr.message}`,
    };
  }

  return {
    ok: true,
    versionId: importRes.versionId,
    versionNumber: importRes.versionNumber,
    importedCount: importRes.importedCount,
    updatedTrackConfig: primaryTrackConfig,
  };
}
