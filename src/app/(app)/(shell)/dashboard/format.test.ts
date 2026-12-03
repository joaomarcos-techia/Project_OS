import { describe, expect, it } from 'vitest';

import { hora, situacao } from './format';

const agora = new Date('2026-08-20T13:42:00.000Z');
const em = (status: string, horario: string, esperaMin: number | null = null) =>
  situacao({ status, horario, esperaMin }, agora);

describe('situacao', () => {
  it('diz há quanto a pessoa está na sala, sem inventar espera sem check-in', () => {
    expect(em('chegou', '2026-08-20T13:30:00.000Z', 24)).toBe('Na sala há 24 min');
    expect(em('chegou', '2026-08-20T13:30:00.000Z', 65)).toBe('Na sala há 1 h 5 min');
    expect(em('chegou', '2026-08-20T13:30:00.000Z', 120)).toBe('Na sala há 2 h');
    expect(em('chegou', '2026-08-20T13:30:00.000Z', 0)).toBe('Acabou de chegar');
    expect(em('chegou', '2026-08-20T13:30:00.000Z')).toBeNull();
  });

  it('só avisa do horário passado para quem ainda não chegou', () => {
    expect(em('confirmado', '2026-08-20T13:30:00.000Z')).toBe('Horário passou há 12 min');
    expect(em('agendado', '2026-08-20T14:00:00.000Z')).toBeNull();
    expect(em('em_atendimento', '2026-08-20T13:30:00.000Z')).toBeNull();
  });
});

it('a hora sai no fuso da clínica', () => {
  expect(hora('2026-08-20T13:30:00.000Z', 'America/Sao_Paulo')).toBe('10:30');
});
