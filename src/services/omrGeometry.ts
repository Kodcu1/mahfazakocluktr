import jsQR from 'jsqr';
import {
  DEFAULT_EXAM_TRACK_CONFIGS,
  DenemeExamTrack,
  OmrMarkStatus,
  OmrRecognizedRow,
} from '../config/denemeSinaviConfig';

// Standard A4 in PDF points (72 DPI)
export const OMR_A4_WIDTH_PT = 595.28;
export const OMR_A4_HEIGHT_PT = 841.89;

export interface NormalizedPoint {
  x: number; // 0..1 of A4 width
  y: number; // 0..1 of A4 height
}

export interface OmrBubbleCoord {
  questionOrder: number;
  optionLabel: 'A' | 'B' | 'C' | 'D' | 'E';
  /** Normalized A4 center X (0..1) */
  nx: number;
  /** Normalized A4 center Y (0..1) */
  ny: number;
  /** Normalized radius relative to A4 width */
  nr: number;
}

export interface OmrLayoutSpec {
  track: DenemeExamTrack;
  questionCount: number;
  columns: number;
  rowsPerColumn: number;
  columnStartXs: number[];
  optionStepX: number;
  optionLabels: Array<'A' | 'B' | 'C' | 'D' | 'E'>;
  fiducials: {
    tl: NormalizedPoint;
    tr: NormalizedPoint;
    bl: NormalizedPoint;
    br: NormalizedPoint;
    sizeNormX: number;
    sizeNormY: number;
  };
  bubbles: OmrBubbleCoord[];
}

export const OMR_FIDUCIAL_CENTERS = {
  tl: { x: 0.055, y: 0.045 },
  tr: { x: 0.945, y: 0.045 },
  bl: { x: 0.055, y: 0.955 },
  br: { x: 0.945, y: 0.955 },
  sizeNormX: 18 / OMR_A4_WIDTH_PT,
  sizeNormY: 18 / OMR_A4_HEIGHT_PT,
};

/**
 * Shared calibrated A4 optical form layout specification used identically by:
 * 1) A4 PDF Optical Sheet Generator (`omrSheetPdfService.ts`)
 * 2) Browser Web Worker Bubble Reader (`omrWorker.ts` -> `analyzeOmrImageData`)
 *
 * Authentic MEB / ÖSYM single-page A4 density:
 *  - LGS (90 Questions, A-D): 3 columns × 30 rows
 *  - YKS_TYT & KPSS (120 Questions, A-E): 4 columns × 30 rows
 */
export function getOmrLayoutSpec(track: DenemeExamTrack): OmrLayoutSpec {
  const cfg = DEFAULT_EXAM_TRACK_CONFIGS[track];
  const optionLabels: Array<'A' | 'B' | 'C' | 'D' | 'E'> =
    cfg.optionCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  const isThreeColumn = cfg.questionCount <= 90;
  const columns = isThreeColumn ? 3 : 4;
  const rowsPerColumn = Math.ceil(cfg.questionCount / columns); // 30 for LGS 90 & YKS/KPSS 120
  const columnStartXs = isThreeColumn ? [0.135, 0.425, 0.715] : [0.115, 0.335, 0.555, 0.775];
  const optionStepX = isThreeColumn ? 0.044 : 0.032;
  const startY = 0.258;
  const rowStepY = 0.021; // Row 30 at y=0.867, strictly clear of bottom fiducials (y=0.955)
  const bubbleRadiusNormX = (isThreeColumn ? 5.2 : 4.6) / OMR_A4_WIDTH_PT;

  const bubbles: OmrBubbleCoord[] = [];
  for (let q = 1; q <= cfg.questionCount; q += 1) {
    const colIdx = Math.min(columns - 1, Math.floor((q - 1) / rowsPerColumn));
    const rowIdx = (q - 1) % rowsPerColumn;
    const baseX = columnStartXs[colIdx];
    const ny = startY + rowIdx * rowStepY;

    optionLabels.forEach((optLabel, optIdx) => {
      bubbles.push({
        questionOrder: q,
        optionLabel: optLabel,
        nx: baseX + optIdx * optionStepX,
        ny,
        nr: bubbleRadiusNormX,
      });
    });
  }

  return {
    track,
    questionCount: cfg.questionCount,
    columns,
    rowsPerColumn,
    columnStartXs,
    optionStepX,
    optionLabels,
    fiducials: OMR_FIDUCIAL_CENTERS,
    bubbles,
  };
}

