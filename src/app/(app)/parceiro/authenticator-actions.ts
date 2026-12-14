'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { enrollTotp, verifyTotpEnroll, type MFAEnrollResult } from '@/lib/auth/mfa';
import { isPartnerAccount, partnerLoginOf } from '@/lib/auth/partner-account';
import { assertMfaAllowed, getClientIp } from '@/lib/auth/rate-limit';
import { createServerClient } from '@/lib/auth/supabase-server';
import { runInPartnerScope } from '@/lib/db/partner-scope';

import { partnerMfa } from './_lib/authenticator';
import { currentPartnerUser } from './_lib/session';

type EnrollmentReply = { enrollment: MFAEnrollResult } | { error: string; retryCode?: boolean };

const UNAVAILABLE = 'Não foi possível validar o acesso. Entre novamente.';

export async function partnerAuthenticatorAction(form: FormData): Promise<EnrollmentReply> {
  return runInPartnerScope(async (): Promise<EnrollmentReply> => {
    const supabase = await createServerClient({ cookieWrites: 'required' });
    const user = await currentPartnerUser(supabase);
    if (!user || !isPartnerAccount(user) || !partnerLoginOf(user)) {
      return { error: UNAVAILABLE };
    }

    // A autorização da tela não vale para a ação. Outro dispositivo pode ter concluído antes.
    const mfa = await partnerMfa(supabase, user.id);
    if (mfa.step === 'challenge') redirect('/login/mfa');
    if (mfa.step !== 'enroll') return { error: UNAVAILABLE };
    const limit = await assertMfaAllowed(user.id, getClientIp(await headers()));
    if (!limit.ok) return { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' };

    if (form.get('operation') === 'start') {
      try {
        return { enrollment: await enrollTotp(supabase) };
      } catch {
        return { error: 'Não foi possível iniciar o cadastro. Tente novamente.' };
      }
    }

    const factor = form.get('factorId');
    if (
      form.get('operation') !== 'confirm' ||
      typeof factor !== 'string' ||
      !mfa.pending.includes(factor)
    ) {
      return { error: UNAVAILABLE };
    }
    const code = form.get('code');
    if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return { error: 'Digite os 6 dígitos do código.', retryCode: true };
    }
    try {
      await verifyTotpEnroll(supabase, factor, code.trim());
    } catch {
      return { error: 'Não foi possível confirmar o código. Tente novamente.', retryCode: true };
    }
    // A página de destino volta a exigir AAL2 antes de consultar qualquer vínculo.
    redirect('/parceiro');
  });
}
