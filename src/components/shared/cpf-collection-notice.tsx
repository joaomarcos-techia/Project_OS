/**
 * S6-A — aviso de coleta do CPF de USUÁRIOS no alcance TISS (requisito 41 do Componente de Segurança e Privacidade do
 * Padrão TISS). Mostrado ANTES do campo, nas duas telas que coletam:
 *   - `member`: quem administra Convênios registra o CPF de outra pessoa da equipe (Convênios › Configuração);
 *   - `self`: o suporte da plataforma registra o PRÓPRIO CPF (console › Documento do suporte).
 *
 * Texto TÉCNICO, conferido contra o código (onde o CPF é pedido, o que depende dele, como é guardado, quem vê) e contra
 * a Política de Privacidade publicada (clínica controladora, Qoro operador, direitos do art. 18). Revisão jurídica
 * PENDENTE (B6): não declara base legal nem traz caixa de consentimento, porque o tratamento não depende de
 * consentimento e a base legal é decisão jurídica ainda não tomada. Não trata do CPF de pacientes, que tem regra
 * própria no cadastro de pacientes (hoje obrigatório) e não muda aqui.
 *
 * Sem `'use client'` e sem estado: serve a Server e Client Components.
 */
export const PRIVACY_POLICY_URL = 'https://qoro.dev/politica-de-privacidade';

export type CpfNoticeAudience = 'member' | 'self';

interface NoticeItem {
  key: string;
  title: string;
  body: string;
}

/** Itens do aviso (exportados para os testes conferirem o conteúdo exigido). */
export function cpfNoticeItems(audience: CpfNoticeAudience): NoticeItem[] {
  const who =
    audience === 'member'
      ? 'Só para quem trabalha nesta clínica SEM registro em conselho profissional (recepção, financeiro, gestão), e só enquanto a clínica trata dados do Padrão TISS (faturamento de convênios).'
      : 'Só para a equipe de suporte do Qoro que entra nas clínicas que tratam dados do Padrão TISS. Cada pessoa registra o próprio CPF.';
  const alternative =
    audience === 'member'
      ? 'Profissional de saúde é identificado pelo conselho, número e UF do perfil TISS (seção "Perfil TISS dos profissionais"): para ele o CPF não é pedido. Este aviso não trata do CPF dos pacientes, que segue a regra do cadastro de pacientes e não muda aqui.'
      : 'Quem tem registro em conselho profissional e atua como profissional de saúde numa clínica é identificado por ele no perfil TISS daquela clínica, não por este cadastro.';
  const who_sees =
    audience === 'member'
      ? 'Depois de salvo, nenhuma tela mostra o número completo. Quem administra Convênios nesta clínica vê só a máscara com os 2 dígitos verificadores (***.***.***-00). A trilha de auditoria registra que um documento foi registrado ou substituído, nunca o número.'
      : 'Depois de salvo, nenhuma tela mostra o número completo: aqui aparece só a máscara com os 2 dígitos verificadores. O registro do console guarda só que um documento foi registrado, nunca o número.';
  const rights =
    audience === 'member'
      ? 'A clínica é a controladora desses dados e o Qoro, operador. A pessoa pode pedir confirmação, acesso, correção e as demais medidas do art. 18 da LGPD à clínica ou pelo canal indicado na Política de Privacidade. A correção pode ser feita aqui, em "Substituir CPF".'
      : 'Os direitos do art. 18 da LGPD (confirmação, acesso, correção e demais) são exercidos pelo canal indicado na Política de Privacidade. A correção pode ser feita aqui, substituindo o CPF.';
  return [
    { key: 'who', title: 'Para quem', body: who },
    {
      key: 'why',
      title: 'Por que pedimos',
      body: 'O Componente de Segurança e Privacidade do Padrão TISS (ANS, requisito 41) pede que cada usuário do sistema esteja ligado a um documento de identificação pessoal que identifique uma só pessoa. O CPF é usado só para isso.',
    },
    {
      key: 'depends',
      title: 'O que depende dele',
      body: 'Com o perfil de segurança TISS em vigor, o usuário sem documento não opera Convênios (guias, autorizações, lotes e faturamento). Agenda, pacientes e o restante do sistema não dependem dele.',
    },
    {
      key: 'protection',
      title: 'Como é protegido',
      body: 'Guardado cifrado, com a chave da clínica (ou da plataforma, no caso do suporte). Para impedir que um CPF identifique dois usuários da mesma clínica, o sistema compara um código de verificação próprio de cada clínica, que não permite cruzar a mesma pessoa entre clínicas; esse código não é o CPF e não o torna anônimo, serve só para comparar. Não vai para registros de atividade, trilha de auditoria, endereços de página, mensagens de erro ou monitoramento, não é enviado às operadoras e não é usado como identificador público.',
    },
    { key: 'access', title: 'Quem vê', body: who_sees },
    { key: 'alternative', title: 'Alternativa', body: alternative },
    { key: 'rights', title: 'Seus direitos', body: rights },
  ];
}

export function CpfCollectionNotice({
  audience,
  id,
  headingLevel = 'h3',
}: {
  audience: CpfNoticeAudience;
  id: string;
  /** Nível do título conforme a página (sem pular nível): h3 dentro de um card com h2; h2 numa página só com h1. */
  headingLevel?: 'h2' | 'h3';
}) {
  const headingId = `${id}-titulo`;
  const Heading = headingLevel;
  return (
    <section
      aria-labelledby={headingId}
      data-testid="cpf-collection-notice"
      data-audience={audience}
      className="rounded-md border border-border bg-surface-inset p-(--sp-3) text-(length:--fs-sm)"
    >
      <Heading id={headingId} className="mb-(--sp-2) font-medium">
        {audience === 'member' ? 'Antes de registrar um CPF' : 'Antes de registrar o seu CPF'}
      </Heading>
      <dl className="flex flex-col gap-(--sp-2)">
        {cpfNoticeItems(audience).map((item) => (
          <div key={item.key} data-notice-item={item.key}>
            <dt className="font-medium">{item.title}</dt>
            <dd className="text-fg-muted">{item.body}</dd>
          </div>
        ))}
      </dl>
      {audience === 'member' ? (
        <p className="mt-(--sp-2)" data-notice-item="inform">
          <strong>Antes de registrar:</strong> informe a pessoa (este aviso pode ser mostrado a ela), confira o documento com
          ela e registre só o CPF dela. Não peça o CPF de quem é identificado pelo conselho.
        </p>
      ) : null}
      <p className="mt-(--sp-2)">
        <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Política de Privacidade do Qoro
          <span className="sr-only"> (abre em outra aba)</span>
        </a>
      </p>
    </section>
  );
}
