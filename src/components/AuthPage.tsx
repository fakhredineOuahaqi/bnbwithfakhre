import React, { useEffect, useState } from 'react';
import { ArrowLeft, Globe, MapPin } from 'lucide-react';
import type { AuthConfig, AuthUser, Language } from '../types';
import { MenzilLogo } from './MenzilLogo';
import { AuthCard } from './AuthCard';

// 5 curated Marrakech photos (auto-switching every 5s) filling the full left side
import photo1 from '../assets/gallery/photo1.jpg';
import photo2 from '../assets/gallery/photo2.jpg';
import photo3 from '../assets/gallery/photo3.jpg';
import photo4 from '../assets/gallery/photo4.jpg';
import photo5 from '../assets/gallery/photo5.jpg';

const AUTH_PHOTOS = [
  {
    src: photo2,
    titleFr: 'Villa Les Palmiers · Piscine Chauffée',
    titleEn: 'Villa Les Palmiers · Heated Pool',
    loc: 'Hivernage, Marrakech',
  },
  {
    src: photo1,
    titleFr: 'Villa Contemporaine Palmeraie',
    titleEn: 'Contemporary Palmeraie Villa',
    loc: 'Palmeraie, Marrakech',
  },
  {
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Apartment',
    loc: 'Guéliz, Marrakech',
  },
  {
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    loc: 'Médina, Marrakech',
  },
  {
    src: photo5,
    titleFr: 'Suite Executive Avenue Mohammed VI',
    titleEn: 'Executive Suite · Mohammed VI',
    loc: 'Hivernage, Marrakech',
  },
];

const SLIDE_INTERVAL_MS = 5000;

interface AuthPageProps {
  mode: 'login' | 'register';
  language: Language;
  authConfig?: AuthConfig | null;
  authError?: string | null;
  onChangeLanguage: (lang: Language) => void;
  onModeChange: (mode: 'login' | 'register') => void;
  onAuthenticated: (user: AuthUser) => void;
  onBackHome: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  language,
  authConfig,
  authError,
  onChangeLanguage,
  onModeChange,
  onAuthenticated,
  onBackHome,
}) => {
  const fr = language === 'fr';
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % AUTH_PHOTOS.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const activePhoto = AUTH_PHOTOS[slideIdx];

  return (
    <main className="auth-page-shell">
      {/* LEFT SIDE — Full-height photo taking the entire left side with subtle margins & rounded corners */}
      <div className="auth-page-photo-wrap" aria-hidden="false">
        <div className="auth-page-photo-frame">
          {AUTH_PHOTOS.map((photo, idx) => (
            <img
              key={photo.src}
              src={photo.src}
              alt={fr ? photo.titleFr : photo.titleEn}
              className={`auth-page-slide ${idx === slideIdx ? 'active' : ''}`}
              loading={idx === 0 ? 'eager' : 'lazy'}
            />
          ))}
          <div className="auth-page-photo-scrim" />

          <button
            type="button"
            className="auth-page-brand-btn"
            onClick={onBackHome}
            aria-label={fr ? 'Retour à l’accueil MarrakechHost' : 'Back to MarrakechHost home'}
          >
            <MenzilLogo variant="white" size="md" />
          </button>

          <div className="auth-page-photo-caption">
            <div className="auth-page-photo-loc">
              <MapPin size={13} />
              <span>{activePhoto.loc}</span>
            </div>
            <h2>{fr ? activePhoto.titleFr : activePhoto.titleEn}</h2>
            <p>
              {fr
                ? 'Séjours d’exception, excursions privées, adresses vérifiées et contrats sécurisés à Marrakech.'
                : 'Curated stays, private tours, verified dining pins, and secure digital contracts in Marrakech.'}
            </p>
            <div className="auth-page-dots" role="tablist" aria-label="Gallery photos">
              {AUTH_PHOTOS.map((photo, idx) => (
                <button
                  key={photo.src}
                  type="button"
                  role="tab"
                  aria-selected={idx === slideIdx}
                  aria-label={`Photo ${idx + 1}`}
                  className={`auth-page-dot ${idx === slideIdx ? 'active' : ''}`}
                  onClick={() => setSlideIdx(idx)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT SIDE — Clean, spacious Login / Register form */}
      <div className="auth-page-form-wrap">
        <header className="auth-page-topbar">
          <button type="button" className="auth-page-back-link" onClick={onBackHome}>
            <ArrowLeft size={15} />
            <span>{fr ? 'Accueil' : 'Home'}</span>
          </button>

          <div className="auth-page-topbar-brand">
            <MenzilLogo size="sm" />
          </div>

          <button
            type="button"
            className="auth-page-lang-btn"
            onClick={() => onChangeLanguage(fr ? 'en' : 'fr')}
            aria-label={fr ? 'Switch to English' : 'Passer en français'}
          >
            <Globe size={14} />
            <span>{fr ? 'EN' : 'FR'}</span>
          </button>
        </header>

        <div className="auth-page-form-inner">
          <AuthCard
            key={`page-${mode}`}
            language={language}
            initialMode={mode}
            onModeChange={onModeChange}
            onAuthenticated={onAuthenticated}
            formOnly
            idPrefix="page"
            authConfig={authConfig}
            externalError={authError}
          />
        </div>
      </div>
    </main>
  );
};

export default AuthPage;
