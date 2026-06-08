import { Pipe, PipeTransform } from '@angular/core';
import { marked, Tokens } from 'marked';
import DOMPurify from 'dompurify';

/**
 * Configure marked once at module load time.
 * Override the link renderer so all links open in a new tab
 * (placeholder until the right-sidebar document viewer is implemented).
 */
marked.use({
  renderer: {
    link(token: Tokens.Link): string | false {
      const titleAttr = token.title ? ` title="${token.title}"` : '';
      const href = token.href ?? '';
      return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer">${token.text}</a>`;
    },
  },
});

/**
 * MarkdownPipe — converts a Markdown string to sanitised HTML.
 *
 * Pipeline:
 *   raw Markdown  →  marked.parse()  →  DOMPurify.sanitize()  →  safe HTML
 *
 * DOMPurify config allows `target` and `rel` attributes so the
 * link renderer's `target="_blank" rel="noopener noreferrer"` survives sanitisation.
 *
 * Usage:
 *   <div [innerHTML]="message.content | markdown"></div>
 *
 * Applied only to completed (non-streaming) AI messages.
 */
@Pipe({
  name: 'markdown',
  standalone: true,
})
export class MarkdownPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) return '';
    const rawHtml = marked.parse(value) as string;
    return DOMPurify.sanitize(rawHtml, {
      ADD_ATTR: ['target', 'rel'],
    });
  }
}
