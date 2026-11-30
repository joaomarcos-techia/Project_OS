// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import LoginError from './error';

afterEach(cleanup);

describe('erro na entrada (/login)', () => {
  it('diz o que fazer quando o envio é negado (ex.: firewall, muitas entradas da mesma rede) e permite tentar de novo', () => {
    const reset = vi.fn();
    render(
      <LoginError
        error={new Error('An unexpected response was received from the server.')}
        reset={reset}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Não conseguimos concluir a entrada agora.' })).toBeTruthy();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('aguarde um minuto e tente de novo');
    expect(alert.textContent).not.toMatch(/Algo deu errado|This request was blocked|403/u);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
