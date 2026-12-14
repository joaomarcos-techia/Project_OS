// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { listFactors as loadFactors } from '@/lib/auth/mfa';
import { TENANT_ROLES, type Role } from '@/lib/auth/roles';

const { requirePageUser, listFactors } = vi.hoisted(() => ({
  requirePageUser: vi.fn<() => Promise<{ role: Role }>>(),
  listFactors: vi.fn<typeof loadFactors>(),
}));

vi.mock('@/lib/auth/page-guard', () => ({ requirePageUser }));
vi.mock('@/lib/auth/supabase-server', () => ({ createServerClient: vi.fn() }));
vi.mock('@/lib/auth/mfa', () => ({ listFactors }));
vi.mock('./actions', () => ({
  startEnrollAction: vi.fn(),
  verifyEnrollAction: vi.fn(),
  unenrollAction: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import AccountSecurityPage from './page';

afterEach(cleanup);

async function mostrar(role: Role, status: 'verified' | 'unverified' = 'verified') {
  requirePageUser.mockResolvedValueOnce({ role });
  listFactors.mockResolvedValueOnce([{ id: 'fator-local', type: 'totp', status }]);
  render(await AccountSecurityPage({ searchParams: Promise.resolve({}) }));
}

describe('Segurança da conta', () => {
  it('mantém a exigência a cada login para o superadministrador', async () => {
    await mostrar('super_admin');

    expect(screen.getByText('Ativo')).toBeTruthy();
    expect(screen.getByText(/além da senha/u)).toBeTruthy();
    expect(screen.getByText('TOTP ativo (1 factor). O código é pedido a cada login.')).toBeTruthy();
    expect(screen.queryByText(/só com a senha/u)).toBeNull();
  });

  it.each(TENANT_ROLES)(
    'explica o uso do autenticador sem prometer desafio para %s',
    async (role) => {
      await mostrar(role);

      expect(screen.getByText('Cadastrado')).toBeTruthy();
      expect(
        screen.getByText(
          'Autenticador cadastrado. A entrada continua só com a senha. O código é pedido para remover este autenticador.',
        ),
      ).toBeTruthy();
      expect(screen.getAllByRole('button', { name: 'Remover' })).toHaveLength(1);
      expect(screen.queryByText('Ativo')).toBeNull();
      expect(screen.queryByText(/a cada login|além da senha/u)).toBeNull();
    },
  );

  it('não anuncia como cadastrado um autenticador ainda não verificado', async () => {
    await mostrar('owner', 'unverified');

    expect(screen.getByText('Inativo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ativar TOTP' })).toBeTruthy();
    expect(screen.queryByText(/cadastrado|a cada login|além da senha/iu)).toBeNull();
  });
});
