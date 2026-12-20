// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP​‌‍⁠​‌‍⁠​‌‍⁠​‌‍⁠
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
import { LogoWithText } from '@/shared/ui';

const repo = 'https://github.com/ArchiCAD1/GFD-QSM';

export function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl space-y-8 px-6 py-10">
      <section className="space-y-3">
        <h1><LogoWithText size="xl" /></h1>
        <p>Quantity surveying evaluation build by Gerardo Faustin Designs Limited.</p>
        <p>Evaluate measured quantities, bills of quantities, and estimating with synthetic or sanitized data.</p>
      </section>
      <section className="space-y-3" aria-labelledby="gfd-qsm-resources">
        <h2 id="gfd-qsm-resources" className="text-lg font-semibold">GFD QSM resources</h2>
        <ul className="list-disc space-y-2 pl-6">
          <li><a className="underline" href={repo}>Source repository</a></li>
          <li><a className="underline" href={repo + '/blob/main/DEVELOPING.md'}>Developer guide</a></li>
          <li><a className="underline" href={repo + '/blob/main/SUPPORT.md'}>Evaluation support</a></li>
        </ul>
      </section>
      <section className="space-y-3" aria-labelledby="upstream-credits">
        <h2 id="upstream-credits" className="text-lg font-semibold">Upstream credits</h2>
        <p>
          Based on <a className="underline" href="https://github.com/datadrivenconstruction/OpenConstructionERP">OpenConstructionERP by DataDrivenConstruction</a>.
          {' '}See the <a className="underline" href={repo + '/blob/main/LICENSE'}>AGPL-3.0 license</a> and
          {' '}<a className="underline" href={repo + '/blob/main/NOTICE'}>notices</a>.
        </p>
      </section>
    </main>
  );
}
