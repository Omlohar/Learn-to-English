import React, { useState } from 'react';
import { Download, FileCode2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const isSingleFileHtml =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __SINGLE_FILE_HTML__?: boolean }).__SINGLE_FILE_HTML__);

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
        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-700 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
        इंस्टॉल
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-emerald-700 shrink-0" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  ऑफ़लाइन ऐप और HTML डाउनलोड
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="बंद करें"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!isSingleFileHtml && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-2">
                <p className="text-xs leading-relaxed text-slate-800">
                  पूरे ऐप की एक सिंगल ऑफ़लाइन <strong>HTML फ़ाइल</strong> डाउनलोड करें — इसे आप सीधे फ़ोन/कंप्यूटर में खोल सकते हैं या <strong>GitHub</strong> पर <code>index.html</code> के रूप में डाल सकते हैं।
                </p>
                <a
                  href="./PadhoGuide.html"
                  download="PadhoGuide.html"
                  className="inline-flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <FileCode2 className="h-4 w-4 shrink-0" />
                  PadhoGuide.html डाउनलोड करें
                </a>
              </div>
            )}

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal pl-4">
                <li>Safari में नीचे <strong>Share</strong> बटन दबाएँ।</li>
                <li>नीचे स्क्रॉल करके <strong>Add to Home Screen</strong> चुनें।</li>
                <li>एक बार खुलने के बाद यह बिना इंटरनेट पूरी तरह काम करेगा।</li>
              </ol>
            ) : (
              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
                <p>
                  जब आप इसे <strong>GitHub Pages</strong> या सीधे ब्राउज़र लिंक में खोलेंगे, तो यह बटन सीधे ऐप इंस्टॉल पॉपअप खोल देगा।
                </p>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>Android Chrome:</strong> ऊपर दाएँ <strong>⋮ मेन्यू → Add to Home screen / Install app</strong> चुनें।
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
              ठीक है
            </button>
          </div>
        </div>
      )}
    </>
  );
};
