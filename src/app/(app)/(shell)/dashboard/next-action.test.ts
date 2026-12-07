import { describe, expect, it } from 'vitest';

import type { AppointmentStatusDTO } from '@/contexts/scheduling/types';

import { isInViewerConsultorio, pickNextAction, type DashboardViewer } from './next-action';

const consulta = (id: string, status: AppointmentStatusDTO, doctorId = 'dra-ana') => ({
  id,
  status,
  doctorId,
});
const recepcao: DashboardViewer = { kind: 'reception' };
const draAna: DashboardViewer = { kind: 'professional', userId: 'dra-ana' };
const escolha = (...args: Parameters<typeof pickNextAction>) => {
  const acao = pickNextAction(...args);
  return acao ? [acao.kind, acao.appointment.id] : null;
};

describe('pickNextAction', () => {
  it('quem atende termina o atendimento aberto antes de chamar outra pessoa', () => {
    const dia = [consulta('fila', 'chegou'), consulta('aberto', 'em_atendimento')];
    expect(escolha(dia, draAna, ['fila'])).toEqual(['continuar', 'aberto']);
  });

  it('quem atende só recebe a própria fila, como no Consultório', () => {
    const dia = [consulta('outro', 'chegou', 'dr-caio'), consulta('meu', 'agendado')];
    expect(escolha(dia, draAna, ['outro'])).toEqual(['receber', 'meu']);
    expect(escolha([consulta('outro', 'chegou', 'dr-caio')], draAna, ['outro'])).toBeNull();
  });

  it('a fila segue a ordem do Consultório, não o horário marcado', () => {
    const dia = [consulta('cedo', 'chegou'), consulta('urgente', 'chegou')];
    expect(escolha(dia, recepcao, ['urgente', 'cedo'])).toEqual(['chamar', 'urgente']);
    // Sem entrada na fila, vai para o fim, como lá.
    expect(escolha(dia, recepcao, ['urgente'])).toEqual(['chamar', 'urgente']);
  });

  it('sem a ordem da fila não aponta quem chamar; o que não depende dela continua', () => {
    const naFila = [consulta('a', 'chegou'), consulta('b', 'confirmado')];
    expect(escolha(naFila, recepcao, null)).toBeNull();
    expect(escolha([consulta('b', 'confirmado')], recepcao, null)).toEqual(['receber', 'b']);
    const aberto = [consulta('aberto', 'em_atendimento'), consulta('a', 'chegou')];
    expect(escolha(aberto, draAna, null)).toEqual(['continuar', 'aberto']);
  });

  it('a recepção não encaminha para um profissional ocupado', () => {
    const dia = [
      consulta('ocupado', 'em_atendimento'),
      consulta('espera-ana', 'chegou'),
      consulta('espera-caio', 'chegou', 'dr-caio'),
    ];
    expect(escolha(dia, recepcao, ['espera-ana', 'espera-caio'])).toEqual([
      'chamar',
      'espera-caio',
    ]);
    expect(
      escolha([dia[0]!, dia[1]!, consulta('chega', 'confirmado')], recepcao, ['espera-ana']),
    ).toEqual(['receber', 'chega']);
  });

  it('finalizada, falta e cancelada não são ação; sem Consultório não há sugestão', () => {
    const encerradas = [
      consulta('a', 'atendido'),
      consulta('b', 'faltou'),
      consulta('c', 'cancelado'),
    ];
    expect(escolha(encerradas, recepcao, [])).toBeNull();
    expect(escolha([consulta('d', 'chegou')], { kind: 'none' }, ['d'])).toBeNull();
    expect(isInViewerConsultorio({ kind: 'none' }, { doctorId: 'dra-ana' })).toBe(false);
  });
});
