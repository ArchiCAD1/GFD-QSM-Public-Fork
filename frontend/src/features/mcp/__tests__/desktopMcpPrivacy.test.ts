import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '@/app/i18n';
import { desktopMcpPrivacyNotice } from '../desktopMcpPrivacy';

describe('desktop MCP privacy notice', () => {
  it('has real localized text, without an English fallback, for every non-English picker option', () => {
    const english = desktopMcpPrivacyNotice('en');
    for (const { code } of SUPPORTED_LANGUAGES) {
      const notice = desktopMcpPrivacyNotice(code);
      expect(notice.length, code).toBeGreaterThan(20);
      if (!code.startsWith('en')) expect(notice, code).not.toBe(english);
    }
  });

  it('keeps regional Spanish readable and Traditional Chinese in its own script', () => {
    expect(desktopMcpPrivacyNotice('es-CO')).toBe(desktopMcpPrivacyNotice('es'));
    expect(desktopMcpPrivacyNotice('zh-HK')).not.toBe(desktopMcpPrivacyNotice('zh'));
  });
});
