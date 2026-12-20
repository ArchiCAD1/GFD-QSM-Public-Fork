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
    expect(desktopMcpPrivacyNotice('zh-Hant-TW')).toBe(desktopMcpPrivacyNotice('zh-HK'));
  });

  it('uses English for missing or unsupported locale codes, not an inherited property', () => {
    const english = desktopMcpPrivacyNotice('en');
    expect(desktopMcpPrivacyNotice()).toBe(english);
    expect(desktopMcpPrivacyNotice('')).toBe(english);
    expect(desktopMcpPrivacyNotice('unknown')).toBe(english);
    expect(desktopMcpPrivacyNotice('constructor')).toBe(english);
  });
});
