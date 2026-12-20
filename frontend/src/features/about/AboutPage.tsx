// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP​‌‍⁠​‌‍⁠​‌‍⁠​‌‍⁠
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
import { useTranslation } from 'react-i18next';
import { LogoWithText } from '@/shared/ui';
import {
  GFD_COMPANY_NAME,
  GFD_DOCUMENTATION_URL,
  GFD_REPOSITORY_URL,
  GFD_SOURCE_SETUP_URL,
  GFD_SUPPORT_URL,
} from '@/shared/lib/gfdBrand';

export function AboutPage() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-10">
      <section className="space-y-3">
        <h1><LogoWithText size="xl" /></h1>
        <p>{GFD_COMPANY_NAME}</p>
      </section>
      <section className="space-y-3" aria-labelledby="gfd-qsm-resources">
        <h2 id="gfd-qsm-resources" className="text-lg font-semibold">{t('nav.docs', { defaultValue: 'Documentation' })}</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li><a className="underline" href={GFD_REPOSITORY_URL}>{t('nav.github', { defaultValue: 'GitHub repository' })}</a></li>
          <li><a className="underline" href={GFD_DOCUMENTATION_URL}>{t('nav.docs', { defaultValue: 'Documentation' })}</a></li>
          <li><a className="underline" href={GFD_SOURCE_SETUP_URL}>{t('onboarding.page_title', { defaultValue: 'Getting started' })}</a></li>
          <li><a className="underline" href={GFD_SUPPORT_URL}>{t('nav.help', { defaultValue: 'Help & feedback' })}</a></li>
        </ul>
      </section>
      <section className="space-y-3" aria-labelledby="gfd-qsm-legal">
        <h2 id="gfd-qsm-legal" className="text-lg font-semibold">{t('about.license_title', { defaultValue: 'License & Open Source' })}</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li><a className="underline" href={GFD_REPOSITORY_URL + '/blob/main/LICENSE'}>{t('dataSecurity.license', { defaultValue: 'License' })}</a></li>
          <li><a className="underline" href={GFD_REPOSITORY_URL + '/blob/main/NOTICE'}>{t('about.third_party_notice', { defaultValue: 'Full NOTICE, component by component' })}</a></li>
        </ul>
      </section>
    </main>
  );
}
