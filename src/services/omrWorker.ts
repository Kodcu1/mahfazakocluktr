import { analyzeOmrImageData, OmrAnalysisResult } from './omrGeometry';
import { DenemeExamTrack } from '../config/denemeSinaviConfig';

export interface OmrWorkerRequest {
  id: string;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  trackOverride?: DenemeExamTrack;
}

export interface OmrWorkerResponse {
  id: string;
  ok: boolean;
  result?: OmrAnalysisResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<OmrWorkerRequest>) => {
  const req = event.data;
  try {
    const data = new Uint8ClampedArray(req.buffer);
    const result = analyzeOmrImageData(
      { data, width: req.width, height: req.height },
      req.trackOverride
    );
    const response: OmrWorkerResponse = {
      id: req.id,
      ok: true,
      result,
    };
    self.postMessage(response);
  } catch (err) {
    const response: OmrWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Optik tarama işlenemedi.',
    };
    self.postMessage(response);
  }
};
