// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('./actions', () => ({ buscarPacientes: vi.fn(), criarAtendimento: vi.fn() }));
const quick = vi.hoisted(() => ({ criarPacienteRapido: vi.fn() }));
vi.mock('./quick-patient-actions', () => ({ criarPacienteRapido: quick.criarPacienteRapido }));

import { NewAppointmentDrawer, validarNovoAtendimento } from './new-appointment-drawer';
import type { AgendaData } from './data';

const baseData: AgendaData = {
  hasAccess: true,
  hasClinic: true,
  isPractitioner: false,
  selfDoctorId: null,
  canEditAgenda: true,
  canManageAvailability: false,
  appointments: [],
  recurrenceSeries: [],
  procedures: [
    { id: '11111111-1111-4111-8111-111111111111', descricao: 'Consulta', valorPadrao: 150 },
  ],
  doctors: [{ id: '22222222-2222-4222-8222-222222222222', nome: 'Médico Teste' }],
  resources: [],
  deliveryFailures: [],
  deliveryFailuresLimited: false,
  tz: 'America/Sao_Paulo',
  view: 'day',
  ymd: '2026-10-03',
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('data padrão no fuso da clínica', () => {
  it.each([
    ['antes das 21h em Brasília', '2026-08-16T23:30:00.000Z', 'America/Sao_Paulo', '2026-08-16'],
    [
      'às 21h em Brasília (UTC já é dia 17)',
      '2026-08-17T00:00:00.000Z',
      'America/Sao_Paulo',
      '2026-08-16',
    ],
    [
      'depois das 21h, virando o ano',
      '2027-01-01T01:00:00.000Z',
      'America/Sao_Paulo',
      '2026-12-31',
    ],
    ['clínica em UTC no mesmo instante', '2026-08-17T00:00:00.000Z', 'UTC', '2026-08-17'],
  ])('%s', (_case, now, tz, expected) => {
    vi.useFakeTimers({ now: new Date(now), toFake: ['Date'] });
    // Dia já passado na agenda: vale só o fuso.
    render(<NewAppointmentDrawer data={{ ...baseData, tz, ymd: '2026-01-02' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));
    const date = screen.getByLabelText('Data') as HTMLInputElement;
    expect(date.value).toBe(expected);
    expect(date.min).toBe(expected);
  });
});

describe('data inicial a partir do dia aberto na agenda', () => {
  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));
    return screen.getByLabelText('Data') as HTMLInputElement;
  };
  const close = () => fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

  it.each([
    ['dia futuro na visão Dia', { view: 'day', ymd: '2026-10-03' }, '2026-10-03'],
    ['o próprio dia de hoje', { view: 'day', ymd: '2026-08-16' }, '2026-08-16'],
    ['dia passado na visão Dia', { view: 'day', ymd: '2026-08-01' }, '2026-08-16'],
    ['semana futura', { view: 'week', ymd: '2026-10-03' }, '2026-08-16'],
    ['mês futuro', { view: 'month', ymd: '2026-10-03' }, '2026-08-16'],
  ] as const)('%s', (_case, period, expected) => {
    vi.useFakeTimers({ now: new Date('2026-08-16T15:00:00.000Z'), toFake: ['Date'] });
    render(<NewAppointmentDrawer data={{ ...baseData, ...period }} />);
    const date = open();
    expect(date.value).toBe(expected);
    expect(date.min).toBe('2026-08-16');
  });

  it('dia inexistente vindo da agenda abre com hoje, visível no campo', () => {
    vi.useFakeTimers({ now: new Date('2026-08-16T23:30:00.000Z'), toFake: ['Date'] });
    render(<NewAppointmentDrawer data={{ ...baseData, ymd: '2026-09-31' }} />);
    const date = open();
    expect(date.value).toBe('2026-08-16');
    expect(date.min).toBe('2026-08-16');
  });

  it('acompanha a troca de dia sem desmontar a gaveta, e a data editada some ao fechar', () => {
    vi.useFakeTimers({ now: new Date('2026-08-16T15:00:00.000Z'), toFake: ['Date'] });
    const { rerender } = render(<NewAppointmentDrawer data={{ ...baseData, ymd: '2026-10-03' }} />);
    fireEvent.change(open(), { target: { value: '2026-10-20' } });
    close();
    rerender(<NewAppointmentDrawer data={{ ...baseData, ymd: '2026-10-05' }} />);
    expect(open().value).toBe('2026-10-05');
  });
});