export interface OmrQrPayload {
  s?: string; // sheet_uid
  c?: string; // exam_code
  t?: DenemeExamTrack; // track
  v?: number; // template/exam version
  e?: string; // exam_id
}

export interface OmrAnalysisResult {
  qrPayload: OmrQrPayload | null;
  detectedTrack: DenemeExamTrack;
  fiducialsDetected: boolean;
  overallConfidence: number;
  status: 'NEEDS_REVIEW' | 'VERIFIED';
  flaggedQuestions: number[];
  answers: OmrRecognizedRow[];
}

function getLuma(data: Uint8ClampedArray, idx: number): number {
  return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
}

function findCornerFiducial(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  searchMinX: number,
  searchMaxX: number,
  searchMinY: number,
  searchMaxY: number
): { x: number; y: number; found: boolean } {
  const x0 = Math.max(0, Math.floor(searchMinX * width));
  const x1 = Math.min(width - 1, Math.ceil(searchMaxX * width));
  const y0 = Math.max(0, Math.floor(searchMinY * height));
  const y1 = Math.min(height - 1, Math.ceil(searchMaxY * height));

  // Estimate quadrant background brightness (85th percentile sample)
  let sumBg = 0;
  let countBg = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 300));
  for (let y = y0; y <= y1; y += step * 2) {
    for (let x = x0; x <= x1; x += step * 2) {
      sumBg += getLuma(data, (y * width + x) * 4);
      countBg += 1;
    }
  }
  const avgBg = countBg > 0 ? sumBg / countBg : 220;
  const darkThreshold = Math.min(115, avgBg * 0.52);

  let sumX = 0;
  let sumY = 0;
  let darkCount = 0;

  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const luma = getLuma(data, (y * width + x) * 4);
      if (luma < darkThreshold) {
        sumX += x;
        sumY += y;
        darkCount += 1;
      }
    }
  }

  const expectedMinPixels = Math.max(8, Math.floor(((width * 0.014) / step) * ((height * 0.01) / step)));
  if (darkCount >= expectedMinPixels) {
    return {
      x: sumX / darkCount,
      y: sumY / darkCount,
      found: true,
    };
  }

  return {
    x: ((searchMinX + searchMaxX) / 2) * width,
    y: ((searchMinY + searchMaxY) / 2) * height,
    found: false,
  };
}

/**
 * Bilinear coordinate mapping from canonical A4 normalized coordinates (0..1)
 * using the 4 detected fiducial corner points to compensate for scan offset, scale, tilt, and skew.
 */
function buildFiducialMapper(
  tl: { x: number; y: number },
  tr: { x: number; y: number },
  bl: { x: number; y: number },
  br: { x: number; y: number }
) {
  const f = OMR_FIDUCIAL_CENTERS;
  const spanX = f.tr.x - f.tl.x;
  const spanY = f.bl.y - f.tl.y;

  return (nx: number, ny: number): { x: number; y: number } => {
    const u = (nx - f.tl.x) / spanX;
    const v = (ny - f.tl.y) / spanY;
    const topX = tl.x + (tr.x - tl.x) * u;
    const topY = tl.y + (tr.y - tl.y) * u;
    const botX = bl.x + (br.x - bl.x) * u;
    const botY = bl.y + (br.y - bl.y) * u;
    return {
      x: topX + (botX - topX) * v,
      y: topY + (botY - topY) * v,
    };
  };
}

