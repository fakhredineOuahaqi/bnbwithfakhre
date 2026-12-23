# Menzil — Gestion Immobilière & Locative Intelligente

An intelligent, calm, and effortless Property & Rental Management web application built for independent landlords, real estate investors, and property managers in Morocco.

## Features
- **Bilingual (FR / EN) & Multi-Currency (MAD / EUR / USD / GBP):** Defaults to French with authentic Moroccan rental terminology (*loyer hors charges*, *charges de syndic*, *caution*, *quittance de loyer*, *local commercial*) and MAD currency.
- **Portfolio Health Overview:** Expected vs. collected monthly rent, collection rate, occupancy rate, operating & maintenance expenses, Net Operating Income (NOI), 6-month interactive cashflow trends, and smart alerts.
- **Property Portfolio:** Manage apartments, villas, studios, offices, commercial shops, and warehouses with per-unit profitability drawers, amenities, notes, and full CRUD.
- **Tenants, Leases & Mobile Onboarding:** Tenant directory, printable lease summaries (*Synthèse du bail*), and WhatsApp-ready mobile onboarding links (`?onboarding=<token>`) with CIN/passport upload and HTML5 canvas e-signature.
- **Rent Ledger, Expenses & Printable Receipts:** Track paid, partial, pending, and overdue monthly payments, log operating costs per unit, and generate print-ready Moroccan *Quittances de loyer*.
- **Maintenance Synced to Profitability:** Log repairs, priorities, and technician costs automatically reflected in unit operating expenses and NOI.
- **Smart Portfolio Assistant:** Ask live questions about overdue rents, vacant units, maintenance, and NOI, and draft polite 1-click WhatsApp payment reminders (*Amical*, *Professionnel*, *Ferme*).
- **Light & Dark Modes + Persistent Local Demo Data:** Responsive desktop/mobile layout pre-loaded with realistic Moroccan sample data across Casablanca, Marrakech, Rabat, and Tangier.

## Run Locally

### Prerequisites
- **Node.js** v20+ (includes `npm`)
- **Git**

### Quick Start
```bash
git clone https://github.com/fakhredineOuahaqi/bnbwithfakhre.git
cd bnbwithfakhre
npm install
npm run dev
```

Then open the local URL printed by Vite (default `http://localhost:5173`).

### Production Build
```bash
npm run build
```
