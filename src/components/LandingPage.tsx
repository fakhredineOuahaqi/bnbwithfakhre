import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Home,
  MapPin,
  Maximize2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { AuthConfig, AuthUser, Language } from '../types';
import { getLangDir, tr } from '../utils/i18n';
import { MenzilLogo } from './MenzilLogo';
import {
  PUBLIC_HOST,
  PUBLIC_LISTINGS,
  type PublicListing,
} from '../data/publicListings';
import { resolvePropertyImage } from '../utils/propertyAssets';

// 5 curated hero gallery photos auto-switching every 5s
import photo1 from '../assets/gallery/photo1.jpg';
import photo2 from '../assets/gallery/photo2.jpg';
import photo3 from '../assets/gallery/photo3.jpg';
import photo4 from '../assets/gallery/photo4.jpg';
import photo5 from '../assets/gallery/photo5.jpg';

const GALLERY_PHOTOS = [
  {
    id: 1,
    fileLabel: 'Villa Contemporaine Palmeraie',
    src: photo1,
    titleFr: 'Villa Contemporaine Palmeraie',
    titleEn: 'Contemporary Palmeraie Villa',
    titleAr: 'فيلا عصرية في واحة النخيل',
    loc: 'Palmeraie, Marrakech',
    locAr: 'النخيل، مراكش',
    price: '4 100 MAD / nuit',
    priceEn: '4,100 MAD / night',
    priceAr: '\u20664,100\u2069 د.م. / ليلة',
  },
  {
    id: 2,
    fileLabel: 'Villa Les Palmiers',
    src: photo2,
    titleFr: 'Villa Les Palmiers · Piscine Chauffée',
    titleEn: 'Villa Les Palmiers · Heated Pool',
    titleAr: 'فيلا النخيل · مسبح مُدفَّأ',
    loc: 'Hivernage, Marrakech',
    locAr: 'إيفرناج، مراكش',
    price: '3 200 MAD / nuit',
    priceEn: '3,200 MAD / night',
    priceAr: '\u20663,200\u2069 د.م. / ليلة',
  },
  {
    id: 3,
    fileLabel: 'Appartement Guéliz Prestige',
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Apartment',
    titleAr: 'شقة جليز الفاخرة',
    loc: 'Guéliz, Marrakech',
    locAr: 'جليز، مراكش',
    price: '1 450 MAD / nuit',
    priceEn: '1,450 MAD / night',
    priceAr: '\u20661,450\u2069 د.م. / ليلة',
  },
  {
    id: 4,
    fileLabel: 'Loft Moderne Médina',
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    titleAr: 'لوفت عصري مع شرفة مشمسة',
    loc: 'Médina, Marrakech',
    locAr: 'المدينة القديمة، مراكش',
    price: '1 050 MAD / nuit',
    priceEn: '1,050 MAD / night',
    priceAr: '\u20661,050\u2069 د.م. / ليلة',
  },
  {
    id: 5,
    fileLabel: 'Suite Executive Hivernage',
    src: photo5,
    titleFr: 'Suite Executive Avenue Mohammed VI',
    titleEn: 'Executive Suite · Mohammed VI',
    titleAr: 'جناح تنفيذي · شارع محمد السادس',
    loc: 'Hivernage, Marrakech',
    locAr: 'إيفرناج، مراكش',
    price: '1 850 MAD / nuit',
    priceEn: '1,850 MAD / night',
    priceAr: '\u20661,850\u2069 د.م. / ليلة',
  },
];

const SLIDE_INTERVAL_MS = 5000;

interface LandingPageProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onAuthenticated?: (user: AuthUser) => void;
  authConfig?: AuthConfig | null;
  authError?: string | null;
  onClearAuthError?: () => void;
}