/**
 * Pure calibrated optical bubble recognition engine (zero DOM dependency).
 * Runs inside Web Worker in browser AND directly in Node unit tests.
 */
export function analyzeOmrImageData(
  image: { data: Uint8ClampedArray; width: number; height: number },
  trackOverride?: DenemeExamTrack
): OmrAnalysisResult {
  const { data, width, height } = image;

  // 1. Decode opaque QR code (if present)
  let qrPayload: OmrQrPayload | null = null;
  try {
    const qrResult = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
    if (qrResult?.data) {
      const parsed = JSON.parse(qrResult.data);
      if (parsed && typeof parsed === 'object') {
        qrPayload = parsed as OmrQrPayload;
      }
    }
  } catch {
    qrPayload = null;
  }

  const detectedTrack: DenemeExamTrack =
    trackOverride ||
    (qrPayload?.t && ['LGS', 'YKS_TYT', 'KPSS'].includes(qrPayload.t) ? qrPayload.t : 'YKS_TYT');

  // 2. Detect 4 corner fiducial alignment squares (strictly isolated from bubble grid y <= 0.875)
  const tl = findCornerFiducial(data, width, height, 0.01, 0.11, 0.01, 0.10);
  const tr = findCornerFiducial(data, width, height, 0.89, 0.99, 0.01, 0.10);
  const bl = findCornerFiducial(data, width, height, 0.01, 0.11, 0.905, 0.995);
  const br = findCornerFiducial(data, width, height, 0.89, 0.99, 0.905, 0.995);

  const fiducialsDetected = tl.found && tr.found && bl.found && br.found;

  const mapPoint = fiducialsDetected
    ? buildFiducialMapper(tl, tr, bl, br)
    : (nx: number, ny: number) => ({ x: nx * width, y: ny * height });

  const sheetWidthPx = fiducialsDetected
    ? Math.hypot(tr.x - tl.x, tr.y - tl.y) / (OMR_FIDUCIAL_CENTERS.tr.x - OMR_FIDUCIAL_CENTERS.tl.x)
    : width;

  const layout = getOmrLayoutSpec(detectedTrack);
  const bubblesByQuestion = new Map<number, OmrBubbleCoord[]>();
  for (const b of layout.bubbles) {
    const list = bubblesByQuestion.get(b.questionOrder) || [];
    list.push(b);
    bubblesByQuestion.set(b.questionOrder, list);
  }

  const SOLID_THRESHOLD = 0.34;
  const AMBIGUOUS_THRESHOLD = 0.17;
  const MIN_CLEAR_MARGIN = 0.13;

  const answers: OmrRecognizedRow[] = [];
  const flaggedQuestions: number[] = [];
  let confidenceSum = 0;

  for (let q = 1; q <= layout.questionCount; q += 1) {
    const rowBubbles = bubblesByQuestion.get(q) || [];
    if (rowBubbles.length === 0) continue;

    // 3. Local paper-white illumination normalization around this question row
    const firstPt = mapPoint(rowBubbles[0].nx, rowBubbles[0].ny);
    const lastPt = mapPoint(rowBubbles[rowBubbles.length - 1].nx, rowBubbles[rowBubbles.length - 1].ny);
    const rPx = Math.max(2.5, rowBubbles[0].nr * sheetWidthPx);
    const sampleYOffset = Math.max(3, Math.round(rPx * 1.45));

    const bgSamples: number[] = [];
    for (const yOff of [-sampleYOffset, sampleYOffset]) {
      for (let s = 0; s <= 6; s += 1) {
        const sx = Math.round(firstPt.x + ((lastPt.x - firstPt.x) * s) / 6);
        const sy = Math.round(firstPt.y + yOff);
        if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
          bgSamples.push(getLuma(data, (sy * width + sx) * 4));
        }
      }
    }
    bgSamples.sort((a, b) => a - b);
    const localPaperLuma =
      bgSamples.length > 0 ? bgSamples[Math.floor(bgSamples.length * 0.75)] : 240;

    // 4. Sample interior ink density for each option bubble (strictly inside outer printed circle)
    const innerRadius = Math.max(1.6, rPx * 0.56);
    const innerRadiusSq = innerRadius * innerRadius;
    const intensities: Record<string, number> = {};
    const scoredOptions: Array<{ label: 'A' | 'B' | 'C' | 'D' | 'E'; intensity: number }> = [];

    for (const b of rowBubbles) {
      const center = mapPoint(b.nx, b.ny);
      const minX = Math.max(0, Math.floor(center.x - innerRadius));
      const maxX = Math.min(width - 1, Math.ceil(center.x + innerRadius));
      const minY = Math.max(0, Math.floor(center.y - innerRadius));
      const maxY = Math.min(height - 1, Math.ceil(center.y + innerRadius));

      let lumaSum = 0;
      let pxCount = 0;
      for (let py = minY; py <= maxY; py += 1) {
        const dy = py - center.y;
        for (let px = minX; px <= maxX; px += 1) {
          const dx = px - center.x;
          if (dx * dx + dy * dy > innerRadiusSq) continue;
          lumaSum += getLuma(data, (py * width + px) * 4);
          pxCount += 1;
        }
      }

      const meanInteriorLuma = pxCount > 0 ? lumaSum / pxCount : localPaperLuma;
      const normalizedDarkness = Math.max(
        0,
        Math.min(1, (localPaperLuma - meanInteriorLuma) / Math.max(45, localPaperLuma))
      );
      const roundedIntensity = Math.round(normalizedDarkness * 1000) / 1000;
      intensities[b.optionLabel] = roundedIntensity;
      scoredOptions.push({ label: b.optionLabel, intensity: roundedIntensity });
    }

    scoredOptions.sort((a, b) => b.intensity - a.intensity);
    const top1 = scoredOptions[0];
    const top2 = scoredOptions[1] || { label: 'B' as const, intensity: 0 };
    const delta = top1.intensity - top2.intensity;

    let markStatus: OmrMarkStatus = 'BLANK';
    let detectedOption: 'A' | 'B' | 'C' | 'D' | 'E' | null = null;
    let confidence = 0.96;

    const solidMarks = scoredOptions.filter((s) => s.intensity >= SOLID_THRESHOLD);

    if (
      solidMarks.length >= 2 ||
      (top1.intensity >= AMBIGUOUS_THRESHOLD &&
        top2.intensity >= AMBIGUOUS_THRESHOLD &&
        delta < 0.11)
    ) {
      markStatus = 'MULTI_MARK';
      detectedOption = null;
      confidence = Math.max(0.15, Math.round((0.45 - Math.min(0.3, top2.intensity)) * 1000) / 1000);
      flaggedQuestions.push(q);
    } else if (top1.intensity >= SOLID_THRESHOLD && delta >= MIN_CLEAR_MARGIN) {
      markStatus = 'FILLED';
      detectedOption = top1.label;
      confidence = Math.min(0.99, Math.round((0.78 + Math.min(0.21, delta * 0.4)) * 1000) / 1000);
    } else if (top1.intensity >= AMBIGUOUS_THRESHOLD) {
      markStatus = 'LOW_CONFIDENCE';
      detectedOption = top1.label;
      confidence = Math.max(0.3, Math.min(0.72, Math.round((top1.intensity + delta) * 1000) / 1000));
      flaggedQuestions.push(q);
    } else {
      markStatus = 'BLANK';
      detectedOption = null;
      confidence = Math.max(0.88, Math.round((0.99 - top1.intensity * 0.5) * 1000) / 1000);
    }

    confidenceSum += confidence;
    answers.push({
      question_order: q,
      detected_option: detectedOption,
      final_option: markStatus === 'FILLED' ? detectedOption : null,
      confidence,
      mark_status: markStatus,
      bubble_intensities: intensities,
      reviewed: false,
    });
  }

  const overallConfidence =
    answers.length > 0 ? Math.round((confidenceSum / answers.length) * 1000) / 1000 : 0;

  return {
    qrPayload,
    detectedTrack,
    fiducialsDetected,
    overallConfidence,
    status: flaggedQuestions.length > 0 || !fiducialsDetected ? 'NEEDS_REVIEW' : 'VERIFIED',
    flaggedQuestions,
    answers,
  };
}

