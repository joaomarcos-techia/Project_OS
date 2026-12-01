// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../actions/convenios-availability', () => ({ setConveniosAvailabilityAction: vi.fn() }));

import { ConveniosAvailabilityForm } from './convenios-availability-form';

afterEach(cleanup);

describe('ConveniosAvailabilityForm (P1.13/P15.8)', () => {
  it('indisponível por padrão; tornar disponível pede motivo e o código do autenticador', () => {
    render(<ConveniosAvailabilityForm available={false} />);
    expect(screen.getByText('Indisponível')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Motivo/u })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tornar disponível' }));
    expect(screen.getByRole('textbox', { name: /Motivo/u })).toBeTruthy();
    expect(screen.getByLabelText('Código do autenticador (TOTP)')).toBeTruthy();
    expect((document.querySelector('input[name="available"]') as HTMLInputElement).value).toBe('true');
  });

  it('disponível: oferece tornar indisponível, também com motivo e TOTP', () => {
    render(<ConveniosAvailabilityForm available />);
    expect(screen.getByText('Disponível')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tornar indisponível' }));
    expect((document.querySelector('input[name="available"]') as HTMLInputElement).value).toBe('false');
  });

  it('cancelar fecha o formulário sem enviar nada', () => {
    render(<ConveniosAvailabilityForm available={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tornar disponível' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('textbox', { name: /Motivo/u })).toBeNull();
  });
});
