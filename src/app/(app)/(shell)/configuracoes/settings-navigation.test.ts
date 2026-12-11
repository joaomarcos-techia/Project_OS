import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MODULES, visibleModuleIds } from '@/components/painel/modules';
import { PERMISSIONS } from '@/lib/auth/permissions';

import {
  SETTINGS_NAVIGATION,
  firstSettingsHref,
  visibleSettingsNavigation,
} from './settings-navigation';

const items = (permissions: readonly string[], superBypass = false) =>
  visibleSettingsNavigation(permissions, superBypass).flatMap((group) => group.items);

const SHELL = join(process.cwd(), 'src', 'app', '(app)', '(shell)');

describe('navegação das configurações', () => {
  it('não anuncia destinos protegidos sem a permissão correspondente', () => {
    expect(items([]).map((item) => item.href)).toEqual([
      '/account/security',
      '/configuracoes/sugestoes',
    ]);
  });

  it('inclui Agente e Auditoria quando as capacidades reais estão presentes', () => {
    const visible = items([PERMISSIONS.MANAGE_AGENT, PERMISSIONS.EXPORT_AUDIT]);

    expect(visible.map((item) => item.href)).toContain('/configuracoes/agente');
    expect(visible.map((item) => item.href)).toContain('/configuracoes/auditoria');
    expect(visible.map((item) => item.href)).not.toContain('/configuracoes/perfil');
  });

  /**
   * ADR-049: a conta que recebe o dinheiro do paciente é destino de `manage:financial`,
   * a MESMA permissão do gate da página e da Server Action. Se alguém afrouxar aqui,
   * o item aparece para um perfil que a ação vai recusar.
   */
  it('anuncia Pagamentos apenas para quem tem manage:financial', () => {
    expect(items([PERMISSIONS.MANAGE_FINANCIAL]).map((i) => i.href)).toContain(
      '/configuracoes/pagamentos',
    );
    expect(items([PERMISSIONS.MANAGE_SETTINGS]).map((i) => i.href)).not.toContain(
      '/configuracoes/pagamentos',
    );
  });

  it('permite o bypass somente na sessão super-admin AAL2 já validada pelo layout', () => {
    expect(items([], true).map((item) => item.href)).toEqual([
      '/configuracoes/horarios',
      '/configuracoes/procedimentos',
      '/configuracoes/recursos',
      '/configuracoes/whatsapp',
      '/configuracoes/agente',
      '/configuracoes/pagamentos',
      '/configuracoes/assinatura',
      '/configuracoes/parceiros',
      '/configuracoes/lgpd',
      '/configuracoes/auditoria',
      '/account/security',
      '/configuracoes/sugestoes',
    ]);
  });

  it.each([
    { perfil: 'sem as duas permissões', permissions: [], bypass: false, expected: [] },
    {
      perfil: 'gestão de equipe',
      permissions: [PERMISSIONS.MANAGE_EMPLOYEES],
      bypass: false,
      expected: ['/equipe'],
    },
    {
      perfil: 'leitura financeira',
      permissions: [PERMISSIONS.VIEW_FINANCIAL],
      bypass: false,
      expected: ['/financeiro'],
    },
    {
      perfil: 'gestão de equipe e leitura financeira',
      permissions: [PERMISSIONS.MANAGE_EMPLOYEES, PERMISSIONS.VIEW_FINANCIAL],
      bypass: false,
      expected: ['/equipe', '/financeiro'],
    },
    {
      perfil: 'super-admin AAL2',
      permissions: [],
      bypass: true,
      expected: ['/equipe', '/financeiro'],
    },
  ])(
    'oferece Equipe e Financeiro pelo menu conforme o perfil: $perfil',
    ({ permissions, bypass, expected }) => {
      const ids = visibleModuleIds(permissions, bypass);
      const destinations = MODULES.filter((module) => ids.includes(module.id))
        .map((module) => module.href)
        .filter((href) => href === '/equipe' || href === '/financeiro');
      expect(destinations.sort()).toEqual(expected);

      const groups = visibleSettingsNavigation(permissions, bypass);
      const hrefs = groups.flatMap((group) => group.items.map((item) => item.href));
      expect(hrefs).not.toContain('/equipe');
      expect(hrefs).not.toContain('/financeiro');
      expect(hrefs).toContain('/configuracoes/sugestoes');
      for (const group of groups) expect(group.items.length, group.id).toBeGreaterThan(0);
    },
  );

  /**
   * O Perfil da clínica saiu da barra e vive no menu do rodapé da sidebar: é
   * `manage:settings`, e uma aba que só o gestor enxerga desequilibra a barra
   * que todo mundo vê. A rota continua existindo — só não é anunciada aqui.
   */
  it('não anuncia o Perfil da clínica na barra, nem para quem pode abri-lo', () => {
    expect(items([PERMISSIONS.MANAGE_SETTINGS]).map((item) => item.href)).not.toContain(
      '/configuracoes/perfil',
    );
    expect(items([], true).map((item) => item.href)).not.toContain('/configuracoes/perfil');
  });

  it('abre no primeiro DESTINO acessível, nunca numa rota que não existe', () => {
    expect(firstSettingsHref(visibleSettingsNavigation([PERMISSIONS.MANAGE_SETTINGS], false))).toBe(
      '/configuracoes/whatsapp',
    );
    expect(firstSettingsHref(visibleSettingsNavigation([PERMISSIONS.EXPORT_AUDIT], false))).toBe(
      '/configuracoes/auditoria',
    );
    expect(firstSettingsHref(visibleSettingsNavigation([], false))).toBe('/account/security');
  });
});

describe('contrato do mapa de configurações', () => {
  it('dá a cada categoria um slug de rota único', () => {
    const ids = SETTINGS_NAVIGATION.map((group) => group.id);

    expect(ids).toEqual(['agenda', 'canais-ia', 'gestao', 'seguranca', 'produto']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('descreve cada categoria e cada destino, com ícone', () => {
    for (const group of SETTINGS_NAVIGATION) {
      expect(group.description.length, group.label).toBeGreaterThan(0);
      expect(typeof group.icon, group.label).not.toBe('undefined');
      for (const item of group.items) {
        expect(item.description.length, item.label).toBeGreaterThan(0);
        expect(item.description, item.label).not.toBe(item.label);
        expect(typeof item.icon, item.label).not.toBe('undefined');
      }
    }
  });

  it('nunca anuncia o mesmo destino em dois lugares', () => {
    const hrefs = SETTINGS_NAVIGATION.flatMap((group) => group.items.map((item) => item.href));

    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('mantém toda categoria com pelo menos um destino', () => {
    for (const group of SETTINGS_NAVIGATION) {
      expect(group.items.length, group.label).toBeGreaterThan(0);
    }
  });

  /**
   * A barra é o hub: um href órfão vira 404 anunciado na própria navegação.
   * Isto falha na hora em que alguém renomeia uma rota sem atualizar o mapa.
   */
  it('aponta apenas para rotas que existem no app', () => {
    for (const group of SETTINGS_NAVIGATION) {
      for (const item of group.items) {
        const page = join(SHELL, ...item.href.replace(/^\//, '').split('/'), 'page.tsx');
        expect(existsSync(page), `${item.href} -> ${page}`).toBe(true);
      }
    }
  });
});
