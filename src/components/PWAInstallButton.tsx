import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useUiLang } from '../engine/uiLang';

export const PWAInstallButton: React.FC = () => {
  const { uiLang, t } = useUiLang();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex min-h-[34px] sm:min-h-[38px] items-center gap-1 rounded-xl border border-emerald-700 bg-emerald-50 px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
        <span className="hidden sm:inline">{t.install}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-emerald-700 shrink-0" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  {t.installTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t.installClose}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              uiLang === 'en' ? (
                <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-4">
                  <li>Tap the <strong>Share</strong> button at the bottom of Safari.</li>
                  <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
                  <li>After opening once, it works fully offline.</li>
                </ol>
              ) : uiLang === 'gu' ? (
                <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-4">
                  <li>Safari માં નીચે <strong>Share</strong> બટન દબાવો.</li>
                  <li>નીચે સ્ક્રોલ કરીને <strong>Add to Home Screen</strong> પસંદ કરો.</li>
                  <li>એક વાર ખૂલ્યા પછી આ ઓફલાઇન પણ કામ કરશે.</li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-4">
                  <li>Safari में नीचे <strong>Share</strong> बटन दबाएँ।</li>
                  <li>नीचे स्क्रॉल करके <strong>Add to Home Screen</strong> चुनें।</li>
                  <li>एक बार खुलने के बाद यह बिना इंटरनेट पूरी तरह काम करेगा।</li>
                </ol>
              )
            ) : uiLang === 'en' ? (
              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                <p>
                  When opened directly in a browser link, this button launches the app install prompt.
                </p>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>Android Chrome:</strong> Open the browser menu → <strong>Add to Home screen / Install app</strong>.
                  </li>
                  <li>
                    <strong>Desktop (Chrome / Edge):</strong> Click the <strong>Install</strong> icon on the right side of the address bar.
                  </li>
                </ul>
              </div>
            ) : uiLang === 'gu' ? (
              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                <p>
                  સીધી બ્રાઉઝર લિંકમાં ખોલશો ત્યારે આ બટન સીધું એપ ઇન્સ્ટોલ પોપઅપ ખોલશે.
                </p>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>Android Chrome:</strong> બ્રાઉઝર મેનુમાંથી <strong>Add to Home screen / Install app</strong> પસંદ કરો.
                  </li>
                  <li>
                    <strong>કમ્પ્યુટર (Chrome / Edge):</strong> એડ્રેસ બારની જમણી બાજુ <strong>Install</strong> આઇકન દબાવો.
                  </li>
                </ul>
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                <p>
                  जब आप इसे सीधे ब्राउज़र लिंक में खोलेंगे, तो यह बटन सीधे ऐप इंस्टॉल पॉपअप खोल देगा।
                </p>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>Android Chrome:</strong> ब्राउज़र मेन्यू से <strong>Add to Home screen / Install app</strong> चुनें।
                  </li>
                  <li>
                    <strong>कंप्यूटर (Chrome / Edge):</strong> एड्रेस बार के दाईं ओर <strong>Install</strong> आइकन दबाएँ।
                  </li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full min-h-[42px] rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {t.installOk}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