const STAY_FILTERS: {
  id: 'all' | 'villa' | 'apartment' | 'studio';
  fr: string;
  en: string;
  ar: string;
  icon: React.ReactNode;
}[] = [
  { id: 'all', fr: 'Tous les biens', en: 'All Stays', ar: 'جميع الإقامات', icon: <Home size={14} /> },
  { id: 'villa', fr: 'Villas', en: 'Villas', ar: 'الفيلات', icon: <Sparkles size={14} /> },
  { id: 'apartment', fr: 'Appartements', en: 'Apartments', ar: 'الشقق', icon: <Building2 size={14} /> },
  { id: 'studio', fr: 'Chambres & Studios', en: 'Rooms & Studios', ar: 'الغرف والاستوديوهات', icon: <BedDouble size={14} /> },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  language,
  onChangeLanguage,
  onOpenAuth,
}) => {
  const ar = language === 'ar';
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  // Live PostgreSQL stays catalog (zero PII)
  const [stays, setStays] = useState<PublicListing[]>(PUBLIC_LISTINGS);
  const [stayFilter, setStayFilter] = useState<'all' | 'villa' | 'apartment' | 'studio'>('all');
  const [selectedStay, setSelectedStay] = useState<PublicListing | null>(null);
  const [journeyStep, setJourneyStep] = useState<0 | 1 | 2 | 3>(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/client/hub?scope=discover')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.stays) && data.stays.length > 0) {
          setStays(
            data.stays.map((item: PublicListing, idx: number) => ({
              ...item,
              imageUrl:
                resolvePropertyImage(item.imageUrl) ||
                PUBLIC_LISTINGS[idx % PUBLIC_LISTINGS.length].imageUrl,
            }))
          );
        }
      })
      .catch(() => {
        // Keep seamless fallback catalog on transient errors
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Scroll-reveal observer
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('.mk-reveal');
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Auto-rotate hero gallery every 5 seconds
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % GALLERY_PHOTOS.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const currentPhoto = GALLERY_PHOTOS[slideIdx];
  const filteredStays = useMemo(
    () =>
      stayFilter === 'all'
        ? stays
        : stayFilter === 'studio'
          ? stays.filter((s) => s.type === 'studio' || s.type === 'private_room')
          : stays.filter((s) => s.type === stayFilter),
    [stays, stayFilter]
  );

  const openAuthModal = (mode: 'register' | 'login') => {
    onOpenAuth(mode);
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const marqueeItems = ar
    ? [
        'فيلات وشقق وغرف مختارة في مراكش',
        'حجز مباشر عبر مراكش هوست',
        'إيفرناج · النخيل · جليز · المدينة القديمة',
        'عقود رقمية آمنة (القانون \u206609-08\u2069)',
        'تحقق سريع من الهوية (KYC)',
        'الموقع الدقيق على خرائط Google',
        'توقيع إلكتروني من الهاتف خلال دقائق',
        'خدمة كونسيرج مراكش هوست عبر واتساب طوال الأسبوع',
      ]
    : language === 'fr'
      ? [
          'Villas, Appartements & Chambres à Marrakech',
          'Réservation Directe Sur MarrakechHost',
          'Hivernage · Palmeraie · Guéliz · Médina',
          'Contrats Numériques Sécurisés (Loi 09-08)',
          'Vérification d’Identité KYC Rapide',
          'Localisation Google Maps Exacte',
          'Signature Électronique Sur Mobile',
          'Conciergerie MarrakechHost WhatsApp 7j/7',
        ]
      : [
          'Villas, Apartments & Rooms in Marrakech',
          'Direct Booking On MarrakechHost',
          'Hivernage · Palmeraie · Guéliz · Medina',
          'Secure Digital Contracts (Law 09-08)',
          'Fast KYC Identity Verification',
          'Exact Google Maps Location',
          'Mobile E-Signature In Minutes',
          'MarrakechHost Concierge WhatsApp 7/7',
        ];

  const journeySteps = [
    {
      num: '01',
      title: tx(
        'Choisissez votre villa, appartement ou chambre',
        'Pick your villa, apartment, or room',
        'اختر الفيلا أو الشقة أو الغرفة المناسبة'
      ),
      desc: tx(
        'Parcourez la sélection MarrakechHost à Marrakech (Hivernage, Palmeraie, Guéliz, Médina) et envoyez votre demande de séjour en quelques secondes.',
        'Explore verified stays across Marrakech (Hivernage, Palmeraie, Guéliz, Medina) and send your booking request in seconds.',
        'تصفح إقامات مراكش هوست الموثّقة في إيفرناج والنخيل وجليز والمدينة القديمة وأرسل طلب الحجز خلال ثوانٍ.'
      ),
    },
    {
      num: '02',
      title: tx(
        'Recevez votre contrat sécurisé MarrakechHost',
        'Receive your official MarrakechHost contract',
        'استلم عقدك الرسمي الآمن من مراكش هوست'
      ),
      desc: tx(
        'Une fois la réservation confirmée, vous recevez votre lien sécurisé par WhatsApp ou email avec les dates et le règlement intérieur.',
        'Once confirmed, you receive your secure link via WhatsApp or email with your stay dates and house rules.',
        'بمجرد تأكيد الحجز، ستتلقى رابطًا آمنًا عبر واتساب أو البريد الإلكتروني يتضمن التواريخ والنظام الداخلي.'
      ),
    },
    {
      num: '03',
      title: tx(
        'Vérifiez votre CIN / Passeport et signez',
        'Verify your ID & e-sign from your phone',
        'تحقق من هويتك ووقّع إلكترونيًا من هاتفك'
      ),
      desc: tx(
        'Acceptez le règlement intérieur, complétez la vérification d’identité protégée (Loi 09-08) et signez directement depuis votre téléphone.',
        'Accept the house rules, complete protected ID verification (Law 09-08), and e-sign straight from your phone.',
        'وافق على النظام الداخلي، وأتمم التحقق المحمي من الهوية (القانون \u206609-08\u2069)، ثم وقّع مباشرة من هاتفك.'
      ),
    },
    {
      num: '04',
      title: tx(
        'Accédez à l’adresse exacte & emménagez',
        'Get exact Google Maps access & check in',
        'احصل على العنوان الدقيق واستلم إقامتك'
      ),
      desc: tx(
        'Dès signature, votre contrat validé et la localisation Google Maps exacte de votre logement sont disponibles dans votre espace.',
        'As soon as you sign, your validated contract and exact Google Maps directions are ready for check-in.',
        'فور التوقيع، يصبح عقدك المعتمد وموقع المسكن الدقيق على خرائط Google متاحَين في مساحتك الخاصة.'
      ),
    },
  ];

  const formatStayPrice = (stay: PublicListing) => {
    const unitCode = ar ? 'د.م.' : 'MAD';
    if (stay.nightlyRateMad && stay.nightlyRateMad > 0) {
      return {
        amount: `${stay.nightlyRateMad.toLocaleString(ar ? 'ar-MA-u-nu-latn' : language === 'fr' ? 'fr-FR' : 'en-US')} ${unitCode}`,
        unit: tx('/ nuit', '/ night', '/ ليلة'),
      };
    }
    return {
      amount: `${stay.baseRentMad.toLocaleString(ar ? 'ar-MA-u-nu-latn' : language === 'fr' ? 'fr-FR' : 'en-US')} ${unitCode}`,
      unit: tx('/ mois', '/ month', '/ شهر'),
    };
  };

  return (
    <div className="landing-page" dir={getLangDir(language)}>
      {/* Floating Pill Navbar */}
      <header className="pill-nav-shell">
        <nav
          className="pill-navbar"
          aria-label={tx('Navigation principale', 'Primary navigation', 'القائمة الرئيسية')}
        >
          <a
            href="#hero"
            className="pill-nav-logo"
            onClick={(e) => {
              e.preventDefault();
              scrollTo('hero');
            }}
            style={{ textDecoration: 'none' }}
          >
            <MenzilLogo size="sm" />
          </a>

          <div className="pill-nav-links">
            <a href="#stays" onClick={(e) => { e.preventDefault(); scrollTo('stays'); }}>
              {tx('Villas & Apparts', 'Stays', 'الإقامات')}
            </a>
            <a href="#journey" onClick={(e) => { e.preventDefault(); scrollTo('journey'); }}>
              {tx('Votre Contrat', 'How It Works', 'كيف يعمل')}
            </a>
            <a href="#faq" onClick={(e) => { e.preventDefault(); scrollTo('faq'); }}>
              {tx('FAQ', 'FAQ', 'الأسئلة الشائعة')}
            </a>
          </div>

          <div className="pill-nav-actions">
            <div
              id="landing-lang-toggle"
              className="lang-toggle-3"
              role="group"
              aria-label={tx('Langue', 'Language', 'اللغة')}
            >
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

            <a
              href="/login"
              id="nav-login-btn"
              className="pill-login-link"
              onClick={(e) => {
                e.preventDefault();
                openAuthModal('login');
              }}
              style={{ textDecoration: 'none' }}
            >
              {tx('Connexion', 'Sign in', 'دخول')}
            </a>

            <a
              href="/register"
              id="nav-register-btn"
              className="pill-cta-btn"
              onClick={(e) => {
                e.preventDefault();
                openAuthModal('register');
              }}
              style={{ textDecoration: 'none' }}
            >
              <Sparkles size={14} />
              <span>{tx('Réserver', 'Book now', 'احجز الآن')}</span>
            </a>
          </div>
        </nav>
      </header>

      <main>
        {/* HERO SECTION — MarrakechHost Stays Platform */}
        <section id="hero" className="landing-hero mk-landing-hero">
          <div className="hero-inner">
            <div className="hero-copy">
              <span className="mk-hero-eyebrow">
                <MapPin size={13} />
                <span>
                  {tx(
                    'MarrakechHost · Séjours à Marrakech',
                    'MarrakechHost · Stays in Marrakech',
                    'مراكش هوست · إقامات مختارة في مراكش'
                  )}
                </span>
              </span>

              <h1 className="mk-hero-title">
                {ar ? (
                  <>
                    فيلات، <span className="mk-hero-highlight">شقق</span> وغرف مختارة في مراكش
                  </>
                ) : language === 'fr' ? (
                  <>
                    Villas, <span className="mk-hero-highlight">Appartements</span> &amp; Chambres à Marrakech
                  </>
                ) : (
                  <>
                    Villas, <span className="mk-hero-highlight">Apartments</span> &amp; Rooms in Marrakech
                  </>
                )}
              </h1>

              <p className="hero-sub">
                {tx(
                  'Réservez des villas, appartements et chambres sélectionnés à Marrakech (Hivernage, Palmeraie, Guéliz, Médina) et signez votre contrat numérique sécurisé en ligne en 2 minutes.',
                  'Book curated villas, apartments, and rooms across Marrakech (Hivernage, Palmeraie, Guéliz, Medina) and sign your secure digital stay contract online in 2 minutes.',
                  'احجز فيلات وشققًا وغرفًا مختارة في أرقى أحياء مراكش (إيفرناج، النخيل، جليز، المدينة القديمة) ووقّع عقد إقامتك الرقمي الآمن عبر الإنترنت خلال دقيقتين.'
                )}
              </p>

              <div className="hero-cta-row">
                <button
                  type="button"
                  id="hero-trial-btn"
                  className="btn-hero-primary"
                  onClick={() => scrollTo('stays')}
                >
                  <span>{tx('Explorer les logements', 'Browse Stays', 'استكشف الإقامات')}</span>
                  <ArrowRight size={17} className="rtl-flip" />
                </button>
                <button
                  type="button"
                  className="btn-hero-secondary"
                  onClick={() => scrollTo('journey')}
                >
                  <FileCheck2 size={17} />
                  <span>{tx('Comment ça marche', 'How It Works', 'كيف يعمل')}</span>
                </button>
              </div>

              <div className="hero-trust-line">
                <ShieldCheck size={16} />
                <span>
                  {tx(
                    'Réservation directe sur MarrakechHost · Contrats numériques Loi 09-08 · Concierge WhatsApp',
                    'Direct booking on MarrakechHost · Law 09-08 digital contracts · WhatsApp concierge',
                    'حجز مباشر عبر مراكش هوست · عقود رقمية مطابقة للقانون \u206609-08\u2069 · كونسيرج واتساب'
                  )}
                </span>
              </div>

              <div className="hero-stats-strip">
                <div>
                  <strong className="num">{stays.length}</strong>
                  <span>{tx('Logements vérifiés', 'Curated Stays', 'إقامة موثّقة')}</span>
                </div>
                <div>
                  <strong className="num">4</strong>
                  <span>{tx('Quartiers clés', 'Prime Districts', 'أحياء رئيسية')}</span>
                </div>
                <div>
                  <strong>{tx('2 min', '2 min', 'دقيقتان')}</strong>
                  <span>{tx('Contrat & KYC', 'Contract & KYC', 'العقد والتحقق')}</span>
                </div>
              </div>
            </div>

            {/* RIGHT SIDE — Auto-switching 5-photo gallery */}
            <div
              className="hero-gallery-col mk-gallery-stage"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
            >
              <button
                type="button"
                className="mk-float-card mk-float-contract"
                onClick={() => scrollTo('journey')}
              >
                <span className="mk-float-icon emerald">
                  <FileCheck2 size={16} />
                </span>
                <div style={{ textAlign: 'start' }}>
                  <strong>{tx('Contrat prêt', 'Contract ready', 'العقد جاهز')}</strong>
                  <small>
                    {tx(
                      'Vérifié & signé en ligne',
                      'Verified & e-signed',
                      'موثَّق وموقَّع إلكترونيًا'
                    )}
                  </small>
                </div>
              </button>

              <div className="hero-gallery-frame">
                {GALLERY_PHOTOS.map((item, idx) => (
                  <img
                    key={item.id}
                    src={item.src}
                    alt={`${tx(item.titleFr, item.titleEn, item.titleAr)} — ${tx(item.loc, item.loc, item.locAr)}`}
                    className={`gallery-slide ${idx === slideIdx ? 'active' : ''}`}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    fetchPriority={idx === 0 ? 'high' : 'low'}
                    decoding="async"
                  />
                ))}

                <div className="gallery-scrim" />

                <div className="gallery-top-bar">
                  <span className="gallery-photo-tag">
                    {tx('Marrakech', 'Marrakech', 'مراكش')} ·{' '}
                    <span className="num">
                      {slideIdx + 1} / {GALLERY_PHOTOS.length}
                    </span>
                  </span>
                  <div className="gallery-arrows">
                    <button
                      type="button"
                      aria-label={tx('Photo précédente', 'Previous photo', 'الصورة السابقة')}
                      onClick={() =>
                        setSlideIdx(
                          (prev) => (prev - 1 + GALLERY_PHOTOS.length) % GALLERY_PHOTOS.length
                        )
                      }
                    >
                      <ChevronLeft size={16} className="rtl-flip" />
                    </button>
                    <button
                      type="button"
                      aria-label={tx('Photo suivante', 'Next photo', 'الصورة التالية')}
                      onClick={() =>
                        setSlideIdx((prev) => (prev + 1) % GALLERY_PHOTOS.length)
                      }
                    >
                      <ChevronRight size={16} className="rtl-flip" />
                    </button>
                  </div>
                </div>

                <div className="gallery-bottom-bar">
                  <div className="gallery-caption">
                    <div className="gallery-title">
                      {tx(currentPhoto.titleFr, currentPhoto.titleEn, currentPhoto.titleAr)}
                    </div>
                    <div className="gallery-meta">
                      {tx(currentPhoto.loc, currentPhoto.loc, currentPhoto.locAr)} ·{' '}
                      <strong>
                        {tx(currentPhoto.price, currentPhoto.priceEn, currentPhoto.priceAr)}
                      </strong>
                    </div>
                  </div>

                  <div
                    className="gallery-dots"
                    role="tablist"
                    aria-label={tx('Galerie photos', 'Photo gallery', 'معرض الصور')}
                  >
                    {GALLERY_PHOTOS.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-label={tx(item.titleFr, item.titleEn, item.titleAr)}
                        aria-selected={idx === slideIdx}
                        className={`gallery-dot ${idx === slideIdx ? 'active' : ''}`}
                        onClick={() => setSlideIdx(idx)}
                      >
                        {idx === slideIdx && !paused && (
                          <span
                            key={`prog-${slideIdx}`}
                            className="gallery-dot-progress"
                            style={{ animationDuration: `${SLIDE_INTERVAL_MS}ms` }}
                          />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* INFINITE MARQUEE TICKER */}
        <div className="mk-marquee-wrap" dir="ltr" aria-hidden="true">
          <div className="mk-marquee-track">
            {[...marqueeItems, ...marqueeItems].map((item, idx) => (
              <span key={`${item}-${idx}`} className="mk-marquee-item" dir={getLangDir(language)}>
                <span className="mk-marquee-dot" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>

        {/* CURATED VILLAS, APARTMENTS & ROOMS SHOWCASE */}
        <section id="stays" className="mk-section-white">
          <div className="section-container">
            <div className="mk-section-head mk-reveal">
              <div>
                <span className="section-eyebrow">
                  {tx(
                    'SÉLECTION MARRAKECHHOST · MARRAKECH',
                    'MARRAKECHHOST COLLECTION · MARRAKECH',
                    'مجموعة مراكش هوست المختارة · مراكش'
                  )}
                </span>
                <h2>
                  {tx(
                    'Villas, appartements & chambres sélectionnés',
                    'Book curated villas, apartments & rooms directly',
                    'فيلات وشقق وغرف مختارة للحجز المباشر'
                  )}
                </h2>
                <p>
                  {tx(
                    'Des logements vérifiés, propres et entretenus avec exigence pour vos séjours courte durée à Marrakech.',
                    'Handpicked residences verified by MarrakechHost — ready for short-stay bookings across Marrakech.',
                    'إقامات منتقاة بعناية وموثّقة من فريق مراكش هوست وجاهزة لحجز إقامتك القصيرة في مراكش.'
                  )}
                </p>
              </div>
              <button
                type="button"
                className="btn-hero-secondary"
                onClick={() => openAuthModal('register')}
              >
                <span>
                  {tx('Créer un compte invité', 'Create Guest Account', 'إنشاء حساب ضيف')}
                </span>
                <ArrowRight size={15} className="rtl-flip" />
              </button>
            </div>

            <div className="mk-filter-bar mk-reveal mk-reveal-d1">
              {STAY_FILTERS.map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  className={`mk-filter-pill ${stayFilter === sf.id ? 'active' : ''}`}
                  onClick={() => setStayFilter(sf.id)}
                >
                  {sf.icon}
                  <span>{tx(sf.fr, sf.en, sf.ar)}</span>
                </button>
              ))}
            </div>

            <div className="mk-exp-grid">
              {filteredStays.map((stay, idx) => {
                const imgSrc = resolvePropertyImage(stay.imageUrl) || stay.imageUrl;
                const price = formatStayPrice(stay);
                const staySummaryAr = (stay as PublicListing & { summaryAr?: string }).summaryAr;
                return (
                  <article
                    key={stay.id}
                    className="mk-exp-card"
                    style={{ animationDelay: `${idx * 0.06}s` }}
                    onClick={() => setSelectedStay(stay)}
                  >
                    <div className="mk-exp-media">
                      <img src={imgSrc} alt={stay.name} loading="lazy" />
                      <div className="mk-exp-badges">
                        <span
                          className="mk-glass-chip"
                          style={{
                            background: stay.available ? 'rgba(4,120,87,0.88)' : 'rgba(20,17,15,0.7)',
                          }}
                        >
                          {stay.available
                            ? tx('Disponible', 'Available', 'متاح')
                            : tx('Sur demande', 'On request', 'حسب الطلب')}
                        </span>
                        <span className="mk-glass-chip light">
                          <MapPin size={11} color="#FF385C" />
                          <span>{stay.neighborhood || stay.city}</span>
                        </span>
                      </div>
                    </div>

                    <div className="mk-exp-body">
                      <div className="mk-exp-meta">
                        <span>
                          <Maximize2 size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                          <span className="num">{stay.surfaceSqm}</span> {tx('m²', 'm²', 'م²')} ·{' '}
                          <span className="num">{stay.rooms}</span> {tx('pièces', 'rooms', 'غرف')}
                        </span>
                        <span>
                          <Users size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />
                          <span className="num">{stay.maxGuests || 4}</span> {tx('pers.', 'guests', 'ضيوف')}
                        </span>
                      </div>

                      <h3>{stay.name}</h3>
                      {stay.type === 'private_room' && (
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FF385C', marginTop: -2, marginBottom: 2 }}>
                          {tx(
                            'Chambre privée · Appartement partagé',
                            'Private room · Shared apartment',
                            'غرفة خاصة · شقة مشتركة'
                          )}
                        </div>
                      )}
                      <p>
                        {tx(
                          stay.summaryFr || '',
                          stay.summaryEn || '',
                          staySummaryAr || stay.summaryFr || stay.summaryEn || ''
                        ) || stay.amenities.slice(0, 4).join(' · ')}
                      </p>

                      <div className="mk-exp-footer">
                        <div className="mk-price">
                          <strong className="num">{price.amount}</strong>
                          <span>{price.unit}</span>
                        </div>
                        <button
                          type="button"
                          className="mk-book-mini"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStay(stay);
                          }}
                        >
                          <span>{tx('Réserver', 'Reserve', 'احجز')}</span>
                          <ArrowRight size={13} className="rtl-flip" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS — MARRAKECHHOST DIGITAL CONTRACTS FLOW */}
        <section id="journey" className="mk-section-sand">
          <div className="section-container">
            <div className="mk-section-head mk-reveal">
              <div>
                <span className="section-eyebrow">
                  {tx(
                    'SIMPLE, FLUIDE & SÉCURISÉ',
                    'HOW STAYS & CONTRACTS WORK',
                    'كيف تتم الإقامة والعقود الرقمية'
                  )}
                </span>
                <h2>
                  {tx(
                    'Votre contrat transmis directement dans votre espace MarrakechHost',
                    'Official contracts delivered straight to your portal',
                    'يُرسَل عقدك الرسمي مباشرة إلى بوابتك في مراكش هوست'
                  )}
                </h2>
                <p>
                  {tx(
                    'Réservez votre villa, appartement ou chambre : l’équipe MarrakechHost vous transmet votre contrat prêt à vérifier et signer en ligne.',
                    'Reserve any villa, apartment, or room — MarrakechHost delivers your official contract ready to verify and e-sign from mobile.',
                    'احجز فيلتك أو شقتك أو غرفتك وسيرسل لك فريق مراكش هوست العقد الرسمي جاهزًا للمراجعة والتوقيع من هاتفك.'
                  )}
                </p>
              </div>
            </div>

            <div className="mk-lifecycle-grid mk-reveal mk-reveal-d1">
              <div className="mk-step-list">
                {journeySteps.map((step, idx) => (
                  <button
                    key={step.num}
                    type="button"
                    className={`mk-step-item ${journeyStep === idx ? 'active' : ''}`}
                    onClick={() => setJourneyStep(idx as 0 | 1 | 2 | 3)}
                  >
                    <span className="mk-step-num num">{step.num}</span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.desc}</p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mk-preview-stage">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#14110f' }}>
                    {tx(
                      'Aperçu du contrat reçu dans votre espace',
                      'Sample contract inside your guest portal',
                      'معاينة العقد الذي سيصلك في بوابة الضيوف'
                    )}
                  </span>
                  <span className="mk-glass-chip light" style={{ background: '#ecfdf5', color: '#047857' }}>
                    <CheckCircle2 size={12} />
                    <span>
                      {tx('Émis via MarrakechHost', 'Issued by MarrakechHost', 'صادر عن مراكش هوست')}
                    </span>
                  </span>
                </div>

                <div className="quittance-preview-mini" style={{ boxShadow: 'none', border: '1px solid rgba(20,17,15,0.08)' }}>
                  <div className="qpm-top">
                    <div>
                      <strong>
                        {tx('CONTRAT DE SÉJOUR / LOCATION', 'STAY RENTAL AGREEMENT', 'عقد إقامة وكراء مؤقت')}
                      </strong>
                      <span>
                        {tx(
                          'Villa Les Palmiers · Hivernage, Marrakech',
                          'Villa Les Palmiers · Hivernage, Marrakech',
                          'فيلا النخيل · إيفرناج، مراكش'
                        )}
                      </span>
                    </div>
                    <span className="qpm-num mono" dir="ltr">
                      N° MKH-2026-019
                    </span>
                  </div>
                  <div className="qpm-row">
                    <span>{tx('Plateforme', 'Platform', 'المنصة')}</span>
                    <strong>{PUBLIC_HOST.name}</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{tx('Document joint', 'Attached file', 'المستند المرفق')}</span>
                    <strong style={{ color: '#FF385C' }}>
                      {tx(
                        'Contrat PDF + règlement intérieur',
                        'PDF Contract + House Rules',
                        'عقد PDF + النظام الداخلي'
                      )}
                    </strong>
                  </div>
                  <div className="qpm-row">
                    <span>{tx('Vérification invité', 'Guest verification', 'التحقق من هوية الضيف')}</span>
                    <strong style={{ color: '#047857' }}>
                      {tx(
                        'CIN / Passeport sécurisé',
                        'CIN / Passport upload',
                        'رفع البطاقة الوطنية / جواز السفر بأمان'
                      )}
                    </strong>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed rgba(20,17,15,0.14)' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#6e635c', marginBottom: 4 }}>
                      {tx(
                        'VOTRE SIGNATURE ÉLECTRONIQUE',
                        'YOUR E-SIGNATURE FROM MOBILE',
                        'توقيعك الإلكتروني من الهاتف'
                      )}
                    </div>
                    <svg key={`sig-${journeyStep}`} width="220" height="46" viewBox="0 0 220 46" aria-hidden="true">
                      <path
                        className="mk-sig-path"
                        d="M12 34 C 28 8, 42 8, 44 28 C 46 38, 62 14, 72 22 C 80 28, 92 12, 108 24 C 122 34, 134 10, 148 26 C 160 36, 178 20, 206 24"
                        fill="none"
                        stroke="#14110f"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </div>

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 12.5, color: '#6e635c', fontWeight: 600 }}>
                    {tx(
                      'Disponible dans « Mon contrat » dès connexion.',
                      'Ready inside "My Contract" once you sign in.',
                      'متاح داخل قسم «عقدي» فور تسجيل الدخول.'
                    )}
                  </span>
                  <button
                    type="button"
                    className="btn-hero-primary"
                    style={{ padding: '10px 18px', fontSize: 13 }}
                    onClick={() => openAuthModal('register')}
                  >
                    <span>
                      {tx('Accéder au portail', 'Create guest account', 'إنشاء حساب ضيف')}
                    </span>
                    <ArrowRight size={14} className="rtl-flip" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* MARRAKECH FAQ — Matches FAQPage JSON-LD */}
        <section id="faq" className="mk-section-white" style={{ paddingTop: 40, paddingBottom: 40 }}>
          <div className="section-container" style={{ maxWidth: 820 }}>
            <div className="mk-section-head mk-reveal" style={{ marginBottom: 20 }}>
              <div>
                <span className="section-eyebrow">
                  {tx('QUESTIONS FRÉQUENTES · MARRAKECH', 'FAQ · MARRAKECH', 'الأسئلة الشائعة · مراكش')}
                </span>
                <h2>
                  {tx(
                    'Tout savoir avant votre séjour',
                    'Questions before your stay',
                    'كل ما تحتاج معرفته قبل إقامتك'
                  )}
                </h2>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                {
                  q: tx(
                    'Quels types de logements sont disponibles à Marrakech ?',
                    'What types of stays are available in Marrakech?',
                    'ما هي أنواع الإقامات المتاحة في مراكش؟'
                  ),
                  a: tx(
                    'MarrakechHost propose des villas avec piscine, appartements et chambres courte durée situés dans les quartiers les plus recherchés : Hivernage, Palmeraie, Guéliz et Médina.',
                    'MarrakechHost offers pool villas, apartments, and short-stay rooms across Hivernage, Palmeraie, Guéliz, and the Medina.',
                    'توفر مراكش هوست فيلات بمسبح، وشققًا، وغرفًا للإقامة القصيرة في أفضل الأحياء: إيفرناج، النخيل، جليز والمدينة القديمة.'
                  ),
                },
                {
                  q: tx(
                    'Comment se déroule la signature du contrat de séjour ?',
                    'How does signing the stay contract work?',
                    'كيف تتم عملية توقيع عقد الإقامة؟'
                  ),
                  a: tx(
                    'Après confirmation de votre réservation, vous recevez un lien sécurisé pour consulter le contrat, accepter le règlement intérieur, vérifier votre pièce d’identité et signer électroniquement.',
                    'After confirmation, you receive a secure link to review the contract, accept house rules, verify your ID, and e-sign from your phone.',
                    'بعد تأكيد حجزك، تتلقى رابطًا آمنًا لمراجعة العقد، والموافقة على النظام الداخلي، والتحقق من هويتك، ثم التوقيع الإلكتروني من هاتفك.'
                  ),
                },
                {
                  q: tx(
                    'Mes données d’identité (CNIE / Passeport) sont-elles protégées ?',
                    'Is my ID (Passport / National ID) data protected?',
                    'هل بيانات هويتي (البطاقة الوطنية / جواز السفر) محمية؟'
                  ),
                  a: tx(
                    'Oui. La vérification KYC s’effectue de façon sécurisée conformément à la loi marocaine n° 09-08. Aucune photo brute de pièce d’identité ni selfie n’est stockée sur la base de données MarrakechHost.',
                    'Yes. KYC verification follows Moroccan Law 09-08 privacy standards. Zero raw ID document photos or selfies are stored on MarrakechHost servers.',
                    'نعم. تتم عملية التحقق من الهوية بشكل مشفر وفقًا لمقتضيات القانون المغربي رقم \u206609-08\u2069، ولا يتم تخزين أي صور خام لوثائق الهوية أو صور شخصية على خوادم مراكش هوست.'
                  ),
                },
              ].map((item) => (
                <details
                  key={item.q}
                  style={{
                    border: '1px solid rgba(20,17,15,0.1)',
                    borderRadius: 14,
                    padding: '14px 18px',
                    background: '#faf8f6',
                  }}
                >
                  <summary style={{ fontWeight: 700, fontSize: 15, cursor: 'pointer', color: '#14110f' }}>
                    {item.q}
                  </summary>
                  <p style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.55, color: '#5c524c' }}>
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* GUEST PORTAL CTA — Single Red Connect Box */}
        <section id="auth-section" className="landing-auth-section">
          <div className="section-container">
            <div className="auth-connect-box-wrap mk-reveal">
              <a
                href="/login"
                className="auth-connect-red-box"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  e.preventDefault();
                  openAuthModal('login');
                }}
              >
                <span>{tx('Se connecter', 'Connect', 'تسجيل الدخول')}</span>
                <ArrowRight size={20} className="rtl-flip" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer id="about" className="landing-footer">
        <div className="section-container footer-inner">
          <div className="footer-brand">
            <MenzilLogo size="md" />
            <p>
              {tx(
                'Villas, appartements et chambres courte durée à Marrakech avec contrats numériques sécurisés.',
                'Short-stay villas, apartments, and rooms in Marrakech with secure digital contracts.',
                'فيلات وشقق وغرف للإقامة القصيرة في مراكش مع عقود رقمية آمنة.'
              )}
            </p>
          </div>

          <div className="footer-cols">
            <div>
              <h2 style={{ fontSize: 13.5, fontWeight: 800, margin: '0 0 10px' }}>
                {tx('Explorer', 'Explore', 'استكشاف')}
              </h2>
              <a href="#stays" onClick={(e) => { e.preventDefault(); scrollTo('stays'); }}>
                {tx(
                  'Villas, Apparts & Chambres',
                  'Villas, Apartments & Rooms',
                  'الفيلات والشقق والغرف'
                )}
              </a>
              <a href="#journey" onClick={(e) => { e.preventDefault(); scrollTo('journey'); }}>
                {tx('Contrats & Séjour', 'How It Works', 'العقود والإقامة')}
              </a>
              <a href="#faq" onClick={(e) => { e.preventDefault(); scrollTo('faq'); }}>
                {tx('FAQ', 'FAQ', 'الأسئلة الشائعة')}
              </a>
            </div>
            <div>
              <h2 style={{ fontSize: 13.5, fontWeight: 800, margin: '0 0 10px' }}>
                {tx('Conciergerie', 'Concierge', 'خدمة الكونسيرج')}
              </h2>
              <a href="/login" onClick={(e) => { e.preventDefault(); openAuthModal('login'); }}>
                {tx('Connexion invité', 'Guest Sign in', 'دخول الضيوف')}
              </a>
              <a href="/register" onClick={(e) => { e.preventDefault(); openAuthModal('register'); }}>
                {tx('Créer un compte', 'Register', 'إنشاء حساب')}
              </a>
              <a
                href={`https://wa.me/${PUBLIC_HOST.phone.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <MessageCircle size={13} />
                <span dir="ltr">{PUBLIC_HOST.phone}</span>
              </a>
            </div>
          </div>
        </div>

        <div className="section-container footer-bottom">
          <span>
            <span dir="ltr">© 2026 MarrakechHost</span> ·{' '}
            {tx(
              'Marrakech. Tous droits réservés.',
              'Marrakech. All rights reserved.',
              'مراكش. جميع الحقوق محفوظة.'
            )}
          </span>
          <span>
            {tx(
              'Médina · Guéliz · Hivernage · Palmeraie',
              'Medina · Guéliz · Hivernage · Palmeraie',
              'المدينة القديمة · جليز · إيفرناج · النخيل'
            )}
          </span>
        </div>
      </footer>

      {/* STAY DETAIL PREVIEW MODAL */}
      {selectedStay && (
        <div className="auth-modal-backdrop" onClick={() => setSelectedStay(null)}>
          <div
            className="mk-modal-card"
            dir={getLangDir(language)}
            role="dialog"
            aria-modal="true"
            aria-label={selectedStay.name}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mk-modal-hero">
              <img
                src={resolvePropertyImage(selectedStay.imageUrl) || selectedStay.imageUrl}
                alt={selectedStay.name}
              />
              <button
                type="button"
                className="auth-modal-close"
                style={{ top: 14, insetInlineEnd: 14, background: 'rgba(20,17,15,0.72)', color: '#fff' }}
                onClick={() => setSelectedStay(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={18} />
              </button>
              <div className="mk-exp-badges" style={{ top: 'auto', bottom: 14 }}>
                <span className="mk-glass-chip">
                  <MapPin size={12} />
                  <span>{selectedStay.neighborhood || selectedStay.city}</span>
                </span>
                <span className="mk-glass-chip light">
                  <span className="num">{selectedStay.surfaceSqm}</span> {tx('m²', 'm²', 'م²')} ·{' '}
                  <span className="num">{selectedStay.rooms}</span> {tx('pièces', 'rooms', 'غرف')}
                </span>
              </div>
            </div>

            <div className="mk-modal-body">
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#FF385C',
                  textTransform: 'uppercase',
                  letterSpacing: ar ? 0 : '0.08em',
                }}
              >
                {selectedStay.type === 'apartment'
                  ? tx('Appartement', 'Apartment', 'شقة')
                  : selectedStay.type === 'private_room'
                    ? tx(
                        'Chambre privée · Appartement partagé',
                        'Private room · Shared apartment',
                        'غرفة خاصة · شقة مشتركة'
                      )
                    : selectedStay.type === 'villa'
                      ? tx('Villa', 'Villa', 'فيلا')
                      : selectedStay.type === 'studio'
                        ? tx('Chambre / Studio', 'Room / Studio', 'غرفة / ستوديو')
                        : selectedStay.type}{' '}
                · {selectedStay.city}
              </div>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, letterSpacing: ar ? 0 : '-0.025em' }}>
                {selectedStay.name}
              </h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: '#5c524c' }}>
                {tx(
                  selectedStay.summaryFr || '',
                  selectedStay.summaryEn || '',
                  (selectedStay as PublicListing & { summaryAr?: string }).summaryAr ||
                    selectedStay.summaryFr ||
                    selectedStay.summaryEn ||
                    ''
                ) ||
                  tx(
                    'Disponible en réservation directe sur MarrakechHost. Votre contrat vous sera transmis directement dans votre espace client.',
                    'Available to book directly on MarrakechHost. Your official contract will be delivered straight to your guest portal.',
                    'متاح للحجز المباشر عبر مراكش هوست. سيُرسَل عقدك الرسمي مباشرة إلى بوابة الضيوف الخاصة بك.'
                  )}
              </p>

              <div className="mk-highlights-grid">
                {selectedStay.amenities.slice(0, 6).map((a) => (
                  <div key={a} className="mk-highlight-item">
                    <CheckCircle2 size={15} color="#047857" />
                    <span>{a}</span>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 6, flexWrap: 'wrap' }}>
                <div className="mk-price">
                  <strong className="num" style={{ fontSize: 24 }}>
                    {formatStayPrice(selectedStay).amount}
                  </strong>
                  <span>{formatStayPrice(selectedStay).unit}</span>
                </div>
                <button
                  type="button"
                  className="btn-hero-primary"
                  onClick={() => {
                    setSelectedStay(null);
                    openAuthModal('register');
                  }}
                >
                  <span>{tx('Réserver ce logement', 'Reserve this stay', 'احجز هذه الإقامة')}</span>
                  <ArrowRight size={16} className="rtl-flip" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
