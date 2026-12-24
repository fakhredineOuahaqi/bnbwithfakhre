import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileCheck2,
  Globe,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { AuthConfig, AuthUser, Language } from '../types';
import { MenzilLogo } from './MenzilLogo';
import { AuthCard } from './AuthCard';

// 5 curated architectural gallery photos named photo1 .. photo5
import photo1 from '../assets/gallery/photo1.jpg?inline';
import photo2 from '../assets/gallery/photo2.jpg?inline';
import photo3 from '../assets/gallery/photo3.jpg?inline';
import photo4 from '../assets/gallery/photo4.jpg?inline';
import photo5 from '../assets/gallery/photo5.jpg?inline';

const GALLERY_PHOTOS = [
  {
    id: 1,
    fileLabel: 'photo 1',
    src: photo1,
    titleFr: 'Villa Contemporaine avec Piscine',
    titleEn: 'Contemporary Pool Villa',
    loc: 'Californie, Casablanca',
    rent: '32 000 MAD / mois',
  },
  {
    id: 2,
    fileLabel: 'photo 2',
    src: photo2,
    titleFr: 'Villa Les Palmiers',
    titleEn: 'Les Palmiers Luxury Villa',
    loc: 'Hivernage, Marrakech',
    rent: '26 000 MAD / mois',
  },
  {
    id: 3,
    fileLabel: 'photo 3',
    src: photo3,
    titleFr: 'Appartement Anfa Supérieur',
    titleEn: 'Anfa Supérieur Residence',
    loc: 'Anfa, Casablanca',
    rent: '14 500 MAD / mois',
  },
  {
    id: 4,
    fileLabel: 'photo 4',
    src: photo4,
    titleFr: 'Loft Moderne & Terrasse',
    titleEn: 'Modern Sunlit Living Loft',
    loc: 'Malabata, Tanger',
    rent: '11 800 MAD / mois',
  },
  {
    id: 5,
    fileLabel: 'photo 5',
    src: photo5,
    titleFr: 'Bureau Agdal Prestige',
    titleEn: 'Agdal Executive Office',
    loc: 'Agdal, Rabat',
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

  // Automatic 5-second gallery rotation: photo 1 -> 2 -> 3 -> 4 -> 5
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % GALLERY_PHOTOS.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const currentPhoto = GALLERY_PHOTOS[slideIdx];

  const openAuthModal = (mode: 'register' | 'login') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const features = [
    {
      icon: <Building2 size={20} />,
      title: fr ? 'Patrimoine unifié' : 'Unified Portfolio',
      desc: fr
        ? 'Appartements, villas, studios, bureaux, locaux commerciaux et entrepôts avec charges de syndic et cautions.'
        : 'Apartments, villas, studios, offices, shops, and warehouses with syndic fees and security deposits.',
    },
    {
      icon: <CreditCard size={20} />,
      title: fr ? 'Santé financière réelle' : 'Real Financial Health',
      desc: fr
        ? 'Distinguez loyers attendus et encaissés, suivez votre taux de recouvrement et votre revenu net (NOI).'
        : 'Compare expected vs. collected rent, track collection rates, expenses, and Net Operating Income.',
    },
    {
      icon: <FileCheck2 size={20} />,
      title: fr ? 'Quittances en 1 clic' : '1-Click Rent Receipts',
      desc: fr
        ? 'Générez des quittances de loyer propres et imprimables conformes aux usages locatifs au Maroc.'
        : 'Generate clean, printable Moroccan rent receipts (quittances) and lease summaries instantly.',
    },
    {
      icon: <Smartphone size={20} />,
      title: fr ? 'Onboarding WhatsApp mobile' : 'Mobile WhatsApp Onboarding',
      desc: fr
        ? 'Le locataire valide ses infos, dépose sa CIN/Passeport et signe son bail directement depuis son téléphone.'
        : 'Tenants confirm details, upload CIN/Passport, and e-sign leases right from their phone.',
    },
    {
      icon: <Wrench size={20} />,
      title: fr ? 'Maintenance synchronisée' : 'Synced Maintenance',
      desc: fr
        ? 'Chaque coût technicien est automatiquement répercuté dans les dépenses et la rentabilité du bien.'
        : 'Every repair cost automatically flows into operating expenses and unit profitability.',
    },
    {
      icon: <Sparkles size={20} />,
      title: fr ? 'Assistant & Relances IA' : 'Smart Assistant & Reminders',
      desc: fr
        ? 'Interrogez votre portefeuille et envoyez des relances WhatsApp courtoises en un seul clic.'
        : 'Ask portfolio questions and draft polite WhatsApp payment reminders in one click.',
    },
  ];

  const plans = [
    {
      name: fr ? 'Propriétaire' : 'Owner',
      price: fr ? '0 MAD' : '0 MAD',
      period: fr ? '14 jours d’essai gratuit' : '14-day free trial',
      desc: fr
        ? 'Idéal pour démarrer et tester toute la puissance de Menzil sans carte bancaire.'
        : 'Perfect to organize your first rentals and try every Menzil feature.',
      items: fr
        ? ['Jusqu’à 3 biens actifs', 'Quittances de loyer illimitées', 'Suivi encaissements & charges', 'Relances WhatsApp prêtes']
        : ['Up to 3 active units', 'Unlimited rent receipts', 'Rent & expense tracking', 'Ready WhatsApp reminders'],
      featured: false,
    },
    {
      name: fr ? 'Investisseur Pro' : 'Investor Pro',
      price: '199 MAD',
      period: fr ? '/ mois' : '/ month',
      desc: fr
        ? 'Pour les bailleurs actifs et multi-villes qui veulent une gestion totalement sans effort.'
        : 'For growing landlords managing residential and commercial assets across Morocco.',
      items: fr
        ? ['Biens & baux illimités', 'Onboarding mobile CIN + e-signature', 'Multi-devises MAD / EUR / USD / GBP', 'Maintenance synchronisée au NOI', 'Assistant IA & support prioritaire']
        : ['Unlimited units & leases', 'Mobile CIN + e-signature onboarding', 'MAD / EUR / USD / GBP display', 'Maintenance auto-synced to NOI', 'Smart assistant & priority support'],
      featured: true,
    },
    {
      name: fr ? 'Agence & Syndic' : 'Agency',
      price: '490 MAD',
      period: fr ? '/ mois' : '/ month',
      desc: fr
        ? 'Pensé pour les gestionnaires de patrimoine, cabinets immobiliers et foncières.'
        : 'Built for property managers, family offices, and real estate agencies.',
      items: fr
        ? ['Portefeuilles multi-propriétaires', 'Rapports financiers consolidés', 'Accès équipe & permissions', 'Accompagnement migration Excel']
        : ['Multi-owner portfolios', 'Consolidated financial reporting', 'Team roles & permissions', 'Guided Excel migration'],
      featured: false,
    },
  ];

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
              {fr ? 'Accueil' : 'Home'}
            </button>
            <button type="button" onClick={() => scrollTo('features')}>
              {fr ? 'Fonctionnalités' : 'Features'}
            </button>
            <button type="button" onClick={() => scrollTo('pricing')}>
              {fr ? 'Tarifs' : 'Pricing'}
            </button>
            <button type="button" onClick={() => scrollTo('quittance')}>
              {fr ? 'Quittance Gratuite' : 'Free Receipt'}
            </button>
            <button type="button" onClick={() => scrollTo('about')}>
              {fr ? 'À propos' : 'About'}
            </button>
            <button type="button" onClick={() => scrollTo('auth-section')}>
              {fr ? 'Contact' : 'Contact'}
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

      {/* HERO SECTION — Title on LEFT, Rounded 5-photo Gallery (5s auto-switch) on RIGHT */}
      <section id="hero" className="landing-hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <h1>
              {fr ? (
                <>
                  Gestion Immobilière &amp; Locative{' '}
                  <span className="hero-accent">Intelligente</span> et Sans Effort
                </>
              ) : (
                <>
                  Smart, Effortless <span className="hero-accent">Property</span> &amp;
                  Rental Management
                </>
              )}
            </h1>

            <p className="hero-sub">
              {fr
                ? 'Suivez vos biens, générez vos quittances de loyer automatiquement, gérez vos baux et suivez votre trésorerie réelle en temps réel. Pensé pour les bailleurs exigeants au Maroc.'
                : 'Track your properties, generate clean rent receipts automatically, manage leases, and follow real cashflow in real time. Built for landlords in Morocco.'}
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                id="hero-trial-btn"
                className="btn-hero-primary"
                onClick={() => openAuthModal('register')}
              >
                <span>{fr ? 'Essai Gratuit' : 'Start Free Trial'}</span>
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="btn-hero-secondary"
                onClick={() => scrollTo('features')}
              >
                <PlayCircle size={17} />
                <span>
                  {fr ? 'Découvrir les fonctionnalités' : 'Explore features'}
                </span>
              </button>
            </div>

            <div className="hero-trust-line">
              <ShieldCheck size={16} />
              <span>
                {fr
                  ? 'Gestion Immobilière Nouvelle Génération · MAD / EUR / USD / GBP'
                  : 'Next-Generation Property Management · MAD / EUR / USD / GBP'}
              </span>
            </div>

            <div className="hero-stats-strip">
              <div>
                <strong>+1 200</strong>
                <span>{fr ? 'Biens suivis' : 'Units tracked'}</span>
              </div>
              <div>
                <strong>98%</strong>
                <span>{fr ? 'Satisfaction' : 'Satisfaction'}</span>
              </div>
              <div>
                <strong>2 min</strong>
                <span>{fr ? 'Mise en route' : 'Setup time'}</span>
              </div>
            </div>
          </div>

          {/* RIGHT SIDE — Gallery with margin & border-radius switching photo 1..5 every 5s */}
          <div
            className="hero-gallery-col"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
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

              {/* Top pill indicator */}
              <div className="gallery-top-bar">
                <span className="gallery-photo-tag">
                  {currentPhoto.fileLabel} · {slideIdx + 1} / {GALLERY_PHOTOS.length}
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

              {/* Bottom caption + 5s progress bar + selector dots */}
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

      {/* REGISTER & LOGIN SPLIT SECTION — Form on RIGHT side */}
      <section id="auth-section" className="landing-auth-section">
        <div className="section-container">
          <div className="section-heading-center">
            <span className="section-eyebrow">
              {fr ? 'ACCÈS SÉCURISÉ · BASE DE DONNÉES EN DIRECT' : 'SECURE ACCESS · LIVE DATABASE'}
            </span>
            <h2>
              {fr
                ? 'Créez votre compte bailleur en moins de 2 minutes'
                : 'Create your landlord account in under 2 minutes'}
            </h2>
            <p>
              {fr
                ? 'Inscrivez-vous ou connectez-vous ci-dessous — vos identifiants sont protégés dans notre base PostgreSQL.'
                : 'Register or sign in below — your account is securely stored in PostgreSQL.'}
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

      {/* FEATURES */}
      <section id="features" className="landing-section">
        <div className="section-container">
          <div className="section-heading-center">
            <span className="section-eyebrow">
              {fr ? 'FONCTIONNALITÉS' : 'FEATURES'}
            </span>
            <h2>
              {fr
                ? 'Tout ce qu’il faut pour une gestion sereine'
                : 'Everything you need for calm rental management'}
            </h2>
            <p>
              {fr
                ? 'Fini les fichiers Excel éparpillés, les quittances papier et les conversations WhatsApp perdues.'
                : 'Say goodbye to messy spreadsheets, paper receipts, and scattered WhatsApp threads.'}
            </p>
          </div>

          <div className="landing-features-grid">
            {features.map((f) => (
              <article key={f.title} className="landing-feature-card">
                <div className="landing-feature-icon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.desc}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FREE QUITTANCE CALLOUT */}
      <section id="quittance" className="landing-section tinted">
        <div className="section-container">
          <div className="quittance-callout">
            <div>
              <span className="section-eyebrow">
                {fr ? 'QUITTANCE GRATUITE' : 'FREE RENT RECEIPT'}
              </span>
              <h2>
                {fr
                  ? 'Éditez des quittances de loyer impeccables en un clic'
                  : 'Issue crisp, official rent receipts in one click'}
              </h2>
              <p>
                {fr
                  ? 'Loyer hors charges, charges de syndic, référence virement/chèque, ICE bailleur et CIN locataire automatiquement mis en forme pour impression ou PDF.'
                  : 'Base rent, syndic fees, transfer reference, landlord ICE, and tenant ID automatically formatted for clean printing or PDF export.'}
              </p>
              <button
                type="button"
                className="btn-hero-primary"
                onClick={() => openAuthModal('register')}
              >
                <span>{fr ? 'Générer ma première quittance' : 'Create my first receipt'}</span>
                <ArrowRight size={16} />
              </button>
            </div>

            <div className="quittance-preview-mini">
              <div className="qpm-top">
                <div>
                  <strong>QUITTANCE DE LOYER</strong>
                  <span>Décembre 2026</span>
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
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="landing-section">
        <div className="section-container">
          <div className="section-heading-center">
            <span className="section-eyebrow">{fr ? 'TARIFS' : 'PRICING'}</span>
            <h2>
              {fr
                ? 'Une tarification simple et transparente'
                : 'Simple, transparent pricing'}
            </h2>
            <p>
              {fr
                ? 'Commencez gratuitement pendant 14 jours. Sans engagement.'
                : 'Start free for 14 days. Cancel anytime.'}
            </p>
          </div>

          <div className="landing-pricing-grid">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={`landing-price-card ${plan.featured ? 'featured' : ''}`}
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

      {/* ABOUT / FOOTER */}
      <footer id="about" className="landing-footer">
        <div className="section-container footer-inner">
          <div className="footer-brand">
            <MenzilLogo size="md" />
            <p>
              {fr
                ? 'La plateforme immobilière et locative pensée pour offrir clarté, rapidité et sérénité aux propriétaires au Maroc.'
                : 'The calm, effortless property management platform built for landlords across Morocco.'}
            </p>
          </div>

          <div className="footer-cols">
            <div>
              <h4>{fr ? 'Produit' : 'Product'}</h4>
              <button type="button" onClick={() => scrollTo('features')}>
                {fr ? 'Fonctionnalités' : 'Features'}
              </button>
              <button type="button" onClick={() => scrollTo('pricing')}>
                {fr ? 'Tarifs' : 'Pricing'}
              </button>
              <button type="button" onClick={() => scrollTo('quittance')}>
                {fr ? 'Quittance Gratuite' : 'Free Receipt'}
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
                WhatsApp Support
              </a>
            </div>
          </div>
        </div>

        <div className="section-container footer-bottom">
          <span>© 2026 Menzil. {fr ? 'Tous droits réservés.' : 'All rights reserved.'}</span>
          <span>Casablanca · Marrakech · Rabat · Tanger</span>
        </div>
      </footer>

      {/* AUTH MODAL (when clicking Connexion / Démarrer in Floating Pill Menu) */}
      {authModalOpen && (
        <div
          className="auth-modal-backdrop"
          onClick={() => {
            setAuthModalOpen(false);
            onClearAuthError?.();
          }}
        >
          <div
            className="auth-modal-shell"
            onClick={(e) => e.stopPropagation()}
          >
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
