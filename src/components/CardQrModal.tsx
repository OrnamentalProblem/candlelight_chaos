import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Download, Copy, Check, Sparkles, Printer } from 'lucide-react';
import { buildShareUrl, FamilyCardSettings } from '../types';

interface CardQrModalProps {
  settings: FamilyCardSettings;
  onChange: (next: FamilyCardSettings) => void;
  onClose: () => void;
}

export const CardQrModal: React.FC<CardQrModalProps> = ({ settings, onChange, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);

  const shareUrl = buildShareUrl(settings);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 420,
      margin: 2,
      color: {
        dark: '#2b1810',
        light: '#fffaf0',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${settings.familyName.toLowerCase().replace(/\s+/g, '-')}-christmas-game-qr.png`;
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-md">
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-amber-200/25 bg-[#1b1424] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-amber-200/15 bg-gradient-to-r from-[#2c1921] via-[#22192c] to-[#1a2722] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-serif-festive text-xl font-bold text-amber-50 sm:text-2xl">
                Family Greeting Card &amp; QR Code Studio
              </h2>
              <p className="text-xs text-amber-100/70 sm:text-sm">
                Personalize your family roster &amp; generate a scannable QR code for printed Christmas cards
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-amber-100/70 transition hover:bg-white/10 hover:text-white"
            aria-label="Close card studio"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scroll grid flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 md:grid-cols-2">
          {/* Left: Customization Form */}
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-amber-200/80">
                Family Signature Name
              </label>
              <input
                type="text"
                value={settings.familyName}
                onChange={(e) => onChange({ ...settings, familyName: e.target.value })}
                placeholder="e.g. The Miller Family"
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white placeholder-white/30 outline-none focus:border-amber-300/70"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-yellow-200">
                  Angelic Blast
                </label>
                <input
                  type="text"
                  value={settings.characterNames.angelic}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      characterNames: { ...settings.characterNames, angelic: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-yellow-400/30 bg-black/35 px-3 py-2 text-xs text-white outline-none focus:border-yellow-300"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-rose-200">
                  Laser Eyes
                </label>
                <input
                  type="text"
                  value={settings.characterNames.laser}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      characterNames: { ...settings.characterNames, laser: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-rose-400/30 bg-black/35 px-3 py-2 text-xs text-white outline-none focus:border-rose-300"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-orange-200">
                  Frenzy
                </label>
                <input
                  type="text"
                  value={settings.characterNames.frenzy}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      characterNames: { ...settings.characterNames, frenzy: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-orange-400/30 bg-black/35 px-3 py-2 text-xs text-white outline-none focus:border-orange-300"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-amber-200/80">
                Card Headline
              </label>
              <input
                type="text"
                value={settings.greetingHeadline}
                onChange={(e) => onChange({ ...settings, greetingHeadline: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-300/70"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-amber-200/80">
                Victory Card Message
              </label>
              <textarea
                rows={3}
                value={settings.greetingMessage}
                onChange={(e) => onChange({ ...settings, greetingMessage: e.target.value })}
                className="w-full resize-none rounded-xl border border-white/15 bg-black/35 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-300/70"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={handleCopyUrl}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-xs font-bold text-amber-100 transition hover:bg-amber-400/25"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" /> Link Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" /> Copy Custom Game Link
                  </>
                )}
              </button>
              <button
                onClick={handleDownloadQr}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-extrabold text-stone-950 transition hover:bg-amber-300"
              >
                <Download className="h-4 w-4" /> Download QR PNG
              </button>
            </div>
          </div>

          {/* Right: Printable Holiday Card Preview */}
          <div className="flex flex-col items-center justify-center">
            <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border-4 border-[#d4a359] bg-[#fffaf0] p-6 text-center text-[#2b1810] shadow-2xl">
              {/* Decorative corner holly flourishes */}
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-red-800/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-red-900">
                <Sparkles className="h-3 w-3 text-amber-600" /> Interactive Holiday Card
              </div>
              <h3 className="font-serif-festive text-2xl font-extrabold leading-tight text-[#7f1d1d]">
                {settings.greetingHeadline}
              </h3>
              <p className="mt-1 text-xs font-semibold text-[#5c3d2e]">
                Scan to play as{' '}
                <strong>
                  {settings.characterNames.angelic}, {settings.characterNames.laser} &amp;{' '}
                  {settings.characterNames.frenzy}
                </strong>
                !
              </p>

              {/* Real Scannable QR Code */}
              <div className="mx-auto my-4 flex h-44 w-44 items-center justify-center rounded-2xl border-2 border-[#d4a359]/60 bg-white p-2 shadow-inner">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR Code to play the Christmas Greeting Card Game"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="text-xs text-stone-400">Generating QR...</div>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-[#5c3d2e]">
                “Light all 10 Christmas candles before the Snuff-Critters blow them out — and turn your sound
                UP for the family special abilities!”
              </p>
              <div className="mt-3 border-t border-[#d4a359]/40 pt-2.5 font-serif-festive text-sm font-bold text-[#14532d]">
                With love, {settings.familyName} • {settings.year}
              </div>
            </div>
            <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-100/55">
              <Printer className="h-3.5 w-3.5" /> Save the QR PNG and drop it right onto your printed holiday card!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
