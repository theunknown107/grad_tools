/**
 * Asking the GradTools server to read a document with AI.
 *
 * WHAT LEAVES THE DEVICE: the one file the student chose — a PDF as a picture
 * of its first page, rendered here — sent to the GradTools API, which sends it
 * to the configured AI model and returns what it read. Only after the student
 * agrees to the AI notice, only from an account that has accepted the current
 * Terms (the server checks both), and never an AI key — the browser
 * never holds one. The reply is validated here too, with the same strict
 * schema the server uses; nothing is saved until the student confirms it.
 */

import {
  AI_CONSENT_HEADER,
  AI_DOCUMENT_MAX_BYTES,
  AI_NOTICE_VERSION,
  aiReviewSchema,
  DOCUMENT_AI_ROUTES,
  type AiReview,
} from '@gradtools/shared-types';
import { renderPdfPage } from '../lib/pdf-text.js';
import { apiBaseUrl } from './reference.js';

/**
 * The free AI models read images, not PDFs, so a PDF is rendered on the device
 * (the same renderer the offline OCR path uses) — no cloud PDF parser.
 * ponytail: first page only; a result card or timetable is one page. Send
 * every page when a multi-page document needs AI.
 */
async function asImage(file: File): Promise<Blob> {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return file;
  const canvas = await renderPdfPage(await file.arrayBuffer(), 1);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null)
        reject(new DocumentAiError('This PDF could not be prepared for AI reading.'));
      else resolve(blob);
    }, 'image/png');
  });
}

/** The longest side a shrunk photo keeps: about 200 dpi for an A4 page. */
const SHRUNK_SIDE = 2400;

/** The server accepts 4 MB and a phone photo is often larger, so a larger one is resized. */
async function withinLimit(image: Blob): Promise<Blob> {
  if (image.size <= AI_DOCUMENT_MAX_BYTES) return image;
  const failed = new DocumentAiError('This photo could not be prepared for AI reading.');
  const bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' }).catch(() => {
    throw failed;
  });
  const scale = Math.min(1, SHRUNK_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob === null ? reject(failed) : resolve(blob)), 'image/jpeg', 0.85);
  });
}

export class DocumentAiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentAiError';
  }
}

/** CALL ONLY AFTER `AiConsentDialog` was agreed to: this tells the server it was. */
export async function readWithAi(
  file: File,
  token: string,
  signal?: AbortSignal,
): Promise<AiReview> {
  const upload = await withinLimit(await asImage(file));
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${DOCUMENT_AI_ROUTES.extract}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/octet-stream',
        [AI_CONSENT_HEADER]: AI_NOTICE_VERSION,
      },
      body: upload,
      ...(signal === undefined ? {} : { signal }),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new DocumentAiError('Could not reach GradTools to read this with AI.');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error?: { message?: unknown } }).error?.message
        : undefined;
    throw new DocumentAiError(
      typeof message === 'string'
        ? message
        : response.status === 404
          ? 'AI reading is not available on this server.'
          : 'AI reading failed.',
    );
  }

  const review = aiReviewSchema.safeParse(body);
  if (!review.success) throw new DocumentAiError('The AI reading came back in an unexpected form.');
  return review.data;
}
