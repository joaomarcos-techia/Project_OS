import { describe, expect, it } from 'vitest';

import { redactStringValue } from './patterns';

describe('token do convite de parceiro em telemetria', () => {
  it('é removido da URL e dos breadcrumbs', () => {
    const token = 'c'.repeat(64);
    const redacted = redactStringValue(`GET https://app.qoro.test/parceiro/convite#t=${token} ok`);
    expect(redacted).toBe('GET https://app.qoro.test/parceiro/convite#t=[REDACTED] ok');
  });
});
