import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileCheck2,
  Flame,
  Globe,
  Home,
  MapPin,
  Maximize2,
  MessageCircle,
  Mountain,
  Music,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  UtensilsCrossed,
  Wind,
  X,
} from 'lucide-react';
import type {
  AuthConfig,
  AuthUser,
  ExperienceCategory,
  Language,
  MarrakechExperience,
  MarrakechRestaurant,
} from '../types';
import { MenzilLogo } from './MenzilLogo';
import { AuthCard } from './AuthCard';
import { MarrakechMapShowcase } from './MarrakechMapShowcase';
import {
  FALLBACK_EXPERIENCES,
  FALLBACK_RESTAURANTS,
} from '../data/marrakechSeed';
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
    fileLabel: 'photo 1',
    src: photo2,
    titleFr: 'Villa Les Palmiers · Piscine Chauffée',
    titleEn: 'Villa Les Palmiers · Heated Pool',
    loc: 'Hivernage, Marrakech',
    price: '3 200 MAD / nuit',
  },
  {
    id: 2,
    fileLabel: 'photo 2',
    src: photo1,
    titleFr: 'Villa Contemporaine Palmeraie',
    titleEn: 'Contemporary Palmeraie Villa',
    loc: 'Palmeraie, Marrakech',
    price: '4 100 MAD / nuit',
  },
  {
    id: 3,
    fileLabel: 'photo 3',
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Apartment',
    loc: 'Guéliz, Marrakech',
    price: '1 450 MAD / nuit',
  },
  {
    id: 4,
    fileLabel: 'photo 4',
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    loc: 'Médina, Marrakech',
    price: '1 050 MAD / nuit',
  },
  {
    id: 5,
    fileLabel: 'photo 5',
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
  onAuthenticated: (user: AuthUser) => void;
  authConfig?: AuthConfig | null;
  authError?: string | null;
  onClearAuthError?: () => void;
}

const STAY_FILTERS: { id: 'all' | 'villa' | 'apartment' | 'studio'; fr: string; en: string; icon: React.ReactNode }[] = [
  { id: 'all', fr: 'Tous les biens', en: 'All Stays', icon: <Home size={14} /> },
  { id: 'villa', fr: 'Villas', en: 'Villas', icon: <Sparkles size={14} /> },
  { id: 'apartment', fr: 'Appartements', en: 'Apartments', icon: <Building2 size={14} /> },
  { id: 'studio', fr: 'Lofts & Studios', en: 'Lofts & Studios', icon: <BedDouble size={14} /> },
];

