import { CircleAlert } from 'lucide-react';

import { EmptyState } from '@/components/ui/empty-state';

/**
 * O que um bloco mostra quando a leitura falhou. Nunca zero nem bloco ausente:
 * "R$ 0,00" diria que não entrou dinheiro, e sumir diria que não há pendência.
 */
export function BlockUnavailable() {
  return (
    <EmptyState
      variant="compact"
      icon={<CircleAlert />}
      title="Não foi possível carregar este bloco."
    />
  );
}