// UX-005 (docs/otimização_ui_final.md): todos os erros de uma vez, cada um no seu campo.
describe('erros por campo no novo atendimento', () => {
  it('envio vazio mostra todos os erros de uma vez e liga cada um ao seu campo', async () => {
    render(<NewAppointmentDrawer data={baseData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agendar' }));

    expect(screen.getByText('Selecione o paciente.')).toBeTruthy();
    expect(screen.getByText('Selecione o procedimento.')).toBeTruthy();
    expect(screen.getByText('Selecione o profissional.')).toBeTruthy();

    const procedimento = screen.getByLabelText('Procedimento');
    expect(procedimento.getAttribute('aria-invalid')).toBe('true');
    expect(procedimento.getAttribute('aria-describedby')).toBe('appointment-procedure-error');

    const paciente = screen.getByRole('combobox', { name: 'Paciente' });
    expect(paciente.getAttribute('aria-describedby')).toBe('appointment-patient-error');
    expect(paciente.getAttribute('aria-invalid')).toBe('true');

    await waitFor(() => expect(document.activeElement?.id).toBe('appointment-patient'));
  });

  it('corrigir um campo apaga só o erro dele', () => {
    render(<NewAppointmentDrawer data={baseData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agendar' }));

    fireEvent.change(screen.getByLabelText('Procedimento'), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });

    expect(screen.queryByText('Selecione o procedimento.')).toBeNull();
    expect(screen.getByText('Selecione o paciente.')).toBeTruthy();
    expect(screen.getByText('Selecione o profissional.')).toBeTruthy();
  });
});

describe('validarNovoAtendimento', () => {
  const valido = {
    modo: 'agendar' as const,
    temPaciente: true,
    procedureId: 'p',
    doctorId: 'd',
    date: '2026-11-14',
    time: '09:00',
    recurring: false,
    intervalWeeks: '1',
    occurrences: '4',
  };

  it('aceita o caso completo', () => {
    expect(validarNovoAtendimento(valido)).toEqual({});
  });

  it('separa data e hora e só cobra as duas ao agendar', () => {
    expect(validarNovoAtendimento({ ...valido, date: '', time: '' })).toEqual({
      data: 'Informe a data.',
      hora: 'Informe a hora.',
    });
    expect(validarNovoAtendimento({ ...valido, modo: 'agora', date: '', time: '' })).toEqual({});
  });

  it('mantém as regras da recorrência', () => {
    expect(
      validarNovoAtendimento({ ...valido, recurring: true, intervalWeeks: '0', occurrences: '1' }),
    ).toEqual({
      intervalo: 'Informe um intervalo semanal válido.',
      quantidade: 'A recorrência precisa de ao menos duas consultas.',
    });
    expect(
      validarNovoAtendimento({ ...valido, recurring: false, intervalWeeks: '0', occurrences: '1' }),
    ).toEqual({});
  });
});

// UX-006: cadastrar paciente sem sair do agendamento nem perder o que já foi preenchido.
describe('cadastro rápido de paciente no novo atendimento', () => {
  it('sem permissão de cadastro, não oferece a opção', () => {
    render(<NewAppointmentDrawer data={baseData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));

    expect(screen.queryByRole('button', { name: 'Cadastrar novo paciente' })).toBeNull();
  });

  it('cadastra, seleciona o paciente e mantém o que já estava preenchido', async () => {
    quick.criarPacienteRapido.mockResolvedValue({ ok: true, id: 'p-9', nome: 'Ana Souza' });
    render(<NewAppointmentDrawer data={{ ...baseData, canCreatePatient: true }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));

    fireEvent.change(screen.getByLabelText('Procedimento'), {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo paciente' }));
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: 'Ana Souza' } });
    fireEvent.change(screen.getByLabelText(/^CPF/), { target: { value: '52998224725' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar e selecionar' }));

    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Paciente' }).textContent).toContain('Ana Souza'),
    );
    expect(screen.queryByRole('group', { name: 'Novo paciente' })).toBeNull();
    expect((screen.getByLabelText('Procedimento') as HTMLSelectElement).value).toBe(
      '11111111-1111-4111-8111-111111111111',
    );
    // O formulário rápido sumiu com o foco dentro dele: o foco segue para o
    // próximo campo e a seleção é anunciada (sonda no navegador, 14/11).
    await waitFor(() => expect(document.activeElement?.id).toBe('appointment-procedure'));
    expect(screen.getByRole('status').textContent).toBe(
      'Cadastro de Ana Souza concluído e já selecionado neste atendimento.',
    );
  });

  it('cancelar volta para a busca sem cadastrar ninguém', async () => {
    quick.criarPacienteRapido.mockClear();
    render(<NewAppointmentDrawer data={{ ...baseData, canCreatePatient: true }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));
    const date = screen.getByLabelText<HTMLInputElement>('Data');
    fireEvent.change(date, { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar novo paciente' }));
    const group = screen.getByRole('group', { name: 'Novo paciente' });
    fireEvent.click(within(group).getByRole('button', { name: 'Cancelar', exact: true }));

    expect(screen.queryByRole('group', { name: 'Novo paciente' })).toBeNull();
    // A gaveta continua aberta, com a data escolhida, e a busca volta a ser o campo de paciente.
    expect(screen.getByRole('dialog', { name: 'Novo atendimento' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Data').value).toBe('2026-12-20');
    await waitFor(() => expect(document.activeElement?.id).toBe('appointment-patient'));
    expect(quick.criarPacienteRapido).not.toHaveBeenCalled();
  });
});

// UX-007: catálogo vazio não pode ser beco sem saída.
describe('catálogo de procedimentos vazio', () => {
  it('com permissão, oferece o atalho para cadastrar', () => {
    render(
      <NewAppointmentDrawer data={{ ...baseData, procedures: [], canManageProcedures: true }} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));

    const link = screen.getByRole('link', { name: 'Cadastrar procedimento' });
    expect(link.getAttribute('href')).toBe('/configuracoes/procedimentos');
  });

  it('sem permissão, orienta a pedir a quem administra e não mostra link', () => {
    render(<NewAppointmentDrawer data={{ ...baseData, procedures: [] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));

    expect(screen.getByText(/Peça a quem administra a clínica/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Cadastrar procedimento' })).toBeNull();
  });
});

describe('recorrência com preço único', () => {
  it('permite selecionar uma série sem exigir forma de pagamento', () => {
    render(<NewAppointmentDrawer data={baseData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Novo atendimento' }));

    expect(
      screen.getByRole('checkbox', { name: 'Repetir semanalmente' }).hasAttribute('disabled'),
    ).toBe(false);
    expect(screen.queryByText('Forma de pagamento e preço')).toBeNull();
  });
});