/**
 * Pure raster synthesizer used for calibration diagnostics and automated OMR unit tests.
 * Generates an A4 bitmap with 4 fiducial markers, bubble outlines, and specified marks
 * (solid marks, double marks, faint smudges, and optional lighting shadow / shift).
 */
export function renderSyntheticOmrBitmap(params: {
  track: DenemeExamTrack;
  width?: number;
  height?: number;
  marks: Record<
    number,
    Array<{ option: 'A' | 'B' | 'C' | 'D' | 'E'; darkness: number }>
  >;
  shiftX?: number;
  shiftY?: number;
  lightingGradient?: number;
}): { data: Uint8ClampedArray; width: number; height: number } {
  const width = params.width || 600;
  const height = params.height || 848;
  const shiftX = params.shiftX || 0;
  const shiftY = params.shiftY || 0;
  const gradient = params.lightingGradient || 0;
  const data = new Uint8ClampedArray(width * height * 4);

  // Fill white paper with optional uneven lighting gradient
  for (let y = 0; y < height; y += 1) {
    const shade = Math.round(gradient * (y / height));
    const val = Math.max(130, 248 - shade);
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  const drawRect = (cx: number, cy: number, halfW: number, halfH: number, luma: number) => {
    for (let y = Math.floor(cy - halfH); y <= Math.ceil(cy + halfH); y += 1) {
      if (y < 0 || y >= height) continue;
      for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x += 1) {
        if (x < 0 || x >= width) continue;
        const idx = (y * width + x) * 4;
        data[idx] = luma;
        data[idx + 1] = luma;
        data[idx + 2] = luma;
      }
    }
  };

  const drawBubble = (cx: number, cy: number, r: number, fillDarkness: number) => {
    const outerR2 = r * r;
    const innerRingR2 = (r - 1.3) * (r - 1.3);
    const fillR2 = (r * 0.78) * (r * 0.78);
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y += 1) {
      if (y < 0 || y >= height) continue;
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x += 1) {
        if (x < 0 || x >= width) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        const idx = (y * width + x) * 4;
        if (d2 <= outerR2 && d2 >= innerRingR2) {
          data[idx] = 90;
          data[idx + 1] = 90;
          data[idx + 2] = 90;
        } else if (fillDarkness > 0 && d2 <= fillR2) {
          const base = data[idx];
          const next = Math.max(12, Math.round(base * (1 - fillDarkness)));
          data[idx] = next;
          data[idx + 1] = next;
          data[idx + 2] = next;
        }
      }
    }
  };

  const layout = getOmrLayoutSpec(params.track);
  const f = layout.fiducials;
  const fhW = (f.sizeNormX * width) / 2;
  const fhH = (f.sizeNormY * height) / 2;

  for (const pt of [f.tl, f.tr, f.bl, f.br]) {
    drawRect(pt.x * width + shiftX, pt.y * height + shiftY, fhW, fhH, 15);
  }

  for (const b of layout.bubbles) {
    const qMarks = params.marks[b.questionOrder] || [];
    const hit = qMarks.find((m) => m.option === b.optionLabel);
    drawBubble(
      b.nx * width + shiftX,
      b.ny * height + shiftY,
      b.nr * width,
      hit ? hit.darkness : 0
    );
  }

  return { data, width, height };
}
