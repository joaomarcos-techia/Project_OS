import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { LoginFrame, LoginIntro, loginFrame } from '@/components/shared/login-frame';
import { Button } from '@/components/ui/button';
import { createServerClient } from '@/lib/auth/supabase-server';

export const metadata: Metadata = { title: 'Nenhum acesso disponível' };

export default async function NoAccessPage() {
  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect('/login');

  return (
    <LoginFrame>
      <div className={loginFrame.view}>
        <LoginIntro
          title="Nenhum acesso disponível"
          lead="Quando você receber um convite, abra o link para continuar."
        />
        <form action="/logout" method="post">
          <Button type="submit" variant="secondary" className="w-full">
            Sair
          </Button>
        </form>
      </div>
    </LoginFrame>
  );
}
