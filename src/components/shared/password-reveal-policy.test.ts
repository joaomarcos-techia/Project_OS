import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Requisito 43 (ANS 202511): com o perfil de segurança TISS ligado, o login e a redefinição de senha não oferecem
 * "Mostrar senha". A regra é decidida no SERVIDOR (a flag não chega ao navegador) e passada pelo provedor.
 */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');

describe('política de exibição da senha (requisito 43)', () => {
  it('o layout do login e a página de redefinição decidem pela flag do perfil TISS, no servidor', () => {
    for (const file of ['src/app/(app)/login/layout.tsx', 'src/app/(app)/reset-password/page.tsx']) {
      const src = read(file);
      expect(src, file).not.toMatch(/^'use client'/mu);
      expect(src, file).toMatch(/<PasswordRevealPolicy allowed=\{!isTissProfileEnforced\(process\.env\)\}>/u);
    }
  });
  it('as duas telas só desenham o botão quando a política permite e nunca mostram a senha sem ela', () => {
    for (const file of ['src/app/(app)/login/page.tsx', 'src/app/(app)/reset-password/reset-password-form.tsx']) {
      const src = read(file);
      expect(src, file).toMatch(/const revealAllowed = usePasswordRevealAllowed\(\);/u);
      expect(src, file).toMatch(/type=\{showPw && revealAllowed \? 'text' : 'password'\}/u);
      expect(src, file).toMatch(/\{revealAllowed \? \(\s*<button/u);
    }
  });
});
