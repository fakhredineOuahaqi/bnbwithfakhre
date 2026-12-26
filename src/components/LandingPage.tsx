import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Globe,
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
    loc: 'Palmeraie, Marrakech',
    price: '4 100 MAD / nuit',
  },
  {
    id: 2,
    fileLabel: 'Villa Les Palmiers',
    src: photo2,
    titleFr: 'Villa Les Palmiers · Piscine Chauffée',
    titleEn: 'Villa Les Palmiers · Heated Pool',
    loc: 'Hivernage, Marrakech',
    price: '3 200 MAD / nuit',
  },
  {
    id: 3,
    fileLabel: 'Appartement Guéliz Prestige',
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Apartment',
    loc: 'Guéliz, Marrakech',
    price: '1 450 MAD / nuit',
  },
  {
    id: 4,
    fileLabel: 'Loft Moderne Médina',
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    loc: 'Médina, Marrakech',
    price: '1 050 MAD / nuit',
  },
  {
    id: 5,
    fileLabel: 'Suite Executive Hivernage',
    src: photo5,
    titleFr: 'Suite Executive Avenue Mohammed VI',
    titleEn: 'Executive Suite · Mohammed VI',
    loc: 'Hivernage, Marrakech',
    price: '1 850 MAD / nuit',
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

const STAY_FILTERS: { id: 'all' | 'villa' | 'apartment' | 'studio'; fr: string; en: string; icon: React.ReactNode }[] = [
  { id: 'all', fr: 'Tous les biens', en: 'All Stays', icon: <Home size={14} /> },
  { id: 'villa', fr: 'Villas', en: 'Villas', icon: <Sparkles size={14} /> },
  { id: 'apartment', fr: 'Appartements', en: 'Apartments', icon: <Building2 size={14} /> },
  { id: 'studio', fr: 'Chambres & Studios', en: 'Rooms & Studios', icon: <BedDouble size={14} /> },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  language,
  onChangeLanguage,
  onOpenAuth,
}) => {
  const fr = language === 'fr';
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

  const marqueeItems = fr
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
      title: fr ? 'Choisissez votre villa, appartement ou chambre' : 'Pick your villa, apartment, or room',
      desc: fr
        ? 'Parcourez la sélection MarrakechHost à Marrakech (Hivernage, Palmeraie, Guéliz, Médina) et envoyez votre demande de séjour en quelques secondes.'
        : 'Explore verified stays across Marrakech (Hivernage, Palmeraie, Guéliz, Medina) and send your booking request in seconds.',
    },
    {
      num: '02',
      title: fr ? 'Recevez votre contrat sécurisé MarrakechHost' : 'Receive your official MarrakechHost contract',
      desc: fr
        ? 'Une fois la réservation confirmée, vous recevez votre lien sécurisé par WhatsApp ou email avec les dates et le règlement intérieur.'
        : 'Once confirmed, you receive your secure link via WhatsApp or email with your stay dates and house rules.',
    },
    {
      num: '03',
      title: fr ? 'Vérifiez votre CIN / Passeport et signez' : 'Verify your ID & e-sign from your phone',
      desc: fr
        ? 'Acceptez le règlement intérieur, complétez la vérification d’identité protégée (Loi 09-08) et signez directement depuis votre téléphone.'
        : 'Accept the house rules, complete protected ID verification (Law 09-08), and e-sign straight from your phone.',
    },
    {
      num: '04',
      title: fr ? 'Accédez à l’adresse exacte & emménagez' : 'Get exact Google Maps access & check in',
      desc: fr
        ? 'Dès signature, votre contrat validé et la localisation Google Maps exacte de votre logement sont disponibles dans votre espace.'
        : 'As soon as you sign, your validated contract and exact Google Maps directions are ready for check-in.',
    },
  ];

  const formatStayPrice = (stay: PublicListing) => {
    if (stay.nightlyRateMad && stay.nightlyRateMad > 0) {
      return {
        amount: `${stay.nightlyRateMad.toLocaleString()} MAD`,
        unit: fr ? '/ nuit' : '/ night',
      };
    }
    return {
      amount: `${stay.baseRentMad.toLocaleString()} MAD`,
      unit: fr ? '/ mois' : '/ month',
    };
  };

  return (
    <div className="landing-page">
      {/* Floating Pill Navbar */}
      <header className="pill-nav-shell">
        <nav className="pill-navbar" aria-label={fr ? 'Navigation principale' : 'Primary navigation'}>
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
              {fr ? 'Villas & Apparts' : 'Stays'}
            </a>
            <a href="#journey" onClick={(e) => { e.preventDefault(); scrollTo('journey'); }}>
              {fr ? 'Votre Contrat' : 'How It Works'}
            </a>
            <a href="#faq" onClick={(e) => { e.preventDefault(); scrollTo('faq'); }}>
              FAQ
            </a>
          </div>

          <div className="pill-nav-actions">
            <button
              type="button"
              id="landing-lang-toggle"
              className="pill-lang-btn"
              onClick={() => onChangeLanguage(fr ? 'en' : 'fr')}
              title={fr ? 'Switch to English' : 'Passer en français'}
            >
              <Globe size={15} />
              <span>{fr ? 'FR Français' : 'EN English'}</span>
            </button>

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
              {fr ? 'Connexion' : 'Sign in'}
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
              <span>{fr ? 'Réserver' : 'Book now'}</span>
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
                  {fr ? 'MarrakechHost · Séjours à Marrakech' : 'MarrakechHost · Stays in Marrakech'}
                </span>
              </span>

              <h1 className="mk-hero-title">
                {fr ? (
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
                {fr
                  ? 'Réservez des villas, appartements et chambres sélectionnés à Marrakech (Hivernage, Palmeraie, Guéliz, Médina) et signez votre contrat numérique sécurisé en ligne en 2 minutes.'
                  : 'Book curated villas, apartments, and rooms across Marrakech (Hivernage, Palmeraie, Guéliz, Medina) and sign your secure digital stay contract online in 2 minutes.'}
              </p>

              <div className="hero-cta-row">
                <button
                  type="button"
                  id="hero-trial-btn"
                  className="btn-hero-primary"
                  onClick={() => scrollTo('stays')}
                >
                  <span>{fr ? 'Explorer les logements' : 'Browse Stays'}</span>
                  <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  className="btn-hero-secondary"
                  onClick={() => scrollTo('journey')}
                >
                  <FileCheck2 size={17} />
                  <span>{fr ? 'Comment ça marche' : 'How It Works'}</span>
                </button>
              </div>

              <div className="hero-trust-line">
                <ShieldCheck size={16} />
                <span>
                  {fr
                    ? 'Réservation directe sur MarrakechHost · Contrats numériques Loi 09-08 · Concierge WhatsApp'
                    : 'Direct booking on MarrakechHost · Law 09-08 digital contracts · WhatsApp concierge'}
                </span>
              </div>

              <div className="hero-stats-strip">
                <div>
                  <strong>{stays.length}</strong>
                  <span>{fr ? 'Logements vérifiés' : 'Curated Stays'}</span>
                </div>
                <div>
                  <strong>4</strong>
                  <span>{fr ? 'Quartiers clés' : 'Prime Districts'}</span>
                </div>
                <div>
                  <strong>2 min</strong>
                  <span>{fr ? 'Contrat & KYC' : 'Contract & KYC'}</span>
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
                <div style={{ textAlign: 'left' }}>
                  <strong>{fr ? 'Contrat prêt' : 'Contract ready'}</strong>
                  <small>{fr ? 'Vérifié & signé en ligne' : 'Verified & e-signed'}</small>
                </div>
              </button>

              <div className="hero-gallery-frame">
                {GALLERY_PHOTOS.map((item, idx) => (
                  <img
                    key={item.id}
                    src={item.src}
                    alt={`${fr ? item.titleFr : item.titleEn} — ${item.loc}`}
                    className={`gallery-slide ${idx === slideIdx ? 'active' : ''}`}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    fetchPriority={idx === 0 ? 'high' : 'low'}
                    decoding="async"
                  />
                ))}

                <div className="gallery-scrim" />

                <div className="gallery-top-bar">
                  <span className="gallery-photo-tag">
                    Marrakech · {slideIdx + 1} / {GALLERY_PHOTOS.length}
                  </span>
                  <div className="gallery-arrows">
                    <button
                      type="button"
                      aria-label={fr ? 'Photo précédente' : 'Previous photo'}
                      onClick={() =>
                        setSlideIdx(
                          (prev) => (prev - 1 + GALLERY_PHOTOS.length) % GALLERY_PHOTOS.length
                        )
                      }
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label={fr ? 'Photo suivante' : 'Next photo'}
                      onClick={() =>
                        setSlideIdx((prev) => (prev + 1) % GALLERY_PHOTOS.length)
                      }
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>

                <div className="gallery-bottom-bar">
                  <div className="gallery-caption">
                    <div className="gallery-title">
                      {fr ? currentPhoto.titleFr : currentPhoto.titleEn}
                    </div>
                    <div className="gallery-meta">
                      {currentPhoto.loc} · <strong>{currentPhoto.price}</strong>
                    </div>
                  </div>

                  <div className="gallery-dots" role="tablist" aria-label={fr ? 'Galerie photos' : 'Photo gallery'}>
                    {GALLERY_PHOTOS.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-label={fr ? item.titleFr : item.titleEn}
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
        <div className="mk-marquee-wrap" aria-hidden="true">
          <div className="mk-marquee-track">
            {[...marqueeItems, ...marqueeItems].map((item, idx) => (
              <span key={`${item}-${idx}`} className="mk-marquee-item">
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
                  {fr ? 'SÉLECTION MARRAKECHHOST · MARRAKECH' : 'MARRAKECHHOST COLLECTION · MARRAKECH'}
                </span>
                <h2>
                  {fr
                    ? 'Villas, appartements & chambres sélectionnés'
                    : 'Book curated villas, apartments & rooms directly'}
                </h2>
                <p>
                  {fr
                    ? 'Des logements vérifiés, propres et entretenus avec exigence pour vos séjours courte durée à Marrakech.'
                    : 'Handpicked residences verified by MarrakechHost — ready for short-stay bookings across Marrakech.'}
                </p>
              </div>
              <button
                type="button"
                className="btn-hero-secondary"
                onClick={() => openAuthModal('register')}
              >
                <span>{fr ? 'Créer un compte invité' : 'Create Guest Account'}</span>
                <ArrowRight size={15} />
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
                  <span>{fr ? sf.fr : sf.en}</span>
                </button>
              ))}
            </div>

            <div className="mk-exp-grid">
              {filteredStays.map((stay, idx) => {
                const imgSrc = resolvePropertyImage(stay.imageUrl) || stay.imageUrl;
                const price = formatStayPrice(stay);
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
                            ? fr ? 'Disponible' : 'Available'
                            : fr ? 'Sur demande' : 'On request'}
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
                          <Maximize2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                          {stay.surfaceSqm} m² · {stay.rooms} {fr ? 'pièces' : 'rooms'}
                        </span>
                        <span>
                          <Users size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                          {stay.maxGuests || 4} {fr ? 'pers.' : 'guests'}
                        </span>
                      </div>

                      <h3>{stay.name}</h3>
                      {stay.type === 'private_room' && (
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#FF385C', marginTop: -2, marginBottom: 2 }}>
                          {fr ? 'Chambre privée · Appartement partagé' : 'Private room · Shared apartment'}
                        </div>
                      )}
                      <p>
                        {(fr ? stay.summaryFr : stay.summaryEn) ||
                          stay.amenities.slice(0, 4).join(' · ')}
                      </p>

                      <div className="mk-exp-footer">
                        <div className="mk-price">
                          <strong>{price.amount}</strong>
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
                          <span>{fr ? 'Réserver' : 'Reserve'}</span>
                          <ArrowRight size={13} />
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
                  {fr ? 'SIMPLE, FLUIDE & SÉCURISÉ' : 'HOW STAYS & CONTRACTS WORK'}
                </span>
                <h2>
                  {fr
                    ? 'Votre contrat transmis directement dans votre espace MarrakechHost'
                    : 'Official contracts delivered straight to your portal'}
                </h2>
                <p>
                  {fr
                    ? 'Réservez votre villa, appartement ou chambre : l’équipe MarrakechHost vous transmet votre contrat prêt à vérifier et signer en ligne.'
                    : 'Reserve any villa, apartment, or room — MarrakechHost delivers your official contract ready to verify and e-sign from mobile.'}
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
                    <span className="mk-step-num">{step.num}</span>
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
                    {fr ? 'Aperçu du contrat reçu dans votre espace' : 'Sample contract inside your guest portal'}
                  </span>
                  <span className="mk-glass-chip light" style={{ background: '#ecfdf5', color: '#047857' }}>
                    <CheckCircle2 size={12} />
                    <span>{fr ? 'Émis via MarrakechHost' : 'Issued by MarrakechHost'}</span>
                  </span>
                </div>

                <div className="quittance-preview-mini" style={{ boxShadow: 'none', border: '1px solid rgba(20,17,15,0.08)' }}>
                  <div className="qpm-top">
                    <div>
                      <strong>{fr ? 'CONTRAT DE SÉJOUR / LOCATION' : 'STAY RENTAL AGREEMENT'}</strong>
                      <span>Villa Les Palmiers · Hivernage, Marrakech</span>
                    </div>
                    <span className="qpm-num">N° MKH-2026-019</span>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Plateforme' : 'Platform'}</span>
                    <strong>{PUBLIC_HOST.name}</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Document joint' : 'Attached file'}</span>
                    <strong style={{ color: '#FF385C' }}>
                      {fr ? 'Contrat PDF + règlement intérieur' : 'PDF Contract + House Rules'}
                    </strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Vérification invité' : 'Guest verification'}</span>
                    <strong style={{ color: '#047857' }}>
                      {fr ? 'CIN / Passeport sécurisé' : 'CIN / Passport upload'}
                    </strong>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed rgba(20,17,15,0.14)' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#6e635c', marginBottom: 4 }}>
                      {fr ? 'VOTRE SIGNATURE ÉLECTRONIQUE' : 'YOUR E-SIGNATURE FROM MOBILE'}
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
                    {fr ? 'Disponible dans « Mon contrat » dès connexion.' : 'Ready inside "My Contract" once you sign in.'}
                  </span>
                  <button
                    type="button"
                    className="btn-hero-primary"
                    style={{ padding: '10px 18px', fontSize: 13 }}
                    onClick={() => openAuthModal('register')}
                  >
                    <span>{fr ? 'Accéder au portail' : 'Create guest account'}</span>
                    <ArrowRight size={14} />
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
                  {fr ? 'QUESTIONS FRÉQUENTES · MARRAKECH' : 'FAQ · MARRAKECH'}
                </span>
                <h2>{fr ? 'Tout savoir avant votre séjour' : 'Questions before your stay'}</h2>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                {
                  q: fr
                    ? 'Quels types de logements sont disponibles à Marrakech ?'
                    : 'What types of stays are available in Marrakech?',
                  a: fr
                    ? 'MarrakechHost propose des villas avec piscine, appartements et chambres courte durée situés dans les quartiers les plus recherchés : Hivernage, Palmeraie, Guéliz et Médina.'
                    : 'MarrakechHost offers pool villas, apartments, and short-stay rooms across Hivernage, Palmeraie, Guéliz, and the Medina.',
                },
                {
                  q: fr
                    ? 'Comment se déroule la signature du contrat de séjour ?'
                    : 'How does signing the stay contract work?',
                  a: fr
                    ? 'Après confirmation de votre réservation, vous recevez un lien sécurisé pour consulter le contrat, accepter le règlement intérieur, vérifier votre pièce d’identité et signer électroniquement.'
                    : 'After confirmation, you receive a secure link to review the contract, accept house rules, verify your ID, and e-sign from your phone.',
                },
                {
                  q: fr
                    ? 'Mes données d’identité (CNIE / Passeport) sont-elles protégées ?'
                    : 'Is my ID (Passport / National ID) data protected?',
                  a: fr
                    ? 'Oui. La vérification KYC s’effectue de façon sécurisée conformément à la loi marocaine n° 09-08. Aucune photo brute de pièce d’identité ni selfie n’est stockée sur la base de données MarrakechHost.'
                    : 'Yes. KYC verification follows Moroccan Law 09-08 privacy standards. Zero raw ID document photos or selfies are stored on MarrakechHost servers.',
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
                <span>{fr ? 'Se connecter' : 'Connect'}</span>
                <ArrowRight size={20} />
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
              {fr
                ? 'Villas, appartements et chambres courte durée à Marrakech avec contrats numériques sécurisés.'
                : 'Short-stay villas, apartments, and rooms in Marrakech with secure digital contracts.'}
            </p>
          </div>

          <div className="footer-cols">
            <div>
              <h2 style={{ fontSize: 13.5, fontWeight: 800, margin: '0 0 10px' }}>
                {fr ? 'Explorer' : 'Explore'}
              </h2>
              <a href="#stays" onClick={(e) => { e.preventDefault(); scrollTo('stays'); }}>
                {fr ? 'Villas, Apparts & Chambres' : 'Villas, Apartments & Rooms'}
              </a>
              <a href="#journey" onClick={(e) => { e.preventDefault(); scrollTo('journey'); }}>
                {fr ? 'Contrats & Séjour' : 'How It Works'}
              </a>
              <a href="#faq" onClick={(e) => { e.preventDefault(); scrollTo('faq'); }}>
                FAQ
              </a>
            </div>
            <div>
              <h2 style={{ fontSize: 13.5, fontWeight: 800, margin: '0 0 10px' }}>
                {fr ? 'Conciergerie' : 'Concierge'}
              </h2>
              <a href="/login" onClick={(e) => { e.preventDefault(); openAuthModal('login'); }}>
                {fr ? 'Connexion invité' : 'Guest Sign in'}
              </a>
              <a href="/register" onClick={(e) => { e.preventDefault(); openAuthModal('register'); }}>
                {fr ? 'Créer un compte' : 'Register'}
              </a>
              <a
                href={`https://wa.me/${PUBLIC_HOST.phone.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <MessageCircle size={13} />
                {PUBLIC_HOST.phone}
              </a>
            </div>
          </div>
        </div>

        <div className="section-container footer-bottom">
          <span>© 2026 MarrakechHost · Marrakech. {fr ? 'Tous droits réservés.' : 'All rights reserved.'}</span>
          <span>Médina · Guéliz · Hivernage · Palmeraie</span>
        </div>
      </footer>

      {/* STAY DETAIL PREVIEW MODAL */}
      {selectedStay && (
        <div className="auth-modal-backdrop" onClick={() => setSelectedStay(null)}>
          <div
            className="mk-modal-card"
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
                style={{ top: 14, right: 14, background: 'rgba(20,17,15,0.72)', color: '#fff' }}
                onClick={() => setSelectedStay(null)}
                aria-label={fr ? 'Fermer' : 'Close'}
              >
                <X size={18} />
              </button>
              <div className="mk-exp-badges" style={{ top: 'auto', bottom: 14 }}>
                <span className="mk-glass-chip">
                  <MapPin size={12} />
                  <span>{selectedStay.neighborhood || selectedStay.city}</span>
                </span>
                <span className="mk-glass-chip light">
                  {selectedStay.surfaceSqm} m² · {selectedStay.rooms} {fr ? 'pièces' : 'rooms'}
                </span>
              </div>
            </div>

            <div className="mk-modal-body">
              <div style={{ fontSize: 12, fontWeight: 700, color: '#FF385C', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {fr
                  ? selectedStay.type === 'apartment'
                    ? 'Appartement'
                    : selectedStay.type === 'private_room'
                      ? 'Chambre privée · Appartement partagé'
                      : selectedStay.type === 'villa'
                        ? 'Villa'
                        : selectedStay.type === 'studio'
                          ? 'Chambre / Studio'
                          : selectedStay.type
                  : selectedStay.type === 'private_room'
                    ? 'Private room · Shared apartment'
                    : selectedStay.type}{' '}
                · {selectedStay.city}
              </div>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, letterSpacing: '-0.025em' }}>
                {selectedStay.name}
              </h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: '#5c524c' }}>
                {(fr ? selectedStay.summaryFr : selectedStay.summaryEn) ||
                  (fr
                    ? 'Disponible en réservation directe sur MarrakechHost. Votre contrat vous sera transmis directement dans votre espace client.'
                    : 'Available to book directly on MarrakechHost. Your official contract will be delivered straight to your guest portal.')}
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
                  <strong style={{ fontSize: 24 }}>{formatStayPrice(selectedStay).amount}</strong>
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
                  <span>{fr ? 'Réserver ce logement' : 'Reserve this stay'}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
