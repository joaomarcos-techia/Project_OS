// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ manage: vi.fn() }));
vi.mock('../actions/feedback', () => ({ manageFeedbackAction: m.manage }));

import { FeedbackManager } from './feedback-manager';

const select = () => screen.getByLabelText<HTMLSelectElement>('Status do feedback');
const save = () =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Salvar status' }));
  });
const sentStatus = (call: number) => (m.manage.mock.calls[call]![1] as FormData).get('status');

beforeEach(() => {
  m.manage.mockReset();
  m.manage.mockResolvedValue({ error: null, success: true });
});
afterEach(cleanup);

describe('FeedbackManager', () => {
  it('relato arquivado aparece como arquivado e salvar uma nota não o reabre', async () => {
    render(<FeedbackManager feedbackId="f1" status="archived" />);

    expect(select().value).toBe('archived');
    await save();

    expect(sentStatus(0)).toBe('archived');
  });

  it('depois de salvar, a lista continua na situação nova', async () => {
    const view = render(<FeedbackManager feedbackId="f1" status="received" />);
    m.manage.mockImplementation(async () => {
      view.rerender(<FeedbackManager feedbackId="f1" status="completed" />);
      return { error: null, success: true };
    });

    fireEvent.change(select(), { target: { value: 'completed' } });
    await save();

    expect(select().value).toBe('completed');
    await save();
    expect(sentStatus(1)).toBe('completed');
  });

  it('depois de arquivar, salvar de novo mantém o arquivo', async () => {
    const view = render(<FeedbackManager feedbackId="f1" status="received" />);
    m.manage.mockImplementation(async () => {
      view.rerender(<FeedbackManager feedbackId="f1" status="archived" />);
      return { error: null, success: true };
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    });
    expect((m.manage.mock.calls[0]![1] as FormData).get('operation')).toBe('archive');
    await save();

    expect(sentStatus(1)).toBe('archived');
    expect((m.manage.mock.calls[1]![1] as FormData).get('operation')).toBe('update');
  });

  it('a nota digitada fica quando salvar falha e sai quando dá certo', async () => {
    m.manage.mockResolvedValueOnce({ error: 'Não foi possível atualizar o feedback agora.' });
    render(<FeedbackManager feedbackId="f1" status="received" />);
    const note = screen.getByLabelText<HTMLTextAreaElement>('Nota interna');
    fireEvent.change(note, { target: { value: 'ligar para a clínica' } });

    await save();
    expect(screen.getByText('Não foi possível atualizar o feedback agora.')).toBeTruthy();
    expect(note.value).toBe('ligar para a clínica');

    await save();
    expect(screen.getByText('Alteração registrada.')).toBeTruthy();
    expect(note.value).toBe('');
  });
});
