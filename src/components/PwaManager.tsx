import React, { useState } from 'react';
import { Download, PlusSquare, RefreshCw, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePwa } from '../hooks/usePwa';
import type { Language } from '../types';

interface PwaManagerProps {
  language: Language;
  /** Suppress promotional install banner on standalone guest contract/onboarding links */
  suppressBanner?: boolean;
}

export const PwaManager: React.FC<PwaManagerProps> = ({
  language,
  suppressBanner = false,
}) => {
  const fr = language === 'fr';
  const { shouldShowBanner, isOffline, hasUpdate, promptInstall, dismissPrompt, applyUpdate } =
    usePwa();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const handleInstallClick = async () => {
    const res = await promptInstall();
    if (res === 'ios') {
      setIosGuideOpen(true);
    }
  };

  return (
    <>
      {/* Offline status pill */}
      {isOffline && (
        <div className="mh-pwa-offline-pill" role="status" aria-live="polite">
          <WifiOff size={14} />
          <span>{fr ? 'Hors ligne — vérifiez votre réseau' : 'Offline — check your connection'}</span>
        </div>
      )}

      {/* One-tap app update banner when a new deploy is ready */}
      {hasUpdate && (
        <div className="mh-pwa-update-pill" role="status" aria-live="polite">
          <RefreshCw size={14} />
          <span>{fr ? 'Nouvelle version prête' : 'Update available'}</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={applyUpdate}>
            {fr ? 'Actualiser' : 'Refresh'}
          </button>
        </div>
      )}

      {/* Clean bottom install card (Android 1-tap / iOS Safari guide) */}
      {!suppressBanner && shouldShowBanner && !iosGuideOpen && !hasUpdate && (
        <div className="mh-pwa-install-banner" role="region" aria-label={fr ? 'Installer MarrakechHost' : 'Install MarrakechHost'}>
          <div className="mh-pwa-install-icon">
            <img src="/icon-192.png" alt="MarrakechHost" />
          </div>
          <div className="mh-pwa-install-text">
            <strong>{fr ? 'Installer MarrakechHost' : 'Install MarrakechHost'}</strong>
            <span>
              {fr
                ? 'Accès instantané en plein écran sur votre téléphone'
                : 'Fast full-screen access right from your home screen'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm mh-pwa-install-btn"
            onClick={() => void handleInstallClick()}
          >
            <Download size={13} />
            <span>{fr ? 'Installer' : 'Install'}</span>
          </button>
          <button
            type="button"
            className="mh-pwa-install-close"
            onClick={dismissPrompt}
            aria-label={fr ? 'Fermer' : 'Dismiss'}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Crisp iPhone Safari Install Sheet */}
      {iosGuideOpen && (
        <div className="modal-backdrop" onClick={() => setIosGuideOpen(false)}>
          <div
            className="modal-dialog mh-ios-guide-dialog"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 380 }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="mh-pwa-install-icon">
                  <img src="/icon-192.png" alt="MarrakechHost" />
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>
                    {fr ? 'Ajouter sur iPhone' : 'Add to iPhone'}
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    MarrakechHost App
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setIosGuideOpen(false)}
                aria-label={fr ? 'Fermer' : 'Close'}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num">1</span>
                <Share size={17} color="#FF385C" />
                <span>
                  {fr
                    ? 'Appuyez sur Partager en bas de Safari.'
                    : 'Tap the Share icon at the bottom of Safari.'}
                </span>
              </div>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num">2</span>
                <PlusSquare size={17} color="#FF385C" />
                <span>
                  {fr
                    ? 'Choisissez « Sur l’écran d’accueil ».'
                    : 'Scroll and tap “Add to Home Screen”.'}
                </span>
              </div>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num">3</span>
                <Smartphone size={17} color="#059669" />
                <span>
                  {fr
                    ? 'Appuyez sur « Ajouter » — l’app est prête !'
                    : 'Tap “Add” — MarrakechHost launches full-screen!'}
                </span>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => setIosGuideOpen(false)}
              >
                {fr ? 'Compris' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
