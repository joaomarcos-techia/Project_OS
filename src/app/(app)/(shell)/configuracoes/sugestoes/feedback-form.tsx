'use client';

import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import {
  startTransition,
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { uuidv4 } from '@/lib/ui/uuid';

import { submitFeedbackAction, type SubmitFeedbackState } from './actions';

const INITIAL: SubmitFeedbackState = { error: null };

/** Sem resposta do servidor não há resultado: a chave fica, e repetir devolve o mesmo protocolo. */
async function submit(
  previous: SubmitFeedbackState,
  formData: FormData,
): Promise<SubmitFeedbackState> {
  try {
    return await submitFeedbackAction(previous, formData);
  } catch (error) {
    unstable_rethrow(error);
    return {
      error:
        'Não recebemos a confirmação do envio. Seu texto continua aqui: envie de novo, e o relato não será duplicado.',
    };
  }
}

/** Rascunho de quem fecha o painel flutuante antes de terminar; vive só na memória da aba. */
export type FeedbackDraft = {
  title: string;
  description: string;
  category: string;
  priority: string;
  /** A mesma chave acompanha o texto: reenviar depois de reabrir não duplica o relato. */
  idempotencyKey: string;
};

const DRAFT_FIELDS = ['title', 'description', 'category', 'priority'] as const;

type DraftRef = { current: FeedbackDraft | null };

/** O envio vive em quem continua na tela: fechar o painel não perde o "enviando" nem o resultado. */
export function useFeedbackSubmission(draft?: DraftRef) {
  return useActionState(async (previous: SubmitFeedbackState, formData: FormData) => {
    const result = await submit(previous, formData);
    // Aqui, e não num efeito: o formulário pode já ter saído da tela quando a resposta chega.
    if (result.success && draft) draft.current = null;
    return result;
  }, INITIAL);
}

export function FeedbackForm({
  draft,
  submission,
}: {
  draft?: DraftRef;
  submission?: ReturnType<typeof useFeedbackSubmission>;
}) {
  const own = useFeedbackSubmission(draft);
  const [state, action, pending] = submission ?? own;
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [browser, setBrowser] = useState('');
  const [platform, setPlatform] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Pelos campos, e não por `defaultValue`: assim o `reset()` do sucesso volta ao vazio.
    const saved = draft?.current;
    for (const name of saved ? DRAFT_FIELDS : []) {
      const field = formRef.current?.elements.namedItem(name);
      if (field) (field as HTMLInputElement).value = saved![name];
    }
    setIdempotencyKey(saved?.idempotencyKey || uuidv4());
    setBrowser(navigator.userAgent.slice(0, 512));
    setPlatform((navigator.platform || 'unknown').slice(0, 256));
  }, [draft]);
  // Antes de a tela aceitar outra edição: o próximo relato já nasce vazio e com chave própria.
  useLayoutEffect(() => {
    // Com rascunho guardado, é texto novo (ou envio em curso) depois deste sucesso: não apagar.
    if (state.success && !draft?.current) {
      formRef.current?.reset();
      setIdempotencyKey(uuidv4());
    }
  }, [draft, state]);
  useEffect(() => {
    // O botão fica desabilitado durante o envio e perde o foco.
    if (state !== INITIAL) resultRef.current?.focus();
  }, [state]);

  const remember = (key: string) => {
    const form = formRef.current;
    if (!draft || !form) return;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '');
    draft.current = {
      title: text('title'),
      description: text('description'),
      category: text('category'),
      priority: text('priority'),
      idempotencyKey: key,
    };
  };

  // Por `onSubmit`: com `action`, o React limpa o formulário também quando o envio falha.
  const send = (newKey?: string) => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    if (newKey) {
      setIdempotencyKey(newKey);
      formData.set('idempotencyKey', newKey);
    }
    remember(newKey ?? idempotencyKey);
    startTransition(() => action(formData));
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send();
  };
  const sendAsNewReport = () => {
    if (formRef.current?.reportValidity()) send(uuidv4());
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onChange={() => remember(idempotencyKey)}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="browser" value={browser} />
      <input type="hidden" name="platform" value={platform} />
      <input type="hidden" name="appVersion" value="web" />
      <Field label="Título" htmlFor="feedback-title">
        <Input
          id="feedback-title"
          name="title"
          required
          minLength={4}
          maxLength={160}
          disabled={pending}
          placeholder="Resuma sua sugestão"
        />
      </Field>
      <Field label="Descrição" htmlFor="feedback-description">
        <Textarea
          id="feedback-description"
          name="description"
          required
          minLength={10}
          maxLength={8_000}
          disabled={pending}
          placeholder="Conte o problema, a ideia ou a melhoria que faria diferença no seu dia a dia."
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Categoria" htmlFor="feedback-category">
          <Select id="feedback-category" name="category" defaultValue="feature" disabled={pending}>
            <option value="feature">Nova funcionalidade</option>
            <option value="improvement">Melhoria</option>
            <option value="bug">Bug</option>
            <option value="other">Outro</option>
          </Select>
        </Field>
        <Field label="Prioridade percebida" htmlFor="feedback-priority">
          <Select id="feedback-priority" name="priority" defaultValue="medium" disabled={pending}>
            <option value="low">Baixa</option>
            <option value="medium">Média</option>
            <option value="high">Alta</option>
          </Select>
        </Field>
      </div>
      {state.error ? (
        <Alert ref={resultRef} tabIndex={-1} variant={state.needsNewReport ? 'warning' : 'danger'}>
          <p>{state.error}</p>
          {state.needsNewReport ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {state.protocol ? <ProtocolLink protocol={state.protocol} /> : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={sendAsNewReport}
              >
                Enviar como novo relato
              </Button>
            </div>
          ) : null}
        </Alert>
      ) : null}
      {state.success && state.protocol ? (
        <Alert ref={resultRef} tabIndex={-1} variant="success" title="Sugestão recebida">
          <p>Obrigado por nos ajudar a evoluir o produto. Guarde o protocolo para acompanhar.</p>
          <ProtocolLink protocol={state.protocol} />
        </Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" loading={pending} disabled={!idempotencyKey}>
          Enviar sugestão
        </Button>
      </div>
    </form>
  );
}

function ProtocolLink({ protocol }: { protocol: string }) {
  return (
    <Link
      href={`/configuracoes/sugestoes?protocolo=${protocol}`}
      scroll={false}
      className="font-medium break-all text-primary underline underline-offset-2"
    >
      Protocolo {protocol}
    </Link>
  );
}
