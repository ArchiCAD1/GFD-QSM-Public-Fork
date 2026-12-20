import { describe, expect, it } from 'vitest';
import i18n, { loadLocaleResource } from '../i18n';

describe('GFD QSM product identity', () => {
  it.each(['en', 'es', 'es-MX'])('brands onboarding and converter prompts in %s', async (lng) => {
    await loadLocaleResource(lng);
    for (const key of ['app.name', 'onboarding.welcome_title', 'bim.install_prompt_body']) {
      const message = i18n.t(key, { lng });
      expect(message).toContain('GFD QSM');
      expect(message).not.toMatch(/OpenConstructionERP/);
    }
  });
});
