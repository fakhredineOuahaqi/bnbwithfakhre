import React, { useEffect, useState } from 'react';
import { ArrowLeft, MapPin } from 'lucide-react';
import type { AuthConfig, AuthUser, Language } from '../types';
import { getLangDir, tr } from '../utils/i18n';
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
    titleAr: 'فيلا النخيل · مسبح مُدفَّأ',
    loc: 'Hivernage, Marrakech',
    locAr: 'إيفرناج، مراكش',
  },
  {
    src: photo1,
    titleFr: 'Villa Contemporaine Palmeraie',
    titleEn: 'Contemporary Palmeraie Villa',
    titleAr: 'فيلا عصرية في واحة النخيل',
    loc: 'Palmeraie, Marrakech',
    locAr: 'النخيل، مراكش',
  },
  {
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Apartment',
    titleAr: 'شقة جليز الفاخرة',
    loc: 'Guéliz, Marrakech',
    locAr: 'جليز، مراكش',
  },
  {
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    titleAr: 'لوفت عصري مع شرفة مشمسة',
    loc: 'Médina, Marrakech',
    locAr: 'المدينة القديمة، مراكش',
  },
  {
    src: photo5,
    titleFr: 'Suite Executive Avenue Mohammed VI',
    titleEn: 'Executive Suite · Mohammed VI',
    titleAr: 'جناح تنفيذي · شارع محمد السادس',
    loc: 'Hivernage, Marrakech',
    locAr: 'إيفرناج، مراكش',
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
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % AUTH_PHOTOS.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const activePhoto = AUTH_PHOTOS[slideIdx];

  return (
    <main className="auth-page-shell" dir={getLangDir(language)}>
      {/* LEFT SIDE — Full-height photo taking the entire left side with subtle margins & rounded corners */}
      <div className="auth-page-photo-wrap" aria-hidden="false">
        <div className="auth-page-photo-frame">
          {AUTH_PHOTOS.map((photo, idx) => (
            <img
              key={photo.src}
              src={photo.src}
              alt={tx(photo.titleFr, photo.titleEn, photo.titleAr)}
              className={`auth-page-slide ${idx === slideIdx ? 'active' : ''}`}
              loading={idx === 0 ? 'eager' : 'lazy'}
            />
          ))}
          <div className="auth-page-photo-scrim" />

          <button
            type="button"
            className="auth-page-brand-btn"
            onClick={onBackHome}
            aria-label={tx(
              'Retour à l’accueil MarrakechHost',
              'Back to MarrakechHost home',
              'العودة إلى الصفحة الرئيسية لمراكش هوست'
            )}
          >
            <MenzilLogo variant="white" size="md" />
          </button>

          <div className="auth-page-photo-caption">
            <div className="auth-page-photo-loc">
              <MapPin size={13} />
              <span>{tx(activePhoto.loc, activePhoto.loc, activePhoto.locAr)}</span>
            </div>
            <h2>{tx(activePhoto.titleFr, activePhoto.titleEn, activePhoto.titleAr)}</h2>
            <p>
              {tx(
                'Villas, appartements, chambres sélectionnées et contrats numériques sécurisés à Marrakech.',
                'Curated villas, apartments, rooms, and secure digital contracts in Marrakech.',
                'فيلات وشقق وغرف مختارة مع عقود رقمية آمنة في مراكش.'
              )}
            </p>
            <div
              className="auth-page-dots"
              role="tablist"
              aria-label={tx('Galerie photos', 'Gallery photos', 'معرض الصور')}
            >
              {AUTH_PHOTOS.map((photo, idx) => (
                <button
                  key={photo.src}
                  type="button"
                  role="tab"
                  aria-selected={idx === slideIdx}
                  aria-label={tx(`Photo ${idx + 1}`, `Photo ${idx + 1}`, `صورة ${idx + 1}`)}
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
            <ArrowLeft size={15} className="rtl-flip" />
            <span>{tx('Accueil', 'Home', 'الرئيسية')}</span>
          </button>

          <div className="auth-page-topbar-brand">
            <MenzilLogo size="sm" />
          </div>

          <div className="lang-toggle-3" role="group" aria-label={tx('Langue', 'Language', 'اللغة')}>
            <button
              type="button"
              className={language === 'fr' ? 'active' : ''}
              onClick={() => onChangeLanguage('fr')}
              aria-label="Français"
            >
              FR
            </button>
            <button
              type="button"
              className={language === 'en' ? 'active' : ''}
              onClick={() => onChangeLanguage('en')}
              aria-label="English"
            >
              EN
            </button>
            <button
              type="button"
              className={language === 'ar' ? 'active' : ''}
              onClick={() => onChangeLanguage('ar')}
              aria-label="العربية"
            >
              ع
            </button>
          </div>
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
