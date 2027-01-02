/**
 * POST /api/v1/me/documents/extract — AI reading of one result card or
 * timetable. Authority: docs/specs/13 §13.29.
 *
 * SIGNED IN, ALWAYS. The route sits behind the same session guard as every
 * other `/api/v1/me` route, and is mounted only where the student cloud AND
 * an AI key are configured — there is no anonymous AI endpoint in any mode.
 * The guard runs BEFORE the body is read, so an anonymous upload is refused
 * without being buffered.
 *
 * SIGNED IN IS NOT ENOUGH. The account must have accepted the current Terms, and
 * the request must say which AI notice the student agreed to. Both are checked
 * before the document is read, so a refused one is never held in memory.
 *
 * NOTHING IS KEPT. The body is the file's bytes (its declared type is ignored;
 * its signature decides). It is sent to the configured AI model inline,
 * the reply is validated and gated, and the review payload goes back to the
 * device. Nothing is written to the database, nothing about the document is
 * logged, and the request buffer is zeroed when the request ends. Saving is
 * the device's, after the student confirms.
 */

import express, { Router, type Request, type Response } from 'express';
import {
  AI_CONSENT_HEADER,
  AI_DOCUMENT_MAX_BYTES,
  AI_NOTICE_VERSION,
  DOCUMENT_AI_ROUTES,
} from '@gradtools/shared-types';
import { requireSession, sessionOf, type Session, type SessionSource } from '../auth/session.js';
import type { DocumentReader } from '../documents/gemini.js';
import { DocumentReadError, readDocument, type ReadFailure } from '../documents/read.js';
import { ApiError } from '../http/errors.js';
import { createDocumentLimiter } from '../http/rate-limit.js';

export interface DocumentRouterDeps {
  readonly verify: SessionSource;
  readonly reader: DocumentReader;
  readonly model: string;
  /** Whether this account has a recorded acceptance of the current Terms. */
  readonly termsAccepted: (session: Session) => Promise<boolean>;
}

const UNAVAILABLE = 'AI reading is temporarily unavailable. You can use Offline mode instead.';

/**
 * Safe, fixed words for each failure. No provider text, no model name and no
 * document text, ever — the technical reason goes to the diagnostic log.
 */
function toApiError(failure: ReadFailure): ApiError {
  switch (failure) {
    case 'too_large':
      return new ApiError('PAYLOAD_TOO_LARGE', 'This file is too large to read with AI.');
    case 'unsupported_type':
      return new ApiError(
        'VALIDATION_FAILED',
        'AI reading takes a PDF or a photo (JPG, PNG, WebP).',
      );
    case 'rate_limited':
      return new ApiError(
        'RATE_LIMITED',
        'AI reading is busy right now. You can use Offline mode instead.',
      );
    case 'timeout':
      return new ApiError(
        'DEPENDENCY_UNAVAILABLE',
        'AI reading took too long. You can use Offline mode instead.',
      );
    case 'invalid_reply':
      return new ApiError(
        'DEPENDENCY_UNAVAILABLE',
        'The AI reply was not in the expected form, so nothing from it was used. You can use Offline mode instead.',
      );
    case 'not_configured':
    case 'model_unavailable':
    case 'non_zero_cost':
    case 'service':
      return new ApiError('DEPENDENCY_UNAVAILABLE', UNAVAILABLE);
  }
}

export function createDocumentRouter(deps: DocumentRouterDeps): Router {
  const router = Router();
  const guard = requireSession(deps.verify);

  router.post(
    DOCUMENT_AI_ROUTES.extract,
    // The expensive path: a materially stricter per-IP limit than the /api/v1
    // baseline, applied before auth so a flood cannot even reach verification.
    createDocumentLimiter(),
    guard,
    async (req, _res, next) => {
      if (req.get(AI_CONSENT_HEADER) !== AI_NOTICE_VERSION) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Agree to the AI reading notice before sending a document.',
        );
      }
      if (!(await deps.termsAccepted(sessionOf(req)))) {
        throw new ApiError(
          'VALIDATION_FAILED',
          'Accept the current Terms before using AI reading.',
        );
      }
      next();
    },
    express.raw({ type: () => true, limit: AI_DOCUMENT_MAX_BYTES }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'private, no-store');
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        throw new ApiError('VALIDATION_FAILED', 'Attach the document to read.');
      }
      try {
        res.json(await readDocument(body, deps.reader, deps.model));
      } catch (error) {
        if (error instanceof DocumentReadError) throw toApiError(error.failure);
        throw toApiError('service');
      } finally {
        body.fill(0);
      }
    },
  );

  return router;
}
