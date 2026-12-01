import { ExternalLink } from 'lucide-react';
import type { PlanoResult } from './plano-contracts';

export function PlanoResultCard({ result }: { result: PlanoResult }) {
  return (
    <article className="rounded-lg border border-border/70 bg-background p-3 space-y-2">
      <h4 className="font-medium leading-snug">{result.title}</h4>
      {result.summary && (
        <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">
          {result.summary}
        </p>
      )}
      <a
        href={result.url}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        Abrir plano de ação
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </article>
  );
}
