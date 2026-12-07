import { Badge } from '@/components/ui/badge';
import { MetricStrip } from '@/components/ui/metric-strip';
import { PanelCard } from '@/components/ui/panel-card';
import { StatCard } from '@/components/ui/stat-card';
import type { CashFlowDTO } from '@/contexts/financial/types';
import { formatBRL } from '@/lib/format';
import { cn } from '@/lib/ui/cn';

import styles from '../dashboard.module.css';
import { plural } from '../format';
import { BlockUnavailable } from './block-unavailable';

/**
 * Dinheiro do dia. Só é montado para quem tem `view:financial` (AUTHZ-005);
 * `flow` nulo é leitura que falhou, nunca zero.
 */
export function FinanceSummary({ flow }: { flow: CashFlowDTO | null }) {
  return (
    <div className={styles.row}>
      <PanelCard
        title="Resumo financeiro do dia"
        headingLevel={2}
        regionLabel="Resumo financeiro"
        action={{ label: 'Abrir o Financeiro', href: '/financeiro' }}
        flush
        className={cn(styles.wide, styles.clip)}
      >
        {flow ? (
          <MetricStrip
            variant="joined"
            aria-label="Indicadores financeiros do dia"
            className={styles.finStrip}
          >
            <StatCard
              href="/financeiro?tipo=receber"
              label="A receber"
              value={formatBRL(flow.receber)}
              hint={
                <>
                  <span>{plural(flow.contagens.receber, 'cobrança', 'cobranças')}</span>
                  {flow.contagens.receberVencidos > 0 ? (
                    <Badge tone="red" dot>
                      {plural(flow.contagens.receberVencidos, 'vencida', 'vencidas')}
                    </Badge>
                  ) : null}
                </>
              }
            />
            <StatCard
              label="Recebido hoje"
              value={formatBRL(flow.recebidoHoje)}
              valueTone={flow.recebidoHoje > 0 ? 'positive' : 'default'}
              hint={plural(flow.contagens.recebimentos, 'recebimento', 'recebimentos')}
            />
            <StatCard
              label="Saldo do dia"
              value={formatBRL(flow.saldoHoje)}
              hint={
                flow.pagoHoje === 0
                  ? 'Nenhuma saída hoje'
                  : `Depois de ${formatBRL(flow.pagoHoje)} em saídas`
              }
            />
          </MetricStrip>
        ) : (
          <BlockUnavailable />
        )}
      </PanelCard>
    </div>
  );
}
