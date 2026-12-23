# Menzil — Gestion Immobilière & Locative Intelligente

An intelligent, calm, and effortless Property & Rental Management web application built for independent landlords, real estate investors, and property managers in Morocco — styled with an Airbnb-inspired coral aesthetic, floating pill navigation, 5-photo hero gallery, and real PostgreSQL authentication.

## Features
- **Airbnb-Inspired Landing Page & Floating Pill Navbar:** Floating pill menu (`border-radius: 9999px`) with margin on all sides, custom coral Moroccan-arch `menzil` logo, bold hero title, and a rounded 5-photo gallery (`src/assets/gallery/photo1.jpg` – `photo5.jpg`) that automatically advances every 5 seconds.
- **Real PostgreSQL Authentication (Neon on Vercel):** Split Register & Login card (with branded panel left and form right, `MA +212` phone input, live password strength validation, salted `scrypt` password hashing, and `HttpOnly` session cookies backed by Neon Postgres via Vercel serverless functions under `/api/auth/*`).
- **Bilingual (FR / EN) & Multi-Currency (MAD / EUR / USD / GBP):** Defaults to French with authentic Moroccan rental terminology (*loyer hors charges*, *charges de syndic*, *caution*, *quittance de loyer*, *local commercial*) and MAD currency.
- **Portfolio Health Overview:** Expected vs. collected monthly rent, collection rate, occupancy rate, operating & maintenance expenses, Net Operating Income (NOI), 6-month interactive cashflow trends, and smart alerts.
- **Property Portfolio:** Manage apartments, villas, studios, offices, commercial shops, and warehouses with per-unit profitability drawers, amenities, notes, and full CRUD.
- **Tenants, Leases & Mobile Onboarding:** Tenant directory, printable lease summaries (*Synthèse du bail*), and WhatsApp-ready mobile onboarding links (`?onboarding=<token>`) with CIN/passport upload and HTML5 canvas e-signature.
- **Rent Ledger, Expenses & Printable Receipts:** Track paid, partial, pending, and overdue monthly payments, log operating costs per unit, and generate print-ready Moroccan *Quittances de loyer*.
- **Maintenance Synced to Profitability:** Log repairs, priorities, and technician costs automatically reflected in unit operating expenses and NOI.
- **Smart Portfolio Assistant:** Ask live questions about overdue rents, vacant units, maintenance, and NOI, and draft polite 1-click WhatsApp payment reminders.

## Customizing the 5 Hero Gallery Photos
Replace any of these files to update the 5-second rotating hero gallery:
- `src/assets/gallery/photo1.jpg`
- `src/assets/gallery/photo2.jpg`
- `src/assets/gallery/photo3.jpg`
- `src/assets/gallery/photo4.jpg`
- `src/assets/gallery/photo5.jpg`

## Environment Variables (Database)
- `DATABASE_URL` — Neon PostgreSQL connection string (automatically configured on Vercel via the `menzil-db` Neon integration).

## Run Locally
```bash
git clone https://github.com/fakhredineOuahaqi/bnbwithfakhre.git
cd bnbwithfakhre
npm install
vercel env pull .env.local   # pulls DATABASE_URL for local auth
npm run dev
```

## Production Build
```bash
npm run build
```
