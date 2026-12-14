import { AsyncLocalStorage } from 'node:async_hooks';

// Escopo privado do servidor Node. Não depende do layout nem do fluxo de observabilidade.
const partner = new AsyncLocalStorage<true>();
type SharedPool = 'db' | 'dbAdmin' | 'dbWorker';
type Resource = SharedPool | 'withTenant' | 'createAdminClient';

export function runInPartnerScope<T>(work: () => T): T {
  return partner.run(true, work);
}

export class PartnerScopeError extends Error {
  readonly code = 'PARTNER_SCOPE_VIOLATION';

  constructor(readonly resource: Resource) {
    super(`Recurso indisponível no portal do parceiro: ${resource}`);
    this.name = 'PartnerScopeError';
  }
}

export function assertOutsidePartnerScope(resource: Resource): void {
  if (partner.getStore()) throw new PartnerScopeError(resource);
}

// Verifica na chamada, inclusive quando o método foi obtido em outro contexto.
// O cliente usado pelo Drizzle é protegido também: consultas preparadas e
// transações podem chegar ao driver sem voltar à instância exportada.
export function guardSharedPool<T extends object>(client: T, resource: SharedPool): T {
  function guardQuery(result: unknown) {
    // postgres.js e Drizzle adiam o envio até execute/then.
    if (result && typeof result === 'object' && 'execute' in result && 'then' in result)
      return guardSharedPool(result, resource);
    return result;
  }

  return new Proxy(client, {
    apply(target, thisArg, args: unknown[]) {
      assertOutsidePartnerScope(resource);
      if (typeof target !== 'function') throw new TypeError('Cliente SQL inválido');
      return guardQuery(Reflect.apply(target, thisArg, args));
    },
    get(target, key, receiver) {
      const value: unknown = Reflect.get(target, key, receiver);
      // $client já é o cliente protegido passado ao Drizzle. Preserve a sua interface de função.
      if (typeof value !== 'function' || key === '$client' || key === 'constructor') return value;
      return (...args: unknown[]) => {
        assertOutsidePartnerScope(resource);
        if (key === 'begin' || key === 'savepoint') {
          const guarded = args.map((arg) =>
            typeof arg === 'function'
              ? (tx: object, ...rest: unknown[]) => arg(guardSharedPool(tx, resource), ...rest)
              : arg,
          );
          return Reflect.apply(value, target, guarded);
        }
        if (key === 'reserve') {
          return Promise.resolve(Reflect.apply(value, target, args)).then((reserved: unknown) => {
            if (typeof reserved !== 'function') throw new TypeError('Reserva SQL inválida');
            return guardSharedPool(reserved, resource);
          });
        }
        return guardQuery(Reflect.apply(value, target, args));
      };
    },
  });
}
