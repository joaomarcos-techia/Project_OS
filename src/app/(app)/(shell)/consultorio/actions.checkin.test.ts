import { beforeEach, describe, expect, it, vi } from 'vitest';

// `checkInPatient` só compõe: o núcleo de Scheduling é simulado. Os demais módulos
// que `actions.ts` importa também, para nenhum carregar banco ou env no teste.
const { checkInAppointment } = vi.hoisted(() => ({ checkInAppointment: vi.fn() }));
vi.mock('@/contexts/scheduling/actions', () => ({
  checkInAppointment,
  completeAppointment: vi.fn(),
  markNoShow: vi.fn(),
  startAppointment: vi.fn(),
}));
vi.mock('@/contexts/clinical/actions', () => ({}));
vi.mock('@/contexts/clinical/prontuario-access', () => ({}));
vi.mock('@/contexts/identity/internal/practitioner', () => ({}));
vi.mock('@/contexts/financial/queries', () => ({}));
vi.mock('@/contexts/patient/queries', () => ({}));
vi.mock('@/contexts/scheduling/queries', () => ({}));
vi.mock('@/contexts/scheduling', () => ({ SCHEDULING_EVENTS: {} }));
vi.mock('@/contexts/scheduling/internal/clinical-completion', () => ({}));
vi.mock('@/contexts/tenancy/queries', () => ({}));
vi.mock('@/lib/auth/tenant-context', () => ({}));
vi.mock('../convenios/_lib/outbox-now', () => ({}));

import { InvalidTransitionError } from '@/contexts/scheduling/state-machine';

import { checkInPatient } from './actions';

const ID = '3f2b8c1e-9a4d-4e7b-8c21-5d6e7f8a9b0c';
const CHAVE = '8d7c6b5a-4f3e-4d2c-9b1a-0f9e8d7c6b5a';

describe('checkInPatient', () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(['abc', '', "1' or '1'='1", `${ID} `])(
    'id fora do formato UUID (%j) → não encontrado, sem ir ao banco',
    async (id) => {
      const r = await checkInPatient(id, CHAVE);
      expect(r).toEqual({ ok: false, code: 'not_found', message: 'Agendamento não encontrado.' });
      expect(checkInAppointment).not.toHaveBeenCalled();
    },
  );

  it('id válido segue para o núcleo com a mesma chave', async () => {
    checkInAppointment.mockResolvedValue({});
    expect(await checkInPatient(ID, CHAVE)).toEqual({ ok: true, data: undefined });
    expect(checkInAppointment).toHaveBeenCalledWith(ID, CHAVE);
  });

  it('chegada já registrada por outra chamada → already_checked_in', async () => {
    checkInAppointment.mockRejectedValue(new InvalidTransitionError('chegou', 'chegou'));
    expect(await checkInPatient(ID, CHAVE)).toEqual({
      ok: false,
      code: 'already_checked_in',
      message: 'A chegada já foi registrada.',
    });
  });
});
