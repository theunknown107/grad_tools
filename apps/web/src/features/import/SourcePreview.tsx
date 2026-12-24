/**
 * The student's own document, beside what GradTools read from it.
 *
 * A picture is shown as it is; a PDF page is drawn on this device, so it works
 * inside the Android app, where a WebView cannot open a PDF. Word and Excel
 * files have no picture and get no preview.
 */

import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { cn } from '../../lib/cn.js';
import { renderPdfPage } from '../../lib/pdf-text.js';

export interface ImportSource {
  readonly file: File;
  /** From the file's own first bytes, not its name. */
  readonly kind: 'image' | 'pdf';
  readonly pages: number;
  /** Open from the start: what was read from a picture needs comparing. */
  readonly open: boolean;
}

async function pictureOf({ file, kind }: ImportSource, page: number): Promise<Blob | null> {
  if (kind === 'image') return file;
  const canvas = await renderPdfPage(await file.arrayBuffer(), page, { maxEdge: 1600 });
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      canvas.width = 0; // gives the page's memory back now, which a phone needs
      resolve(blob);
    });
  });
}

export function SourcePreview({ source }: { readonly source: ImportSource }) {
  const { file, kind, pages } = source;
  const [open, setOpen] = useState(source.open);
  const [page, setPage] = useState(1);
  const [large, setLarge] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let live = true;
    let made: string | null = null;
    setFailed(false);
    pictureOf({ file, kind, pages, open }, page)
      .then((blob) => {
        if (!live) return;
        if (blob === null) {
          setFailed(true);
          return;
        }
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      if (made !== null) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [open, file, kind, pages, page]);

  return (
    <Card asChild className="overflow-hidden">
      <details
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
        }}
        className="group"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-5 py-3 text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-ink-3 transition-transform duration-150 group-open:rotate-90"
          />
          <span className="min-w-0">
            Compare with your document
            <span className="block truncate text-[12px] font-normal text-ink-3">{file.name}</span>
          </span>
        </summary>
        <div className="border-t border-line">
          <div
            tabIndex={0}
            role="region"
            aria-label={`Your document, ${file.name}`}
            className="gt-inset max-h-[min(24rem,52dvh)] min-h-40 overflow-auto overscroll-contain p-3"
          >
            {failed ? (
              <p className="p-4 text-[13px] text-ink-2">
                This page could not be shown here. Open the file itself to compare.
              </p>
            ) : url === null ? (
              <div className="gt-skeleton h-56 rounded-lg" />
            ) : (
              <img
                src={url}
                alt={`Page ${String(page)} of ${file.name}`}
                className={cn(
                  'mx-auto block animate-fade rounded-lg',
                  large ? 'w-[200%] max-w-none' : 'max-w-full',
                )}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
            <Button
              size="sm"
              variant="ghost"
              className="gt-hit"
              icon={large ? <ZoomOut /> : <ZoomIn />}
              onClick={() => setLarge((current) => !current)}
            >
              {large ? 'Fit to width' : 'Zoom in'}
            </Button>
            {pages > 1 && (
              <span className="flex items-center gap-1 text-[12px] text-ink-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="gt-hit min-w-9"
                  aria-label="Previous page"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                Page {page} of {pages}
                <Button
                  size="sm"
                  variant="ghost"
                  className="gt-hit min-w-9"
                  aria-label="Next page"
                  disabled={page === pages}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </span>
            )}
          </div>
        </div>
      </details>
    </Card>
  );
}