const CATEGORY_META: {
  id: 'all' | ExperienceCategory;
  fr: string;
  en: string;
  icon: React.ReactNode;
}[] = [
  { id: 'all', fr: 'Tout', en: 'All', icon: <Compass size={14} /> },
  { id: 'desert', fr: 'Agafay & Désert', en: 'Agafay Desert', icon: <Flame size={14} /> },
  { id: 'air', fr: 'Montgolfière', en: 'Hot Air Balloon', icon: <Wind size={14} /> },
  { id: 'medina', fr: 'Médina & Souks', en: 'Medina & Souks', icon: <MapPin size={14} /> },
  { id: 'atlas', fr: 'Haut Atlas', en: 'Atlas Mountains', icon: <Mountain size={14} /> },
  { id: 'wellness', fr: 'Hammam & Spa', en: 'Hammam & Spa', icon: <Sparkles size={14} /> },
  { id: 'event', fr: 'Soirées & Events', en: 'Events & Rooftops', icon: <Music size={14} /> },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  language,
  onChangeLanguage,
  onAuthenticated,
  authConfig,
  authError,
  onClearAuthError,
}) => {
  const fr = language === 'fr';
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authModalOpen, setAuthModalOpen] = useState(Boolean(authError));

  // Live PostgreSQL data (personal stays, tours & events, restaurants — zero PII)
  const [stays, setStays] = useState<PublicListing[]>(PUBLIC_LISTINGS);
  const [experiences, setExperiences] = useState<MarrakechExperience[]>(FALLBACK_EXPERIENCES);
  const [restaurants, setRestaurants] = useState<MarrakechRestaurant[]>(FALLBACK_RESTAURANTS);

  const [stayFilter, setStayFilter] = useState<'all' | 'villa' | 'apartment' | 'studio'>('all');
  const [selectedStay, setSelectedStay] = useState<PublicListing | null>(null);
  const [expCategory, setExpCategory] = useState<'all' | ExperienceCategory>('all');
  const [selectedExp, setSelectedExp] = useState<MarrakechExperience | null>(null);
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
        if (Array.isArray(data.experiences) && data.experiences.length > 0) {
          setExperiences(
            data.experiences.map((item: MarrakechExperience, idx: number) => ({
              ...item,
              imageUrl:
                resolvePropertyImage(item.imageUrl) ||
                FALLBACK_EXPERIENCES[idx % FALLBACK_EXPERIENCES.length].imageUrl,
            }))
          );
        }
        if (Array.isArray(data.restaurants) && data.restaurants.length > 0) {
          setRestaurants(
            data.restaurants.map((item: MarrakechRestaurant, idx: number) => ({
              ...item,
              imageUrl:
                resolvePropertyImage(item.imageUrl) ||
                FALLBACK_RESTAURANTS[idx % FALLBACK_RESTAURANTS.length].imageUrl,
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
    () => (stayFilter === 'all' ? stays : stays.filter((s) => s.type === stayFilter)),
    [stays, stayFilter]
  );
  const filteredExperiences = useMemo(
    () =>
      expCategory === 'all'
        ? experiences
        : experiences.filter((e) => e.category === expCategory),
    [experiences, expCategory]
  );

  const openAuthModal = (mode: 'register' | 'login') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const marqueeItems = fr
    ? [
        'Mes Villas & Appartements à Marrakech',
        'Réservation Directe Sans Frais Plateforme',
        'Agafay Sunset & Dîner Berbère',
        'Montgolfière Palmeraie à l’Aube',
        'Soirées Rooftop Hivernage',
        'Localisations Restaurants Partagées',
        'Contrat Envoyé Directement Dans Votre Espace',
        'Conciergerie WhatsApp 7j/7',
      ]
    : [
        'Private Villas & Apartments in Marrakech',
        'Direct Booking With Your Host Fakhredine',
        'Agafay Desert Sunset Dinner',
        'Palmeraie Sunrise Hot Air Balloons',
        'Hivernage Rooftop DJ Events',
        'Secret Dining Pins Unlocked On Booking',
        'Contracts Sent Straight To Your Portal',
        'Personal WhatsApp Concierge 7/7',
      ];

  const journeySteps = [
    {
      num: '01',
      title: fr ? 'Choisissez votre villa, appartement ou tour' : 'Pick your villa, apartment or tour',
      desc: fr
        ? 'Parcourez mes biens disponibles à Marrakech (Hivernage, Palmeraie, Guéliz, Médina) et envoyez votre demande de séjour ou de visite.'
        : 'Browse my available stays in Marrakech (Hivernage, Palmeraie, Guéliz, Medina) and send a stay, viewing, or tour request in seconds.',
    },
    {
      num: '02',
      title: fr ? 'Je vous envoie votre contrat directement' : 'I send your contract straight to your portal',
      desc: fr
        ? 'Une fois votre demande confirmée, je prépare et envoie votre contrat (PDF ou conditions détaillées) directement dans votre espace client.'
        : 'Once confirmed, I prepare and send your personalized contract (attached PDF & stay terms) directly into your private account.',
    },
    {
      num: '03',
      title: fr ? 'Téléchargez, déposez votre CIN et signez' : 'Download, upload ID & e-sign from your phone',
      desc: fr
        ? 'Consultez votre contrat à tout moment, ajoutez votre CIN ou passeport en toute sécurité et signez directement depuis votre mobile.'
        : 'Review or print your contract anytime, securely upload your CIN/Passport, and sign directly inside your portal — no paperwork.',
    },
    {
      num: '04',
      title: fr ? 'Vivez Marrakech comme un initié' : 'Experience Marrakech like an insider',
      desc: fr
        ? 'Vos réservations débloquent automatiquement mes adresses restaurants secrètes avec lien Google Maps exact et vos excursions préférées.'
        : 'Your reservation unlocks my hidden restaurant map pins with exact Google Maps directions, plus priority access to curated tours & events.',
    },
  ];

  const expLeadPhoto =
    resolvePropertyImage(experiences[0]?.imageUrl) || FALLBACK_EXPERIENCES[0].imageUrl;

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
      {/* Floating Pill Navbar — High contrast, zero SaaS links */}
      <header className="pill-nav-shell">
        <nav className="pill-navbar" aria-label="Navigation principale">
          <button
            type="button"
            className="pill-nav-logo"
            onClick={() => scrollTo('hero')}
          >
            <MenzilLogo size="sm" />
          </button>

          <div className="pill-nav-links">
            <button type="button" onClick={() => scrollTo('stays')}>
              {fr ? 'Villas & Apparts' : 'Stays'}
            </button>
            <button type="button" onClick={() => scrollTo('experiences')}>
              {fr ? 'Tours & Events' : 'Tours & Events'}
            </button>
            <button type="button" onClick={() => scrollTo('dining')}>
              {fr ? 'Restaurants' : 'Dining Map'}
            </button>
            <button type="button" onClick={() => scrollTo('journey')}>
              {fr ? 'Votre Contrat' : 'How It Works'}
            </button>
            <button type="button" onClick={() => scrollTo('auth-section')}>
              {fr ? 'Réserver' : 'Reserve'}
            </button>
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

            <button
              type="button"
              id="nav-login-btn"
              className="pill-login-link"
              onClick={() => openAuthModal('login')}
            >
              {fr ? 'Connexion' : 'Sign in'}
            </button>

            <button
              type="button"
              id="nav-register-btn"
              className="pill-cta-btn"
              onClick={() => openAuthModal('register')}
            >
              <Sparkles size={14} />
              <span>{fr ? 'Réserver' : 'Book now'}</span>
            </button>
          </div>
        </nav>
      </header>

      {/* HERO SECTION — Personal Marrakech Stays, Tours, Dining & Guest Portal */}
      <section id="hero" className="landing-hero mk-landing-hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="mk-hero-eyebrow">
              <MapPin size={13} />
              <span>
                {fr ? 'Bnb With Fakhre · Marrakech' : 'Bnb With Fakhre · Marrakech'}
              </span>
            </span>

            <h1 className="mk-hero-title">
              {fr ? (
                <>
                  Mes Villas, <span className="mk-hero-highlight">Tours</span> &amp; Adresses Secrètes à Marrakech
                </>
              ) : (
                <>
                  My Villas, <span className="mk-hero-highlight">Tours</span> &amp; Hidden Dining in Marrakech
                </>
              )}
            </h1>

            <p className="hero-sub">
              {fr
                ? 'Réservez directement mes appartements et villas à Marrakech, vivez nos excursions privées (Agafay, montgolfière, soirées rooftop), recevez vos localisations restaurants et signez votre contrat en ligne — sans intermédiaire.'
                : 'Book my personal apartments and villas directly in Marrakech, reserve curated tours & rooftop events, unlock exact restaurant map pins, and receive your contract straight in your private portal.'}
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                id="hero-trial-btn"
                className="btn-hero-primary"
                onClick={() => scrollTo('stays')}
              >
                <span>{fr ? 'Voir mes appartements & villas' : 'Browse My Stays'}</span>
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="btn-hero-secondary"
                onClick={() => scrollTo('experiences')}
              >
                <PlayCircle size={17} />
                <span>{fr ? 'Explorer Tours & Events' : 'Explore Tours & Events'}</span>
              </button>
            </div>

            <div className="hero-trust-line">
              <ShieldCheck size={16} />
              <span>
                {fr
                  ? 'Réservation directe avec Fakhredine · Contrats envoyés dans votre espace · Concierge WhatsApp'
                  : 'Direct booking with Fakhredine · Personal contracts in your portal · WhatsApp concierge'}
              </span>
            </div>

            <div className="hero-stats-strip">
              <div>
                <strong>{stays.length}</strong>
                <span>{fr ? 'Villas & Apparts' : 'Private Stays'}</span>
              </div>
              <div>
                <strong>{experiences.length}+</strong>
                <span>{fr ? 'Tours & Events' : 'Tours & Events'}</span>
              </div>
              <div>
                <strong>{restaurants.length}</strong>
                <span>{fr ? 'Pins Restaurants' : 'Dining Pins'}</span>
              </div>
            </div>
          </div>

          {/* RIGHT SIDE — Auto-switching 5-photo gallery with orbiting animated preview cards */}
          <div
            className="hero-gallery-col mk-gallery-stage"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            <button
              type="button"
              className="mk-float-card mk-float-exp"
              onClick={() => scrollTo('experiences')}
            >
              <img src={expLeadPhoto} alt="Agafay Desert Sunset" />
              <div style={{ textAlign: 'left' }}>
                <strong>Agafay Sunset Dinner</strong>
                <small style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Star size={11} fill="#FF385C" color="#FF385C" />
                  4.9 · 650 MAD
                </small>
              </div>
            </button>

            <button
              type="button"
              className="mk-float-card mk-float-pin"
              onClick={() => scrollTo('dining')}
            >
              <span className="mk-float-icon coral">
                <UtensilsCrossed size={16} />
              </span>
              <div style={{ textAlign: 'left' }}>
                <strong>{fr ? 'Pin restaurant envoyé' : 'Dining pin unlocked'}</strong>
                <small>Dar Zellige · Google Maps</small>
              </div>
            </button>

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
                <small>{fr ? 'Envoyé par Fakhredine' : 'Sent by Fakhredine'}</small>
              </div>
            </button>

            <div className="hero-gallery-frame">
              {GALLERY_PHOTOS.map((item, idx) => (
                <img
                  key={item.id}
                  src={item.src}
                  alt={`${item.fileLabel} — ${fr ? item.titleFr : item.titleEn}`}
                  className={`gallery-slide ${idx === slideIdx ? 'active' : ''}`}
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
                    aria-label="Previous photo"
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
                    aria-label="Next photo"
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

                <div className="gallery-dots" role="tablist" aria-label="Galerie photos">
                  {GALLERY_PHOTOS.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-label={item.fileLabel}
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

      {/* MY APARTMENTS & VILLAS SHOWCASE (DIRECT RESERVATIONS) */}
      <section id="stays" className="mk-section-white">
        <div className="section-container">
          <div className="mk-section-head mk-reveal">
            <div>
              <span className="section-eyebrow">
                {fr ? 'MES BIENS DISPONIBLES · MARRAKECH' : 'MY PRIVATE COLLECTION · MARRAKECH'}
              </span>
              <h2>
                {fr
                  ? 'Réservez mes appartements & villas en direct'
                  : 'Book my personal apartments & villas directly'}
              </h2>
              <p>
                {fr
                  ? 'Des logements sélectionnés, entretenus personnellement et disponibles pour un séjour court, un bail longue durée ou une visite privée.'
                  : 'Handpicked homes hosted personally by me — available for short stays, longer rentals, or private viewings across Marrakech.'}
              </p>
            </div>
            <button
              type="button"
              className="btn-hero-secondary"
              onClick={() => openAuthModal('register')}
            >
              <span>{fr ? 'Créer mon compte invité' : 'Create Guest Account'}</span>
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

      {/* GETYOURGUIDE-STYLE TOURS & EVENTS IN MARRAKECH */}
      <section id="experiences" className="mk-section-sand">
        <div className="section-container">
          <div className="mk-section-head mk-reveal">
            <div>
              <span className="section-eyebrow">
                {fr ? 'EXPÉRIENCES & ÉVÉNEMENTS · MARRAKECH' : 'TOURS & EVENTS · MARRAKECH'}
              </span>
              <h2>
                {fr
                  ? 'Excursions & soirées réservables en un clic'
                  : 'Curated tours & events, GetYourGuide style'}
              </h2>
              <p>
                {fr
                  ? 'Désert d’Agafay, montgolfière à l’aube, souks secrets, Ourika, hammam royal et rooftops privés — directement reliés à votre réservation.'
                  : 'Agafay desert camps, sunrise balloons, private medina walks, Atlas valleys, hammam rituals, and weekend rooftop sessions — bookable straight inside your portal.'}
              </p>
            </div>
            <button
              type="button"
              className="btn-hero-secondary"
              onClick={() => openAuthModal('register')}
            >
              <span>{fr ? 'Ouvrir mon espace invité' : 'Open Guest Portal'}</span>
              <ArrowRight size={15} />
            </button>
          </div>

          <div className="mk-filter-bar mk-reveal mk-reveal-d1" role="tablist" aria-label="Experience categories">
            {CATEGORY_META.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={expCategory === cat.id}
                className={`mk-filter-pill ${expCategory === cat.id ? 'active' : ''}`}
                onClick={() => setExpCategory(cat.id)}
              >
                {cat.icon}
                <span>{fr ? cat.fr : cat.en}</span>
              </button>
            ))}
          </div>

          <div className="mk-exp-grid">
            {filteredExperiences.map((exp, idx) => {
              const imgSrc = resolvePropertyImage(exp.imageUrl) || exp.imageUrl;
              return (
                <article
                  key={exp.id}
                  className="mk-exp-card"
                  style={{ animationDelay: `${idx * 0.06}s` }}
                  onClick={() => setSelectedExp(exp)}
                >
                  <div className="mk-exp-media">
                    <img src={imgSrc} alt={fr ? exp.titleFr : exp.titleEn} loading="lazy" />
                    <div className="mk-exp-badges">
                      <span className="mk-glass-chip">
                        <Clock size={11} />
                        <span>{exp.durationLabel}</span>
                      </span>
                      <span className="mk-glass-chip light">
                        <MapPin size={11} color="#FF385C" />
                        <span>{exp.neighborhood}</span>
                      </span>
                    </div>
                  </div>

                  <div className="mk-exp-body">
                    <div className="mk-exp-meta">
                      <span className="mk-rating">
                        <Star size={13} fill="#FF385C" color="#FF385C" />
                        <span>{exp.rating.toFixed(1)}</span>
                        <span style={{ color: '#6e635c', fontWeight: 600 }}>
                          ({exp.reviewCount})
                        </span>
                      </span>
                      <span>
                        <Users size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        max {exp.maxGuests}
                      </span>
                    </div>

                    <h3>{fr ? exp.titleFr : exp.titleEn}</h3>
                    <p>{fr ? exp.summaryFr : exp.summaryEn}</p>

                    <div className="mk-exp-footer">
                      <div className="mk-price">
                        <span>{fr ? 'dès' : 'from'}</span>
                        <strong>{exp.priceMad.toLocaleString()} MAD</strong>
                      </div>
                      <button
                        type="button"
                        className="mk-book-mini"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedExp(exp);
                        }}
                      >
                        <span>{fr ? 'Réserver' : 'Book'}</span>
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

      {/* INTERACTIVE MARRAKECH DINING MAP & LOCATION SHARING */}
      <section id="dining" className="mk-dining-band">
        <div className="section-container">
          <div className="mk-section-head mk-reveal">
            <div>
              <span className="section-eyebrow" style={{ color: '#FF385C' }}>
                {fr ? 'MES ADRESSES SECRÈTES · MARRAKECH' : 'MY CURATED DINING MAP'}
              </span>
              <h2 style={{ color: '#f9f5ef' }}>
                {fr
                  ? 'Les meilleurs restaurants partagés avec mes invités'
                  : 'Exact restaurant pins shared when you book with me'}
              </h2>
              <p style={{ color: 'rgba(249,245,239,0.72)' }}>
                {fr
                  ? 'Rooftops face à la Koutoubia, tables confidentielles à Guéliz ou dîners dans Agafay : dès votre réservation, je vous débloque mes liens Google Maps exacts.'
                  : 'Koutoubia rooftops, Guéliz bistros, and hidden Agafay camps: reserve any stay or tour and unlock exact Google Maps directions sent directly from me.'}
              </p>
            </div>
          </div>

          <div className="mk-reveal mk-reveal-d1">
            <MarrakechMapShowcase
              restaurants={restaurants}
              language={language}
              hostPhone={PUBLIC_HOST.phone}
              onUnlockClick={() => openAuthModal('register')}
            />
          </div>
        </div>
      </section>

      {/* HOW IT WORKS — PERSONAL HOST-SENT CONTRACTS FLOW (NOT SAAS!) */}
      <section id="journey" className="mk-section-white">
        <div className="section-container">
          <div className="mk-section-head mk-reveal">
            <div>
              <span className="section-eyebrow">
                {fr ? 'SIMPLE, DIRECT & PERSONNALISÉ' : 'HOW YOUR STAY & CONTRACT WORK'}
              </span>
              <h2>
                {fr
                  ? 'Je vous envoie votre contrat directement dans votre espace'
                  : 'I handle your contract — you simply review & sign'}
              </h2>
              <p>
                {fr
                  ? 'Aucun abonnement, aucun logiciel complexe : vous réservez votre logement ou excursion, et je m’occupe personnellement de vous envoyer votre contrat prêt à signer.'
                  : 'No middlemen, no confusing tools: reserve your apartment, villa, or tour and I send your official contract straight to your portal to download and e-sign.'}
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
                    <h4>{step.title}</h4>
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
                  <span>{fr ? 'Envoyé par Fakhredine' : 'Sent by Fakhredine'}</span>
                </span>
              </div>

              <div className="quittance-preview-mini" style={{ boxShadow: 'none', border: '1px solid rgba(20,17,15,0.08)' }}>
                <div className="qpm-top">
                  <div>
                    <strong>{fr ? 'CONTRAT DE SÉJOUR / LOCATION' : 'VILLA RENTAL AGREEMENT'}</strong>
                    <span>Villa Les Palmiers · Hivernage, Marrakech</span>
                  </div>
                  <span className="qpm-num">N° BWF-2026-019</span>
                </div>
                <div className="qpm-row">
                  <span>{fr ? 'Hôte / Bailleur' : 'Host'}</span>
                  <strong>{PUBLIC_HOST.name}</strong>
                </div>
                <div className="qpm-row">
                  <span>{fr ? 'Document joint' : 'Attached file'}</span>
                  <strong style={{ color: '#FF385C' }}>
                    {fr ? 'Contrat PDF + conditions' : 'PDF Contract + Stay Terms'}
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
                  <span>{fr ? 'Accéder à mon espace' : 'Create guest account'}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* REGISTER & LOGIN SPLIT SECTION — Direct Guest Access */}
      <section id="auth-section" className="landing-auth-section">
        <div className="section-container">
          <div className="section-heading-center mk-reveal">
            <span className="section-eyebrow">
              {fr ? 'ESPACE INVITÉ PRIVÉ' : 'PRIVATE GUEST PORTAL'}
            </span>
            <h2>
              {fr
                ? 'Créez votre compte pour réserver & recevoir votre contrat'
                : 'Sign in or register to reserve stays, tours & get your contract'}
            </h2>
            <p>
              {fr
                ? 'Vos réservations, excursions, adresses restaurants débloquées et contrats signés au même endroit.'
                : 'Your stay bookings, Marrakech tours, unlocked dining pins, and host-sent contracts — all in one private portal.'}
            </p>
          </div>

          <AuthCard
            key={`inline-${authMode}`}
            language={language}
            initialMode={authMode}
            onModeChange={setAuthMode}
            onAuthenticated={onAuthenticated}
            embedded
            idPrefix="inline"
            authConfig={authConfig}
            externalError={authError}
          />
        </div>
      </section>

      {/* FOOTER — Personal Marrakech Brand, Zero Pricing/SaaS */}
      <footer id="about" className="landing-footer">
        <div className="section-container footer-inner">
          <div className="footer-brand">
            <MenzilLogo size="md" />
            <p>
              {fr
                ? 'Ma collection personnelle d’appartements, villas, excursions et adresses secrètes à Marrakech — réservation directe avec Fakhredine.'
                : 'My personal collection of Marrakech apartments, villas, curated tours, and dining spots — hosted directly by Fakhredine.'}
            </p>
          </div>

          <div className="footer-cols">
            <div>
              <h4>{fr ? 'Explorer' : 'Explore'}</h4>
              <button type="button" onClick={() => scrollTo('stays')}>
                {fr ? 'Villas & Appartements' : 'Stays & Villas'}
              </button>
              <button type="button" onClick={() => scrollTo('experiences')}>
                {fr ? 'Tours & Events' : 'Tours & Events'}
              </button>
              <button type="button" onClick={() => scrollTo('dining')}>
                {fr ? 'Carte Restaurants' : 'Dining Map'}
              </button>
              <button type="button" onClick={() => scrollTo('journey')}>
                {fr ? 'Contrats & Séjour' : 'How It Works'}
              </button>
            </div>
            <div>
              <h4>{fr ? 'Contact Direct' : 'Direct Host'}</h4>
              <button type="button" onClick={() => openAuthModal('login')}>
                {fr ? 'Connexion invité' : 'Guest Sign in'}
              </button>
              <button type="button" onClick={() => openAuthModal('register')}>
                {fr ? 'Créer un compte' : 'Register'}
              </button>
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
          <span>© 2026 Bnb With Fakhre · Marrakech. {fr ? 'Tous droits réservés.' : 'All rights reserved.'}</span>
          <span>Médina · Guéliz · Hivernage · Palmeraie · Agafay</span>
        </div>
      </footer>

      {/* STAY DETAIL PREVIEW MODAL */}
      {selectedStay && (
        <div className="auth-modal-backdrop" onClick={() => setSelectedStay(null)}>
          <div className="mk-modal-card" onClick={(e) => e.stopPropagation()}>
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
                {selectedStay.type} · {selectedStay.city}
              </div>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, letterSpacing: '-0.025em' }}>
                {selectedStay.name}
              </h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: '#5c524c' }}>
                {(fr ? selectedStay.summaryFr : selectedStay.summaryEn) ||
                  (fr
                    ? 'Disponible en réservation directe avec Fakhredine. Votre contrat vous sera envoyé directement dans votre espace client.'
                    : 'Available to book directly with Fakhredine. Your contract will be sent straight to your private guest portal.')}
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

      {/* EXPERIENCE DETAIL PREVIEW MODAL */}
      {selectedExp && (
        <div className="auth-modal-backdrop" onClick={() => setSelectedExp(null)}>
          <div className="mk-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mk-modal-hero">
              <img
                src={resolvePropertyImage(selectedExp.imageUrl) || selectedExp.imageUrl}
                alt={fr ? selectedExp.titleFr : selectedExp.titleEn}
              />
              <button
                type="button"
                className="auth-modal-close"
                style={{ top: 14, right: 14, background: 'rgba(20,17,15,0.72)', color: '#fff' }}
                onClick={() => setSelectedExp(null)}
                aria-label={fr ? 'Fermer' : 'Close'}
              >
                <X size={18} />
              </button>
              <div className="mk-exp-badges" style={{ top: 'auto', bottom: 14 }}>
                <span className="mk-glass-chip">
                  <Clock size={12} />
                  <span>{selectedExp.durationLabel}</span>
                </span>
                <span className="mk-glass-chip light">
                  <Star size={12} fill="#FF385C" color="#FF385C" />
                  <span>
                    {selectedExp.rating.toFixed(1)} ({selectedExp.reviewCount})
                  </span>
                </span>
              </div>
            </div>

            <div className="mk-modal-body">
              <div style={{ fontSize: 12, fontWeight: 700, color: '#FF385C', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {selectedExp.neighborhood}
              </div>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 800, letterSpacing: '-0.025em' }}>
                {fr ? selectedExp.titleFr : selectedExp.titleEn}
              </h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: '#5c524c' }}>
                {fr ? selectedExp.summaryFr : selectedExp.summaryEn}
              </p>

              <div className="mk-highlights-grid">
                {(fr ? selectedExp.highlightsFr : selectedExp.highlightsEn).map((h) => (
                  <div key={h} className="mk-highlight-item">
                    <CheckCircle2 size={15} color="#047857" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  flexWrap: 'wrap',
                  padding: '12px 14px',
                  borderRadius: 14,
                  background: '#faf7f2',
                  fontSize: 13,
                  color: '#4a423d',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <MapPin size={14} color="#FF385C" />
                  {selectedExp.meetingPoint}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={14} color="#FF385C" />
                  {selectedExp.availableTimes.join(' · ')}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 6, flexWrap: 'wrap' }}>
                <div className="mk-price">
                  <strong style={{ fontSize: 24 }}>{selectedExp.priceMad.toLocaleString()} MAD</strong>
                  <span>/ {fr ? 'personne' : 'guest'}</span>
                </div>
                <button
                  type="button"
                  className="btn-hero-primary"
                  onClick={() => {
                    setSelectedExp(null);
                    openAuthModal('register');
                  }}
                >
                  <span>{fr ? 'Réserver cette expérience' : 'Reserve this tour'}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AUTH MODAL */}
      {authModalOpen && (
        <div
          className="auth-modal-backdrop"
          onClick={() => {
            setAuthModalOpen(false);
            onClearAuthError?.();
          }}
        >
          <div className="auth-modal-shell" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="auth-modal-close"
              onClick={() => {
                setAuthModalOpen(false);
                onClearAuthError?.();
              }}
              aria-label={fr ? 'Fermer' : 'Close'}
            >
              <X size={18} />
            </button>
            <AuthCard
              key={`modal-${authMode}`}
              language={language}
              initialMode={authMode}
              onModeChange={setAuthMode}
              onAuthenticated={(user) => {
                setAuthModalOpen(false);
                onClearAuthError?.();
                onAuthenticated(user);
              }}
              onBack={() => {
                setAuthModalOpen(false);
                onClearAuthError?.();
              }}
              idPrefix="modal"
              authConfig={authConfig}
              externalError={authError}
            />
          </div>
        </div>
      )}
    </div>
  );
};
