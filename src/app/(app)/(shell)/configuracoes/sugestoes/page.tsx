import type { Metadata } from 'next';
import Link from 'next/link';
import { Lightbulb } from 'lucide-react';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { requirePageUser } from '@/lib/auth/page-guard';
import { requireClinicId } from '@/lib/auth/tenant-context';
import {
  getOwnFeedbackProgress,
  listOwnFeedbackSuggestions,
  type FeedbackStatus,
} from '@/contexts/feedback/internal/suggestions';
import { getClinicTimezone } from '@/contexts/tenancy/queries';

import { FeedbackForm } from './feedback-form';

export const metadata: Metadata = { title: 'Sugestões' };

export const dynamic = 'force-dynamic';

const STATUS: Record<
  FeedbackStatus,
  { label: string; tone: 'gray' | 'blue' | 'amber' | 'violet' | 'green' | 'red' }
> = {
  received: { label: 'Recebido', tone: 'gray' },
  under_review: { label: 'Em análise', tone: 'blue' },
  planned: { label: 'Planejado', tone: 'violet' },
  in_development: { label: 'Em desenvolvimento', tone: 'amber' },
  completed: { label: 'Concluído', tone: 'green' },
  rejected: { label: 'Recusado', tone: 'red' },
  archived: { label: 'Arquivado', tone: 'gray' },
};

type SearchParams = { protocolo?: string | string[]; cursor?: string | string[] };

const single = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

export default async function SugestoesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requirePageUser();
  const clinicId = await requireClinicId();
  const params = await searchParams;
  const protocol = single(params.protocolo);
  const cursor = single(params.cursor);
  const [{ items, nextCursor }, progress, timeZone] = await Promise.all([
    listOwnFeedbackSuggestions(clinicId, user.userId, cursor),
    protocol ? getOwnFeedbackProgress(clinicId, user.userId, protocol) : null,
    getClinicTimezone(clinicId),
  ]);
  const day = (value: string) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone }).format(new Date(value));
  const moment = (value: string) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(value),
    );

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Configurações', href: '/configuracoes' }, { label: 'Sugestões' }]}
        title="Sugestões"
        description="Envie ideias, melhorias ou bugs diretamente para o time da Qoro."
      />
      <div className="grid gap-(--sp-5) xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.72fr)]">
        <Card>
          <CardContent>
            <FeedbackForm />
          </CardContent>
        </Card>
        <section aria-labelledby="feedback-history" className="flex flex-col gap-3">
          <div>
            <h2 id="feedback-history" className="text-(length:--fs-lg) font-semibold">
              Seus envios
            </h2>
            <p className="text-(length:--fs-sm) text-fg-muted">
              Apenas você visualiza este histórico.
            </p>
          </div>
          {protocol && !progress ? (
            <Alert variant="info" title="Protocolo indisponível">
              Confira o número ou escolha um dos seus envios.
            </Alert>
          ) : null}
          {progress ? (
            <Card>
              <CardContent className="flex flex-col gap-3">
                <div className="min-w-0">
                  <h3 className="text-(length:--fs-sm) font-semibold break-words">
                    {progress.suggestion.title}
                  </h3>
                  <p className="mt-1 text-(length:--fs-xs) break-all text-fg-muted">
                    Protocolo {progress.suggestion.id}
                  </p>
                </div>
                <ol className="flex flex-col gap-2" aria-label="Andamento">
                  {progress.steps.map((step) => (
                    <li
                      key={`${step.at}-${step.status}`}
                      className="flex items-center justify-between gap-3 text-(length:--fs-sm)"
                    >
                      <Badge tone={STATUS[step.status].tone}>{STATUS[step.status].label}</Badge>
                      <time dateTime={step.at} className="text-fg-muted">
                        {moment(step.at)}
                      </time>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          ) : null}
          {items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-fg-muted">
                <Lightbulb aria-hidden="true" className="size-6 text-primary" />
                <p className="text-(length:--fs-sm)">
                  {cursor ? 'Não há envios mais antigos.' : 'Nenhuma sugestão enviada ainda.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((suggestion) => {
                const status = STATUS[suggestion.status];
                return (
                  <li key={suggestion.id}>
                    <Card>
                      <CardContent className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-(length:--fs-sm) font-semibold">
                            <Link
                              href={`/configuracoes/sugestoes?protocolo=${suggestion.id}`}
                              prefetch={false}
                              className="hover:underline"
                              aria-current={
                                suggestion.id === progress?.suggestion.id ? 'true' : undefined
                              }
                            >
                              {suggestion.title}
                            </Link>
                          </h3>
                          <p className="mt-1 text-(length:--fs-xs) text-fg-muted">
                            {day(suggestion.createdAt)}
                          </p>
                        </div>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          {cursor || nextCursor ? (
            <nav aria-label="Páginas dos seus envios" className="flex flex-wrap gap-2">
              {cursor ? (
                <Link
                  href="/configuracoes/sugestoes"
                  className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                >
                  Mais recentes
                </Link>
              ) : null}
              {nextCursor ? (
                <Link
                  href={`/configuracoes/sugestoes?cursor=${encodeURIComponent(nextCursor)}`}
                  className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                >
                  Envios anteriores
                </Link>
              ) : null}
            </nav>
          ) : null}
        </section>
      </div>
    </>
  );
}
