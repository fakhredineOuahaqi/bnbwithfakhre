import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileCheck2,
  Flame,
  Globe,
  MapPin,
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
    rent: '26 000 MAD / mois',
  },
  {
    id: 2,
    fileLabel: 'photo 2',
    src: photo1,
    titleFr: 'Villa Contemporaine avec Jardin',
    titleEn: 'Contemporary Garden Pool Villa',
    loc: 'Palmeraie, Marrakech',
    rent: '32 000 MAD / mois',
  },
  {
    id: 3,
    fileLabel: 'photo 3',
    src: photo3,
    titleFr: 'Appartement Guéliz Prestige',
    titleEn: 'Guéliz Signature Residence',
    loc: 'Guéliz, Marrakech',
    rent: '14 500 MAD / mois',
  },
  {
    id: 4,
    fileLabel: 'photo 4',
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse Ensoleillée',
    titleEn: 'Modern Sunlit Terrace Loft',
    loc: 'Médina, Marrakech',
    rent: '11 800 MAD / mois',
  },
  {
    id: 5,
    fileLabel: 'photo 5',
    src: photo5,
    titleFr: 'Bureau Privé Avenue Mohammed VI',
    titleEn: 'Executive Suite · Mohammed VI',
    loc: 'Hivernage, Marrakech',
    rent: '13 500 MAD / mois',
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

  // Live PostgreSQL Marrakech discover catalog (zero auth required, graceful instant fallback)
  const [experiences, setExperiences] = useState<MarrakechExperience[]>(FALLBACK_EXPERIENCES);
  const [restaurants, setRestaurants] = useState<MarrakechRestaurant[]>(FALLBACK_RESTAURANTS);
  const [expCategory, setExpCategory] = useState<'all' | ExperienceCategory>('all');
  const [selectedExp, setSelectedExp] = useState<MarrakechExperience | null>(null);
  const [lifecycleStep, setLifecycleStep] = useState<0 | 1 | 2 | 3>(0);
  const [docPreview, setDocPreview] = useState<'lease' | 'receipt'>('lease');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/client/hub?scope=discover')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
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

  // Scroll-reveal observer for smooth entrance animations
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
      { threshold: 0.14 }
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
        'Agafay Sunset & Dîner Berbère',
        'Montgolfière Palmeraie',
        'Visite Privée Médina & Souks',
        'Vallée de l’Ourika · Haut Atlas',
        'Soirées Rooftop Hivernage',
        'Localisations Restaurants Partagées',
        'Contrats & Signature Mobile CIN',
        'Quittances de Loyer Automatiques',
      ]
    : [
        'Agafay Desert Sunset Dinner',
        'Palmeraie Hot Air Balloons',
        'Private Medina & Souks Tours',
        'Ourika Valley · High Atlas',
        'Hivernage Rooftop DJ Events',
        'Curated Dining Map Pins',
        'Digital Leases & CIN e-Signature',
        'Automated Moroccan Rent Receipts',
      ];

  const lifecycleSteps = [
    {
      num: '01',
      title: fr ? 'Réservation & Bail Digital' : 'Instant Booking & Digital Lease',
      desc: fr
        ? 'Centralisez chaque séjour, location longue durée ou visite avec loyer hors charges, charges de syndic et caution dans PostgreSQL.'
        : 'Manage short stays, long-term rentals, viewings, base rent, syndic fees, and deposits inside one PostgreSQL workspace.',
    },
    {
      num: '02',
      title: fr ? 'Onboarding WhatsApp & Signature CIN' : 'WhatsApp Onboarding & e-Signature',
      desc: fr
        ? 'Envoyez un lien unique sécurisé. Le client dépose sa CIN/Passeport et signe son contrat sur son téléphone en 2 minutes.'
        : 'Share a single-use encrypted mobile link. Guests upload CIN/Passport and sign their contract from their phone in 2 minutes.',
    },
    {
      num: '03',
      title: fr ? 'Pins Restaurants & Concierge Marrakech' : 'Restaurant Pins & Local Concierge',
      desc: fr
        ? 'Partagez en 1 clic la localisation Google Maps de vos rooftops et tables secrètes dès que la réservation est confirmée.'
        : 'Unlock secret rooftops and send exact Google Maps restaurant pins straight to your guest’s inbox or WhatsApp in 1 click.',
    },
    {
      num: '04',
      title: fr ? 'Tours, Events & Quittances Automatiques' : 'Tours, Events & Auto Receipts',
      desc: fr
        ? 'Proposez Agafay, montgolfière, hammam et soirées façon GetYourGuide, tout en éditant vos quittances et dépenses automatiquement.'
        : 'Sell Agafay trips, balloon rides, hammams, and rooftop events like GetYourGuide while generating official rent receipts automatically.',
    },
  ];

  const plans = [
    {
      name: fr ? 'Propriétaire / Hôte' : 'Host / Owner',
      price: '0 MAD',
      period: fr ? '14 jours d’essai gratuit' : '14-day free trial',
      desc: fr
        ? 'Idéal pour lancer vos locations, vos quittances et partager vos adresses à Marrakech.'
        : 'Perfect to organize Marrakech rentals, receipts, and curated dining pins.',
      items: fr
        ? ['Jusqu’à 3 biens actifs', 'Quittances de loyer illimitées', 'Carte restaurants à partager', 'Support WhatsApp direct']
        : ['Up to 3 active units', 'Unlimited rent receipts', 'Shareable dining pin map', 'Direct WhatsApp concierge'],
      featured: false,
    },
    {
      name: fr ? 'Marrakech Pro' : 'Marrakech Pro',
      price: '199 MAD',
      period: fr ? '/ mois' : '/ month',
      desc: fr
        ? 'Tout-en-un pour bailleurs, conciergeries et hôtes multi-biens avec Tours & Events.'
        : 'All-in-one OS for landlords, riads, and boutique hosts selling tours & events.',
      items: fr
        ? ['Biens, contrats & baux illimités', 'Onboarding CIN + e-signature mobile', 'Catalogue Tours & Events (type GetYourGuide)', 'Pins VIP débloqués après réservation', 'Multi-devises MAD / EUR / USD / GBP']
        : ['Unlimited units & digital contracts', 'Mobile CIN + e-signature onboarding', 'GetYourGuide-style Tours & Events catalog', 'VIP restaurant pins unlocked on booking', 'MAD / EUR / USD / GBP live display'],
      featured: true,
    },
    {
      name: fr ? 'Agence & Conciergerie' : 'Agency & Concierge',
      price: '490 MAD',
      period: fr ? '/ mois' : '/ month',
      desc: fr
        ? 'Conçu pour les gestionnaires de villas, agences et organisateurs d’expériences.'
        : 'Built for villa operators, agencies, and full-scale experience organizers.',
      items: fr
        ? ['Portefeuilles multi-propriétaires', 'Gestion réservations tours & événements', 'Maintenance auto-synchronisée au NOI', 'Accompagnement déploiement Marrakech']
        : ['Multi-owner portfolios', 'Full tour & event booking management', 'Maintenance auto-synced to NOI', 'Dedicated Marrakech setup support'],
      featured: false,
    },
  ];

  const expLeadPhoto =
    resolvePropertyImage(experiences[0]?.imageUrl) || FALLBACK_EXPERIENCES[0].imageUrl;

  return (
    <div className="landing-page">
      {/* Floating Pill Navbar — 50% rounded pill sides with margin on all sides */}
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
            <button type="button" onClick={() => scrollTo('hero')}>
              {fr ? 'Séjours' : 'Stays'}
            </button>
            <button type="button" onClick={() => scrollTo('experiences')}>
              {fr ? 'Tours & Events' : 'Tours & Events'}
            </button>
            <button type="button" onClick={() => scrollTo('dining')}>
              {fr ? 'Restaurants' : 'Dining Map'}
            </button>
            <button type="button" onClick={() => scrollTo('contracts')}>
              {fr ? 'Contrats' : 'Contracts'}
            </button>
            <button type="button" onClick={() => scrollTo('pricing')}>
              {fr ? 'Tarifs' : 'Pricing'}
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
              <span>{fr ? 'Démarrer' : 'Get started'}</span>
            </button>
          </div>
        </nav>
      </header>

      {/* HERO SECTION — Marrakech Stays + Tours + Dining + Contracts with Floating Animated Chips */}
      <section id="hero" className="landing-hero mk-landing-hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <span className="mk-hero-eyebrow">
              <MapPin size={13} />
              <span>
                {fr ? 'Marrakech · Stays · Experiences · Dining · Contrats' : 'Marrakech · Stays · Experiences · Dining · Contracts'}
              </span>
            </span>

            <h1 className="mk-hero-title">
              {fr ? (
                <>
                  Séjours, <span className="mk-hero-highlight">Tours</span>, Restaurants &amp; Contrats à Marrakech
                </>
              ) : (
                <>
                  Marrakech Stays, <span className="mk-hero-highlight">Tours</span>, Dining &amp; Contracts
                </>
              )}
            </h1>

            <p className="hero-sub">
              {fr
                ? 'La première plateforme tout-en-un pensée à Marrakech : réservez des villas, vendez vos excursions (Agafay, montgolfière, soirées), partagez vos adresses restaurants en 1 clic et signez chaque bail ou quittance en ligne.'
                : 'The all-in-one Marrakech hospitality OS: book villas, sell curated tours & rooftop events like GetYourGuide, share secret restaurant pins with confirmed guests, and manage every contract effortlessly.'}
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                id="hero-trial-btn"
                className="btn-hero-primary"
                onClick={() => openAuthModal('register')}
              >
                <span>{fr ? 'Créer un compte gratuit' : 'Start Free Account'}</span>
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
                  ? 'Base PostgreSQL sécurisée · MAD / EUR / USD / GBP · Signature CIN'
                  : 'Secured PostgreSQL Backend · MAD / EUR / USD / GBP · e-Signed Leases'}
              </span>
            </div>

            <div className="hero-stats-strip">
              <div>
                <strong>{experiences.length}+</strong>
                <span>{fr ? 'Tours & Events' : 'Curated Tours'}</span>
              </div>
              <div>
                <strong>{restaurants.length}</strong>
                <span>{fr ? 'Pins Restaurants' : 'Dining Map Pins'}</span>
              </div>
              <div>
                <strong>2 min</strong>
                <span>{fr ? 'Bail signé en ligne' : 'Digital Contract'}</span>
              </div>
            </div>
          </div>

          {/* RIGHT SIDE — Auto-switching 5-photo gallery with orbiting animated cards */}
          <div
            className="hero-gallery-col mk-gallery-stage"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            {/* Floating Experience Preview */}
            <button
              type="button"
              className="mk-float-card mk-float-exp"
              onClick={() => scrollTo('experiences')}
            >
              <img src={expLeadPhoto} alt="Agafay Desert Sunset" />
              <div style={{ textAlign: 'left' }}>
                <strong>{fr ? 'Agafay Sunset Dinner' : 'Agafay Sunset Dinner'}</strong>
                <small style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Star size={11} fill="#FF385C" color="#FF385C" />
                  4.9 · 650 MAD
                </small>
              </div>
            </button>

            {/* Floating Restaurant Pin Preview */}
            <button
              type="button"
              className="mk-float-card mk-float-pin"
              onClick={() => scrollTo('dining')}
            >
              <span className="mk-float-icon coral">
                <UtensilsCrossed size={16} />
              </span>
              <div style={{ textAlign: 'left' }}>
                <strong>{fr ? 'Pin restaurant partagé' : 'Dining pin unlocked'}</strong>
                <small>Dar Zellige · Google Maps</small>
              </div>
            </button>

            {/* Floating Contract Signed Chip */}
            <button
              type="button"
              className="mk-float-card mk-float-contract"
              onClick={() => scrollTo('contracts')}
            >
              <span className="mk-float-icon emerald">
                <FileCheck2 size={16} />
              </span>
              <div style={{ textAlign: 'left' }}>
                <strong>{fr ? 'Contrat signé' : 'Lease e-signed'}</strong>
                <small>{fr ? 'CIN vérifiée · PDF prêt' : 'ID verified · PDF ready'}</small>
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
                    {currentPhoto.loc} · <strong>{currentPhoto.rent}</strong>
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
                  : 'Agafay desert camps, sunrise balloons, private medina walks, Atlas valleys, hammam rituals, and weekend rooftop sessions — bookable straight inside Menzil.'}
              </p>
            </div>
            <button
              type="button"
              className="btn-hero-secondary"
              onClick={() => openAuthModal('register')}
            >
              <span>{fr ? 'Voir mon espace voyageur' : 'Open Guest Portal'}</span>
              <ArrowRight size={15} />
            </button>
          </div>

          {/* Animated Category Filter Pills */}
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

          {/* Experience Card Grid */}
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
                {fr ? 'CARTE SECRÈTE & LOCALISATIONS PARTAGÉES' : 'RESTAURANT PIN SHARING'}
              </span>
              <h2 style={{ color: '#f9f5ef' }}>
                {fr
                  ? 'Partagez vos meilleures tables à chaque invité'
                  : 'Drop exact restaurant pins for your guests'}
              </h2>
              <p style={{ color: 'rgba(249,245,239,0.72)' }}>
                {fr
                  ? 'Rooftops face à la Koutoubia, adresses secrètes à Guéliz ou dîners dans Agafay : envoyez le lien Google Maps exact dès que la réservation est validée.'
                  : 'Koutoubia rooftops, Guéliz bistros, and hidden Agafay camps: share verified Google Maps pins directly into your guest’s inbox or unlock VIP spots automatically upon booking.'}
              </p>
            </div>
          </div>

          <div className="mk-reveal mk-reveal-d1">
            <MarrakechMapShowcase
              restaurants={restaurants}
              language={language}
              onUnlockClick={() => openAuthModal('register')}
            />
          </div>
        </div>
      </section>

      {/* CONTRACTS, ONBOARDING & FULL LIFECYCLE */}
      <section id="contracts" className="mk-section-white">
        <div className="section-container">
          <div className="mk-section-head mk-reveal">
            <div>
              <span className="section-eyebrow">
                {fr ? 'CONTRATS, QUITTANCES & TOUT LE RESTE' : 'CONTRACTS & OPERATIONS OS'}
              </span>
              <h2>
                {fr
                  ? 'De la réservation au bail signé, sans paperasse'
                  : 'Every contract, receipt & guest detail in one place'}
              </h2>
              <p>
                {fr
                  ? 'Gardez le contrôle total sur vos baux résidentiels et commerciaux, dépôts CIN, quittances mensuelles, dépenses et maintenance depuis Marrakech.'
                  : 'Run residential and commercial leases, mobile CIN onboarding, rent receipts, maintenance costs, and guest concierging from one unified PostgreSQL workspace.'}
              </p>
            </div>
          </div>

          <div className="mk-lifecycle-grid mk-reveal mk-reveal-d1">
            <div className="mk-step-list">
              {lifecycleSteps.map((step, idx) => (
                <button
                  key={step.num}
                  type="button"
                  className={`mk-step-item ${lifecycleStep === idx ? 'active' : ''}`}
                  onClick={() => {
                    setLifecycleStep(idx as 0 | 1 | 2 | 3);
                    if (idx === 3) setDocPreview('receipt');
                    else if (idx === 1) setDocPreview('lease');
                  }}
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div className="mk-doc-tabs">
                  <button
                    type="button"
                    className={docPreview === 'lease' ? 'active' : ''}
                    onClick={() => setDocPreview('lease')}
                  >
                    {fr ? 'Bail Digital + CIN' : 'Digital Lease + ID'}
                  </button>
                  <button
                    type="button"
                    className={docPreview === 'receipt' ? 'active' : ''}
                    onClick={() => setDocPreview('receipt')}
                  >
                    {fr ? 'Quittance de Loyer' : 'Rent Receipt'}
                  </button>
                </div>
                <span className="mk-glass-chip light" style={{ background: '#ecfdf5', color: '#047857' }}>
                  <CheckCircle2 size={12} />
                  <span>PostgreSQL · Verified</span>
                </span>
              </div>

              {docPreview === 'lease' ? (
                <div className="quittance-preview-mini" style={{ boxShadow: 'none', border: '1px solid rgba(20,17,15,0.08)' }}>
                  <div className="qpm-top">
                    <div>
                      <strong>{fr ? 'CONTRAT DE LOCATION' : 'DIGITAL LEASE AGREEMENT'}</strong>
                      <span>Villa Les Palmiers · Hivernage, Marrakech</span>
                    </div>
                    <span className="qpm-num">N° MRK-2026-084</span>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Loyer mensuel HC' : 'Monthly base rent'}</span>
                    <strong>26 000 MAD</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Charges de syndic' : 'Syndic fees'}</span>
                    <strong>1 500 MAD</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Caution / Dépôt' : 'Security deposit'}</span>
                    <strong>52 000 MAD</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Pièce d’identité' : 'Guest / Tenant ID'}</span>
                    <strong style={{ color: '#047857' }}>
                      {fr ? 'CIN déposée (non-SVG validé)' : 'CIN uploaded & verified'}
                    </strong>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed rgba(20,17,15,0.14)' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#6e635c', marginBottom: 4 }}>
                      {fr ? 'SIGNATURE ÉLECTRONIQUE DU LOCATAIRE' : 'E-SIGNATURE CAPTURED ON MOBILE'}
                    </div>
                    <svg key={`sig-${lifecycleStep}-${docPreview}`} width="220" height="46" viewBox="0 0 220 46" aria-hidden="true">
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
              ) : (
                <div className="quittance-preview-mini" style={{ boxShadow: 'none', border: '1px solid rgba(20,17,15,0.08)' }}>
                  <div className="qpm-top">
                    <div>
                      <strong>QUITTANCE DE LOYER</strong>
                      <span>Décembre 2026 · Marrakech</span>
                    </div>
                    <span className="qpm-num">N° QL-202612-1071</span>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Loyer hors charges' : 'Base rent'}</span>
                    <strong>14 500 MAD</strong>
                  </div>
                  <div className="qpm-row">
                    <span>{fr ? 'Charges de syndic' : 'Syndic fees'}</span>
                    <strong>850 MAD</strong>
                  </div>
                  <div className="qpm-row total">
                    <span>{fr ? 'Total acquitté' : 'Total paid'}</span>
                    <strong>15 350 MAD</strong>
                  </div>
                  <div className="qpm-badge">
                    <CheckCircle2 size={14} />
                    <span>{fr ? 'Virement vérifié · PDF prêt' : 'Transfer verified · Print-ready'}</span>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <span style={{ fontSize: 12.5, color: '#6e635c', fontWeight: 600 }}>
                  {fr ? 'Synchronisé automatiquement avec le hub Marrakech.' : 'Auto-synced with your Marrakech Client Hub.'}
                </span>
                <button
                  type="button"
                  className="btn-hero-primary"
                  style={{ padding: '10px 18px', fontSize: 13 }}
                  onClick={() => openAuthModal('register')}
                >
                  <span>{fr ? 'Créer mon premier contrat' : 'Start managing contracts'}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* REGISTER & LOGIN SPLIT SECTION — Live PostgreSQL Auth */}
      <section id="auth-section" className="landing-auth-section">
        <div className="section-container">
          <div className="section-heading-center mk-reveal">
            <span className="section-eyebrow">
              {fr ? 'ACCÈS SÉCURISÉ · BASE DE DONNÉES EN DIRECT' : 'SECURE ACCESS · LIVE DATABASE'}
            </span>
            <h2>
              {fr
                ? 'Rejoignez Menzil Marrakech en moins de 2 minutes'
                : 'Join Menzil Marrakech in under 2 minutes'}
            </h2>
            <p>
              {fr
                ? 'Réservez des excursions, débloquez les pins restaurants ou pilotez vos contrats — protégé par PostgreSQL.'
                : 'Book tours, unlock secret dining pins, or manage every lease — secured with PostgreSQL.'}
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

      {/* PRICING */}
      <section id="pricing" className="landing-section">
        <div className="section-container">
          <div className="section-heading-center mk-reveal">
            <span className="section-eyebrow">{fr ? 'TARIFS' : 'PRICING'}</span>
            <h2>
              {fr
                ? 'Une tarification simple pour grandir étape par étape'
                : 'Simple pricing built to scale with you'}
            </h2>
            <p>
              {fr
                ? 'Démarrez gratuitement pendant 14 jours à Marrakech. Sans engagement.'
                : 'Start free for 14 days in Marrakech. Upgrade as your portfolio grows.'}
            </p>
          </div>

          <div className="landing-pricing-grid">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={`landing-price-card mk-reveal ${plan.featured ? 'featured' : ''}`}
              >
                {plan.featured && (
                  <span className="price-popular-badge">
                    {fr ? 'Le plus populaire' : 'Most popular'}
                  </span>
                )}
                <h3>{plan.name}</h3>
                <div className="price-amount">
                  <strong>{plan.price}</strong>
                  <span>{plan.period}</span>
                </div>
                <p>{plan.desc}</p>
                <ul>
                  {plan.items.map((item) => (
                    <li key={item}>
                      <CheckCircle2 size={15} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={plan.featured ? 'btn-hero-primary full' : 'btn-hero-secondary full'}
                  onClick={() => openAuthModal('register')}
                >
                  <span>{fr ? 'Démarrer' : 'Get started'}</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer id="about" className="landing-footer">
        <div className="section-container footer-inner">
          <div className="footer-brand">
            <MenzilLogo size="md" />
            <p>
              {fr
                ? 'Votre plateforme immobilière, excursions, adresses secrètes et contrats numériques basée à Marrakech.'
                : 'Your Marrakech platform for stays, curated tours & events, restaurant map pins, and digital contracts.'}
            </p>
          </div>

          <div className="footer-cols">
            <div>
              <h4>{fr ? 'Découvrir' : 'Explore'}</h4>
              <button type="button" onClick={() => scrollTo('experiences')}>
                {fr ? 'Tours & Events' : 'Tours & Events'}
              </button>
              <button type="button" onClick={() => scrollTo('dining')}>
                {fr ? 'Carte Restaurants' : 'Dining Map'}
              </button>
              <button type="button" onClick={() => scrollTo('contracts')}>
                {fr ? 'Contrats & Quittances' : 'Contracts & Receipts'}
              </button>
            </div>
            <div>
              <h4>{fr ? 'Compte' : 'Account'}</h4>
              <button type="button" onClick={() => openAuthModal('login')}>
                {fr ? 'Connexion' : 'Sign in'}
              </button>
              <button type="button" onClick={() => openAuthModal('register')}>
                {fr ? 'Créer un compte' : 'Register'}
              </button>
              <a
                href="https://wa.me/212661428815"
                target="_blank"
                rel="noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <MessageCircle size={13} />
                WhatsApp Marrakech
              </a>
            </div>
          </div>
        </div>

        <div className="section-container footer-bottom">
          <span>© 2026 Menzil Marrakech. {fr ? 'Tous droits réservés.' : 'All rights reserved.'}</span>
          <span>Médina · Guéliz · Hivernage · Palmeraie · Agafay</span>
        </div>
      </footer>

      {/* EXPERIENCE DETAIL PREVIEW MODAL */}
      {selectedExp && (
        <div
          className="auth-modal-backdrop"
          onClick={() => setSelectedExp(null)}
        >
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
                  <span>{fr ? 'Créer un compte pour réserver' : 'Sign up to reserve'}</span>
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
