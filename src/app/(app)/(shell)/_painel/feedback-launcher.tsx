'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';

import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';

import {
  FeedbackForm,
  useFeedbackSubmission,
  type FeedbackDraft,
} from '../configuracoes/sugestoes/feedback-form';

/**
 * Onde o botão não aparece: em Conversas ele cobriria o envio de mensagem; em Sugestões o mesmo
 * formulário já está na tela (e os identificadores dos campos se repetiriam).
 */
const HIDDEN_ROUTES = ['/conversas', '/configuracoes/sugestoes'];

/** Feedback flutuante: relatar de qualquer tela, sem perder o lugar. */
export function FeedbackLauncher() {
  const pathname = usePathname() ?? '';
  const [open, setOpen] = useState(false);
  const draft = useRef<FeedbackDraft | null>(null);
  const submission = useFeedbackSubmission(draft);

  // O protocolo e "Meus envios" levam a outra tela: o painel não acompanha.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return null;
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger
        aria-label="Enviar feedback"
        title="Enviar feedback"
        data-feedback-launcher=""
        className="fixed right-4 bottom-4 z-(--z-sticky) grid size-12 place-items-center rounded-full border border-border-2 bg-surface text-primary shadow-(--elev-popover) transition-colors hover:bg-surface-hover focus-visible:shadow-(--focus-ring) focus-visible:outline-none print:hidden"
      >
        <MessageSquarePlus aria-hidden="true" className="size-5" />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="flex-col items-start gap-1 pr-14">
          <DrawerTitle>Enviar feedback</DrawerTitle>
          <DrawerDescription>
            Conte um problema ou uma ideia. Não inclua dados de pacientes.
          </DrawerDescription>
          <Link
            href="/configuracoes/sugestoes"
            prefetch={false}
            className="text-(length:--fs-sm) font-medium text-primary underline underline-offset-2"
          >
            Meus envios e protocolos
          </Link>
        </DrawerHeader>
        <DrawerBody>
          <FeedbackForm draft={draft} submission={submission} />
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
