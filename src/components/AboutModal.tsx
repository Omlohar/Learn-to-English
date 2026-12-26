import React, { useEffect, useState } from 'react';
import { Building2, Check, Copy, Mail, X } from 'lucide-react';
import { useUiLang } from '../engine/uiLang';

export const ABOUT_FIRM_NAME = 'X Digital Solution';
export const ABOUT_EMAIL = 'om100.lohar@gmail.com';
export const ABOUT_LOGO_URL =
  '/assets/aistudio/Screenshot_2026-08-07-14-00-14-515-edit_com.google.android.googlequicksearchbox_e7742995.jpg';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AboutModal({ isOpen, onClose }: AboutModalProps) {
  const { t } = useUiLang();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCopied(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(ABOUT_EMAIL);
      } else {
        const el = document.createElement('textarea');
        el.value = ABOUT_EMAIL;
        el.setAttribute('readonly', '');
        el.className = 'fixed -top-full opacity-0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.aboutTitle}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={ABOUT_LOGO_URL}
              alt={ABOUT_FIRM_NAME}
              className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
            />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">{t.aboutTitle}</h2>
              <p className="text-[11px] font-medium text-slate-500">International Language ReadMaster</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.aboutClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-slate-600">{t.aboutDesc}</p>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <Building2 className="h-4 w-4 shrink-0 text-blue-700" />
            <div className="min-w-0">
              <div className="text-[10px] font-medium text-slate-500">{t.aboutFirmLabel}</div>
              <div className="truncate text-sm font-bold text-slate-900">{ABOUT_FIRM_NAME}</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="mb-1.5 flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-blue-700" />
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-slate-500">{t.aboutEmailLabel}</div>
                <a
                  href={`mailto:${ABOUT_EMAIL}`}
                  className="block truncate text-sm font-semibold text-blue-700 hover:underline"
                >
                  {ABOUT_EMAIL}
                </a>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href={`mailto:${ABOUT_EMAIL}`}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>{t.aboutSendEmail}</span>
              </a>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? t.aboutCopied : t.aboutCopyEmail}</span>
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {t.aboutClose}
        </button>
      </div>
    </div>
  );
}
