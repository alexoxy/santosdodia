'use client';

import { ADSENSE_CODE_ENABLED } from '../../lib/adsense';
import { useLanguage } from './LanguageProvider';

import { privacyChoiceLabels as labels } from '../../lib/site-navigation';

type GoogleFc = { callbackQueue: Array<() => void>; showRevocationMessage?: () => void };
declare global { interface Window { googlefc?: GoogleFc } }

export default function PrivacyChoicesLink() {
  const { locale } = useLanguage();
  if (!ADSENSE_CODE_ENABLED) return null;
  return (
    <button
      className="text-link footer-privacy-button"
      style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}
      type="button"
      onClick={() => {
        const fc = window.googlefc;
        if (!fc?.showRevocationMessage) {
          window.location.assign('/privacy#advertising-privacy-title');
          return;
        }
        fc.callbackQueue = fc.callbackQueue || [];
        fc.callbackQueue.push(fc.showRevocationMessage);
      }}
    >
      {labels[locale]}
    </button>
  );
}
