import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  applySecurityHeaders,
  getSafeRequestOrigin,
  hashRateLimitKey,
  verifyCsrfOrigin,
} from './_security.js';

export type { ApiRequest, ApiResponse };

const SESSION_COOKIE_NAME = 'menzil_session';
export const OAUTH_STATE_COOKIE_NAME = 'menzil_oauth_state';
const SESSION_TTL_DAYS = 30;
const DUMMY_PASSWORD_SALT = '00112233445566778899aabbccddeeff';
const DUMMY_PASSWORD_HASH = crypto
  .scryptSync('menzil-dummy-timing-guard', DUMMY_PASSWORD_SALT, 64)
  .toString('hex');

export type UserRole = 'user' | 'admin';

let cachedSqlUrl: string | null = null;
let cachedSqlClient: ReturnType<typeof neon<false, false>> | null = null;

export function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!cachedSqlClient || cachedSqlUrl !== url) {
    cachedSqlUrl = url;
    cachedSqlClient = neon(url);
  }
  return cachedSqlClient;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// Fail-closed: admin access requires explicit ADMIN_EMAILS env var (never hardcoded in source)
export function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  const target = email.trim().toLowerCase();
  if (!target) return false;
  return getAllowedAdminEmails().includes(target);
}

const SCHEMA_VERSION = 21;
const REQUIRED_TABLES = [
  'users',
  'sessions',
  'audit_logs',
  'rate_limits',
  'client_reservations',
  'client_tickets',
  'client_messages',
  'landlord_settings',
  'properties',
  'tenants',
  'leases',
  'rent_payments',
  'expenses',
  'extra_incomes',
  'owner_transfers',
  'caisse_entries',
  'caisse_deals',
  'money_accounts',
  'money_transactions',
  'money_budgets',
  'money_recurring_bills',
  'money_goals',
  'maintenance_tickets',
  'onboarding_invites',
  'experiences',
  'restaurants',
  'experience_bookings',
  'client_contracts',
  '_schema_meta',
];

let schemaReadyPromise: Promise<void> | null = null;
let cachedSchemaHash: string | null = null;

function getSchemaHash(): string {
  if (!cachedSchemaHash) {
    cachedSchemaHash = crypto
      .createHash('sha256')
      .update(runSchemaMigrations.toString())
      .digest('hex')
      .slice(0, 16);
  }
  return cachedSchemaHash;
}

export async function ensureSchema(force = false): Promise<void> {
  if (force) {
    schemaReadyPromise = null;
  }
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getSql();
      const expectedHash = getSchemaHash();

      if (!force) {
        // Fast path: 1 tiny SELECT (~4ms in fra1) verifying version, DDL hash, and all required tables exist.
        // Automatically heals if a migration was added without bumping SCHEMA_VERSION or if any table is missing.
        try {
          const meta = await sql`
            SELECT
              COALESCE((SELECT version FROM _schema_meta WHERE id = 1 LIMIT 1), 0) AS version,
              COALESCE((SELECT schema_hash FROM _schema_meta WHERE id = 1 LIMIT 1), '') AS schema_hash,
              (
                SELECT COUNT(*)::int
                FROM pg_tables
                WHERE schemaname = 'public'
                  AND tablename = ANY(${REQUIRED_TABLES})
              ) AS table_count
          `;
          const row = meta[0];
          if (
            Number(row?.version ?? 0) >= SCHEMA_VERSION &&
            String(row?.schema_hash ?? '') === expectedHash &&
            Number(row?.table_count ?? 0) === REQUIRED_TABLES.length
          ) {
            return;
          }
        } catch {
          // _schema_meta or schema_hash column does not exist yet — run full idempotent schema setup below
        }
      }

      await runSchemaMigrations(sql, expectedHash);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function runSchemaMigrations(
  sql: ReturnType<typeof neon<false, false>>,
  schemaHash: string
): Promise<void> {
      // Core Auth & Audit
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL DEFAULT '',
          country_code TEXT NOT NULL DEFAULT '+212',
          password_hash TEXT NOT NULL,
          google_id TEXT UNIQUE,
          avatar_url TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ
        )
      `;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`;

      await sql`
        CREATE TABLE IF NOT EXISTS sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          actor_email TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL,
          target_type TEXT NOT NULL DEFAULT '',
          target_id TEXT NOT NULL DEFAULT '',
          details TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS rate_limits (
          key TEXT PRIMARY KEY,
          hits INT NOT NULL DEFAULT 1,
          reset_at TIMESTAMPTZ NOT NULL
        )
      `;

      // Client Portal Tables
      await sql`
        CREATE TABLE IF NOT EXISTS client_reservations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL DEFAULT '',
          user_name TEXT NOT NULL DEFAULT '',
          property_id TEXT NOT NULL,
          property_name TEXT NOT NULL,
          reservation_type TEXT NOT NULL DEFAULT 'viewing',
          check_in TEXT NOT NULL,
          check_out TEXT NOT NULL DEFAULT '',
          guests INT NOT NULL DEFAULT 1,
          amount_mad INT NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS client_tickets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL DEFAULT '',
          property_name TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'general',
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          priority TEXT NOT NULL DEFAULT 'medium',
          allow_entry BOOLEAN NOT NULL DEFAULT TRUE,
          status TEXT NOT NULL DEFAULT 'submitted',
          rating INT,
          admin_note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS client_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_role TEXT NOT NULL DEFAULT 'client',
          sender_name TEXT NOT NULL DEFAULT '',
          topic TEXT NOT NULL DEFAULT 'general',
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // Landlord / Portfolio Tables (100% PostgreSQL — owner-isolated)
      await sql`
        CREATE TABLE IF NOT EXISTS landlord_settings (
          owner_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL DEFAULT '',
          company TEXT NOT NULL DEFAULT '',
          legal_name TEXT NOT NULL DEFAULT '',
          ae_number TEXT NOT NULL DEFAULT '',
          tax_id TEXT NOT NULL DEFAULT '',
          business_tax TEXT NOT NULL DEFAULT '',
          city TEXT NOT NULL DEFAULT 'Casablanca',
          address TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          ice TEXT NOT NULL DEFAULT '',
          rib TEXT NOT NULL DEFAULT '',
          language TEXT NOT NULL DEFAULT 'fr',
          currency TEXT NOT NULL DEFAULT 'MAD',
          theme TEXT NOT NULL DEFAULT 'light',
          selected_month TEXT NOT NULL DEFAULT '2026-12',
          exchange_rates JSONB NOT NULL DEFAULT '{"MAD":1,"EUR":0.0921658986,"USD":0.1,"GBP":0.0784313725}'::jsonb,
          custom_months JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE landlord_settings ADD COLUMN IF NOT EXISTS legal_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE landlord_settings ADD COLUMN IF NOT EXISTS ae_number TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE landlord_settings ADD COLUMN IF NOT EXISTS tax_id TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE landlord_settings ADD COLUMN IF NOT EXISTS business_tax TEXT NOT NULL DEFAULT ''`;

      await sql`
        CREATE TABLE IF NOT EXISTS properties (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'apartment',
          status TEXT NOT NULL DEFAULT 'vacant',
          city TEXT NOT NULL DEFAULT 'Casablanca',
          neighborhood TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          surface_sqm INT NOT NULL DEFAULT 0,
          rooms INT,
          floor TEXT NOT NULL DEFAULT '',
          base_rent_mad INT NOT NULL DEFAULT 0,
          syndic_mad INT NOT NULL DEFAULT 0,
          deposit_mad INT NOT NULL DEFAULT 0,
          amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
          notes TEXT NOT NULL DEFAULT '',
          image_url TEXT NOT NULL DEFAULT '',
          estimated_value_mad INT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS tenants (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          full_name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'individual',
          email TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          id_type TEXT NOT NULL DEFAULT 'cin',
          id_number TEXT NOT NULL DEFAULT '',
          profession TEXT NOT NULL DEFAULT '',
          id_document_data_url TEXT,
          id_document_name TEXT,
          signature_data_url TEXT,
          onboarded_via_link BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TEXT NOT NULL DEFAULT ''
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS leases (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          lease_type TEXT NOT NULL DEFAULT 'residential',
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          base_rent_mad INT NOT NULL DEFAULT 0,
          syndic_mad INT NOT NULL DEFAULT 0,
          deposit_mad INT NOT NULL DEFAULT 0,
          deposit_paid BOOLEAN NOT NULL DEFAULT FALSE,
          due_day INT NOT NULL DEFAULT 5,
          status TEXT NOT NULL DEFAULT 'active',
          signed_at TEXT,
          signature_data_url TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS rent_payments (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          lease_id TEXT NOT NULL REFERENCES leases(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
          month TEXT NOT NULL,
          expected_base_mad INT NOT NULL DEFAULT 0,
          expected_syndic_mad INT NOT NULL DEFAULT 0,
          paid_amount_mad INT NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          payment_method TEXT,
          paid_date TEXT,
          reference TEXT,
          receipt_number TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS expenses (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          category TEXT NOT NULL DEFAULT 'other',
          title TEXT NOT NULL,
          amount_mad INT NOT NULL DEFAULT 0,
          date TEXT NOT NULL,
          month TEXT NOT NULL,
          vendor TEXT NOT NULL DEFAULT '',
          maintenance_ticket_id TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS extra_incomes (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          guest_name TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'airbnb_cancellation',
          amount_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          payout_status TEXT NOT NULL DEFAULT 'pending',
          payout_paid_at TIMESTAMPTZ,
          date TEXT NOT NULL,
          month TEXT NOT NULL,
          reference TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE extra_incomes ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'pending'`;
      await sql`ALTER TABLE extra_incomes ADD COLUMN IF NOT EXISTS payout_paid_at TIMESTAMPTZ`;

      // Personal Money / General Wallet & Accounts Tracker (strictly owner-isolated)
      await sql`
        CREATE TABLE IF NOT EXISTS money_accounts (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'bank',
          currency TEXT NOT NULL DEFAULT 'MAD',
          initial_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
          color TEXT NOT NULL DEFAULT '#FF385C',
          last_four TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          is_archived BOOLEAN NOT NULL DEFAULT FALSE,
          is_payout_default BOOLEAN NOT NULL DEFAULT FALSE,
          include_in_total BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE money_accounts ADD COLUMN IF NOT EXISTS is_payout_default BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE money_accounts ADD COLUMN IF NOT EXISTS include_in_total BOOLEAN NOT NULL DEFAULT TRUE`;

      await sql`
        CREATE TABLE IF NOT EXISTS money_transactions (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          type TEXT NOT NULL DEFAULT 'expense',
          account_id TEXT NOT NULL REFERENCES money_accounts(id) ON DELETE CASCADE,
          to_account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
          category TEXT NOT NULL DEFAULT 'other',
          title TEXT NOT NULL,
          amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'MAD',
          amount_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'completed',
          date TEXT NOT NULL,
          month TEXT NOT NULL,
          merchant TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          source_type TEXT NOT NULL DEFAULT '',
          source_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE money_transactions ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE money_transactions ADD COLUMN IF NOT EXISTS source_id TEXT`;

      await sql`
        CREATE TABLE IF NOT EXISTS money_budgets (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          category TEXT NOT NULL,
          monthly_limit_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (owner_id, category)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS money_recurring_bills (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'bills',
          account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
          property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
          amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'MAD',
          amount_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          frequency TEXT NOT NULL DEFAULT 'monthly',
          due_day INT NOT NULL DEFAULT 1,
          next_due_date TEXT NOT NULL,
          auto_remind BOOLEAN NOT NULL DEFAULT TRUE,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          last_paid_date TEXT,
          last_paid_month TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS money_goals (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          target_amount_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          current_amount_mad NUMERIC(12, 2) NOT NULL DEFAULT 0,
          linked_account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
          sync_with_account BOOLEAN NOT NULL DEFAULT FALSE,
          target_date TEXT,
          color TEXT NOT NULL DEFAULT '#7C3AED',
          icon TEXT NOT NULL DEFAULT 'target',
          notes TEXT NOT NULL DEFAULT '',
          is_completed BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS maintenance_tickets (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'general',
          priority TEXT NOT NULL DEFAULT 'medium',
          status TEXT NOT NULL DEFAULT 'open',
          reported_date TEXT NOT NULL,
          scheduled_date TEXT,
          resolved_date TEXT,
          technician_name TEXT NOT NULL DEFAULT '',
          technician_phone TEXT NOT NULL DEFAULT '',
          cost_mad INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS onboarding_invites (
          token TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          tenant_name TEXT NOT NULL,
          tenant_phone TEXT NOT NULL DEFAULT '',
          tenant_email TEXT NOT NULL DEFAULT '',
          lease_type TEXT NOT NULL DEFAULT 'residential',
          base_rent_mad INT NOT NULL DEFAULT 0,
          syndic_mad INT NOT NULL DEFAULT 0,
          deposit_mad INT NOT NULL DEFAULT 0,
          start_date TEXT NOT NULL,
          duration_months INT NOT NULL DEFAULT 12,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
          completed_at TEXT,
          tenant_id TEXT,
          lease_id TEXT
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS experiences (
          id TEXT PRIMARY KEY,
          owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
          title_fr TEXT NOT NULL,
          title_en TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'desert',
          neighborhood TEXT NOT NULL DEFAULT 'Marrakech',
          meeting_point TEXT NOT NULL DEFAULT '',
          duration_label TEXT NOT NULL DEFAULT '3h',
          price_mad INT NOT NULL DEFAULT 0,
          rating NUMERIC(2,1) NOT NULL DEFAULT 4.9,
          review_count INT NOT NULL DEFAULT 0,
          max_guests INT NOT NULL DEFAULT 12,
          summary_fr TEXT NOT NULL DEFAULT '',
          summary_en TEXT NOT NULL DEFAULT '',
          highlights_fr JSONB NOT NULL DEFAULT '[]'::jsonb,
          highlights_en JSONB NOT NULL DEFAULT '[]'::jsonb,
          available_times JSONB NOT NULL DEFAULT '["09:00","16:00"]'::jsonb,
          image_url TEXT NOT NULL DEFAULT '',
          map_url TEXT NOT NULL DEFAULT '',
          is_featured BOOLEAN NOT NULL DEFAULT TRUE,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS restaurants (
          id TEXT PRIMARY KEY,
          owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
          name TEXT NOT NULL,
          cuisine TEXT NOT NULL DEFAULT 'Moroccan',
          price_tier TEXT NOT NULL DEFAULT '$$',
          neighborhood TEXT NOT NULL DEFAULT 'Médina',
          address TEXT NOT NULL DEFAULT '',
          hours TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          google_maps_url TEXT NOT NULL DEFAULT '',
          pin_x NUMERIC(5,2) NOT NULL DEFAULT 50,
          pin_y NUMERIC(5,2) NOT NULL DEFAULT 50,
          tip_fr TEXT NOT NULL DEFAULT '',
          tip_en TEXT NOT NULL DEFAULT '',
          signature_dishes JSONB NOT NULL DEFAULT '[]'::jsonb,
          image_url TEXT NOT NULL DEFAULT '',
          vip_only BOOLEAN NOT NULL DEFAULT FALSE,
          is_featured BOOLEAN NOT NULL DEFAULT TRUE,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS experience_bookings (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL,
          user_name TEXT NOT NULL,
          experience_id TEXT NOT NULL REFERENCES experiences(id) ON DELETE CASCADE,
          experience_title TEXT NOT NULL,
          booking_date TEXT NOT NULL,
          time_slot TEXT NOT NULL DEFAULT '16:00',
          guests INT NOT NULL DEFAULT 2,
          unit_price_mad INT NOT NULL DEFAULT 0,
          total_mad INT NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // Personal Stays metadata on properties (safe idempotent migrations)
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS nightly_rate_mad INT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS max_guests INT NOT NULL DEFAULT 4`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS summary_fr TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS summary_en TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS beds INT`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS bathrooms INT`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS airbnb_url TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS airbnb_last_synced_at TIMESTAMPTZ`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS airbnb_sync_status TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS airbnb_sync_error TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS airbnb_price_source TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS google_maps_url TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS is_managed_for_other BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_label TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS owner_commission_pct NUMERIC(5,2) NOT NULL DEFAULT 0`;

      // Host-to-Client direct Contracts table (host sends via portal, WhatsApp, or Email link; guest reviews rules, uploads CIN & e-signs!)
      await sql`
        CREATE TABLE IF NOT EXISTS client_contracts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
          user_id UUID REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL DEFAULT '',
          user_name TEXT NOT NULL DEFAULT '',
          user_phone TEXT NOT NULL DEFAULT '',
          property_id TEXT NOT NULL DEFAULT '',
          property_name TEXT NOT NULL DEFAULT '',
          contract_type TEXT NOT NULL DEFAULT 'villa_rental',
          title TEXT NOT NULL,
          start_date TEXT NOT NULL DEFAULT '',
          end_date TEXT NOT NULL DEFAULT '',
          rent_mad INT NOT NULL DEFAULT 0,
          deposit_mad INT NOT NULL DEFAULT 0,
          terms_text TEXT NOT NULL DEFAULT '',
          house_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
          custom_house_rules TEXT NOT NULL DEFAULT '',
          house_rules_accepted BOOLEAN NOT NULL DEFAULT FALSE,
          house_rules_accepted_at TIMESTAMPTZ,
          house_rules_declined_at TIMESTAMPTZ,
          decline_reason TEXT NOT NULL DEFAULT '',
          privacy_consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
          privacy_consent_at TIMESTAMPTZ,
          share_token TEXT UNIQUE,
          token_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days'),
          viewed_at TIMESTAMPTZ,
          document_data_url TEXT,
          document_name TEXT,
          status TEXT NOT NULL DEFAULT 'sent',
          guest_id_type TEXT,
          guest_id_number TEXT,
          guest_id_doc_data_url TEXT,
          guest_id_doc_name TEXT,
          signature_data_url TEXT,
          sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          signed_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // Idempotent upgrades for existing client_contracts table
      await sql`ALTER TABLE client_contracts ALTER COLUMN user_id DROP NOT NULL`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS user_phone TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS house_rules JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS custom_house_rules TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS house_rules_accepted BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS house_rules_accepted_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS house_rules_declined_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS decline_reason TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS privacy_consent_accepted BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS privacy_consent_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS share_token TEXT`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS token_expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '30 days')`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS viewed_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_provider TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_reference TEXT`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_url TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_transaction_id TEXT`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_verified_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_doc_type TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_doc_number_masked TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_dob TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_expiry TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_nationality TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_face_match NUMERIC(5,2)`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_liveness TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_verified_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS guest_first_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS guest_last_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS guest_dob TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS current_step INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_mode TEXT NOT NULL DEFAULT 'camera'`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_issues_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS kyc_warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS signature_draft_url TEXT`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS booking_source TEXT NOT NULL DEFAULT 'direct'`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS platform_fee_rate NUMERIC(5,2) NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS platform_fee_vat_rate NUMERIC(5,2) NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS platform_fee_mad INT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS net_payout_mad INT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS payout_paid_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS owner_settled BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS owner_settled_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS guests_count INT NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS children_count INT NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE extra_incomes ADD COLUMN IF NOT EXISTS owner_settled BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE extra_incomes ADD COLUMN IF NOT EXISTS owner_settled_at TIMESTAMPTZ`;
      await sql`ALTER TABLE client_contracts ADD COLUMN IF NOT EXISTS co_guests_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`
        UPDATE client_contracts
        SET net_payout_mad = rent_mad
        WHERE booking_source = 'direct' AND net_payout_mad = 0 AND rent_mad > 0
      `;
      await sql`
        UPDATE client_contracts
        SET payout_status = CASE WHEN booking_source = 'airbnb' THEN 'pending' ELSE 'paid' END
        WHERE payout_status = ''
      `;
      await sql`ALTER TABLE client_contracts ALTER COLUMN payout_status SET DEFAULT 'pending'`;

      // Indexes
      await sql`CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))`;
      await sql`CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_client_res_user ON client_reservations(user_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_client_tkt_user ON client_tickets(user_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_client_msg_user ON client_messages(user_id, created_at ASC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_properties_owner ON properties(owner_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_properties_public ON properties(is_public, status)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_tenants_owner ON tenants(owner_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_leases_owner ON leases(owner_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_payments_owner_month ON rent_payments(owner_id, month)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_expenses_owner_month ON expenses(owner_id, month)`;
      await sql`
        CREATE TABLE IF NOT EXISTS owner_transfers (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
          contract_id TEXT,
          amount_mad NUMERIC(12, 2) NOT NULL,
          account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
          account_name TEXT NOT NULL DEFAULT '',
          is_external BOOLEAN NOT NULL DEFAULT FALSE,
          transfer_date TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS caisse_entries (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          entry_date TEXT NOT NULL,
          month TEXT NOT NULL,
          amount_mad NUMERIC(12, 2) NOT NULL,
          original_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'MAD',
          notes TEXT NOT NULL DEFAULT '',
          deal_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE caisse_entries ADD COLUMN IF NOT EXISTS deal_id TEXT`;
      await sql`
        CREATE TABLE IF NOT EXISTS caisse_deals (
          id TEXT PRIMARY KEY,
          owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          deal_date TEXT NOT NULL,
          sell_date TEXT NOT NULL DEFAULT '',
          month TEXT NOT NULL,
          currency TEXT NOT NULL DEFAULT 'EUR',
          amount NUMERIC(14, 2) NOT NULL,
          buy_rate NUMERIC(12, 4) NOT NULL,
          sell_rate NUMERIC(12, 4) NOT NULL DEFAULT 0,
          cost_mad NUMERIC(14, 2) NOT NULL DEFAULT 0,
          revenue_mad NUMERIC(14, 2) NOT NULL DEFAULT 0,
          profit_mad NUMERIC(14, 2) NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'open',
          buy_source TEXT NOT NULL DEFAULT '',
          sell_office TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE landlord_settings ADD COLUMN IF NOT EXISTS caisse_monthly_goal_mad NUMERIC(12, 2) NOT NULL DEFAULT 0`;
      await sql`CREATE INDEX IF NOT EXISTS idx_extra_incomes_owner_month ON extra_incomes(owner_id, month)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_owner_transfers_owner ON owner_transfers(owner_id, property_id, transfer_date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_caisse_entries_owner_month ON caisse_entries(owner_id, month, entry_date DESC)`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_caisse_entries_deal_id ON caisse_entries(deal_id) WHERE deal_id IS NOT NULL`;
      await sql`CREATE INDEX IF NOT EXISTS idx_caisse_deals_owner_month ON caisse_deals(owner_id, month, deal_date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_money_accounts_owner ON money_accounts(owner_id, is_archived)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_money_tx_owner_month ON money_transactions(owner_id, month, date DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_money_tx_account ON money_transactions(account_id)`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_money_tx_source ON money_transactions(owner_id, source_type, source_id) WHERE source_id IS NOT NULL`;
      await sql`CREATE INDEX IF NOT EXISTS idx_money_bills_owner ON money_recurring_bills(owner_id, is_active, next_due_date)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_money_goals_owner ON money_goals(owner_id, is_completed)`;
      // Idempotent default payout account: prefer CIH Principal, else first active bank account
      await sql`
        UPDATE money_accounts ma
        SET is_payout_default = TRUE
        WHERE ma.id IN (
          SELECT DISTINCT ON (owner_id) id
          FROM money_accounts
          WHERE is_archived = FALSE
            AND owner_id NOT IN (
              SELECT owner_id FROM money_accounts WHERE is_payout_default = TRUE AND is_archived = FALSE
            )
          ORDER BY owner_id,
            CASE
              WHEN LOWER(name) LIKE '%cih%' AND LOWER(name) LIKE '%principal%' THEN 0
              WHEN type = 'bank' THEN 1
              ELSE 2
            END ASC,
            created_at ASC
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_maint_owner ON maintenance_tickets(owner_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_invites_owner ON onboarding_invites(owner_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_experiences_active ON experiences(is_active, is_featured)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_restaurants_active ON restaurants(is_active, is_featured)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_exp_bookings_user ON experience_bookings(user_id, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_client_contracts_user ON client_contracts(user_id, sent_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_client_contracts_prop_dates ON client_contracts(property_id, status, start_date, end_date)`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_client_contracts_share_token ON client_contracts(share_token) WHERE share_token IS NOT NULL`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_client_contracts_kyc_ref ON client_contracts(kyc_reference) WHERE kyc_reference IS NOT NULL`;

      // Idempotent brand migration: Menzil -> MarrakechHost
      await sql`
        UPDATE landlord_settings
        SET company = REGEXP_REPLACE(company, '\\mmenzil\\M', 'MarrakechHost', 'gi')
        WHERE company ~* '\\mmenzil\\M'
      `;
      await sql`
        UPDATE landlord_settings
        SET name = REGEXP_REPLACE(name, '\\mmenzil\\M', 'MarrakechHost', 'gi')
        WHERE name ~* '\\mmenzil\\M'
      `;
      await sql`
        UPDATE restaurants
        SET tip_fr = REGEXP_REPLACE(tip_fr, '\\mmenzil\\M', 'MarrakechHost', 'gi'),
            tip_en = REGEXP_REPLACE(tip_en, '\\mmenzil\\M', 'MarrakechHost', 'gi')
        WHERE tip_fr ~* '\\mmenzil\\M' OR tip_en ~* '\\mmenzil\\M'
      `;

      // Default KYC tab to live camera for new and unstarted pending contracts
      await sql`ALTER TABLE client_contracts ALTER COLUMN kyc_mode SET DEFAULT 'camera'`;
      await sql`
        UPDATE client_contracts
        SET kyc_mode = 'camera'
        WHERE status IN ('sent', 'viewed') AND kyc_status = '' AND kyc_mode = 'upload'
      `;

      // Housekeeping: drop expired rate limit buckets and sessions so database stays clean
      await sql`DELETE FROM rate_limits WHERE reset_at <= NOW()`;
      await sql`DELETE FROM sessions WHERE expires_at <= NOW()`;

      await sql`
        CREATE TABLE IF NOT EXISTS _schema_meta (
          id INT PRIMARY KEY,
          version INT NOT NULL,
          schema_hash TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE _schema_meta ADD COLUMN IF NOT EXISTS schema_hash TEXT NOT NULL DEFAULT ''`;
      await sql`
        INSERT INTO _schema_meta (id, version, schema_hash, updated_at)
        VALUES (1, ${SCHEMA_VERSION}, ${schemaHash}, NOW())
        ON CONFLICT (id) DO UPDATE SET
          version = EXCLUDED.version,
          schema_hash = EXCLUDED.schema_hash,
          updated_at = NOW()
      `;
}

export async function enforceRateLimit(
  _req: ApiRequest,
  res: ApiResponse,
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  try {
    const sql = getSql();
    const key = hashRateLimitKey(scope, identifier);
    const rows = await sql`
      INSERT INTO rate_limits (key, hits, reset_at)
      VALUES (${key}, 1, NOW() + make_interval(secs => ${windowSeconds}))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limits.reset_at <= NOW() THEN 1 ELSE rate_limits.hits + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= NOW() THEN NOW() + make_interval(secs => ${windowSeconds}) ELSE rate_limits.reset_at END
      RETURNING hits, reset_at
    `;
    const row = rows[0];
    const hits = Number(row?.hits ?? 1);
    if (hits > limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil((new Date(String(row.reset_at)).getTime() - Date.now()) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfter));
      sendJson(res, 429, {
        error: 'rate_limited',
        message: 'Too many requests. Please wait a moment and try again.',
        retryAfterSeconds: retryAfter,
      });
      return false;
    }
    return true;
  } catch (err) {
    console.error('Rate limit check error:', err);
    return true; // Do not outage-block legitimate traffic if housekeeping fails
  }
}

export function enforceCsrf(req: ApiRequest, res: ApiResponse): boolean {
  if (!verifyCsrfOrigin(req)) {
    sendJson(res, 403, {
      error: 'csrf_rejected',
      message: 'Cross-site request blocked.',
    });
    return false;
  }
  return true;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) {
    // Timing equalization when account uses OAuth-only or invalid hash
    crypto.scryptSync(password.slice(0, 128), DUMMY_PASSWORD_SALT, 64);
    return false;
  }
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password.slice(0, 128), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function burnDummyPasswordCheck(password: string): void {
  const dummyBuf = Buffer.from(DUMMY_PASSWORD_HASH, 'hex');
  const derivedBuf = crypto.scryptSync(password.slice(0, 128), DUMMY_PASSWORD_SALT, 64);
  crypto.timingSafeEqual(dummyBuf, derivedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookie(req: ApiRequest, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getSessionCookie(req: ApiRequest): string | null {
  return parseCookie(req, SESSION_COOKIE_NAME);
}

function isSecureRequest(req: ApiRequest): boolean {
  const proto = (req.headers['x-forwarded-proto'] as string) || '';
  return proto === 'https' || process.env.NODE_ENV === 'production';
}

export function appendSetCookie(res: ApiResponse, cookie: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookie);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookie]);
  }
}

export function setCookie(
  req: ApiRequest,
  res: ApiResponse,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  const cookie = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    ...(isSecureRequest(req) ? ['Secure'] : []),
  ].join('; ');
  appendSetCookie(res, cookie);
}

export function setSessionCookie(req: ApiRequest, res: ApiResponse, token: string): void {
  setCookie(req, res, SESSION_COOKIE_NAME, token, SESSION_TTL_DAYS * 24 * 60 * 60);
}

export function clearSessionCookie(req: ApiRequest, res: ApiResponse): void {
  setCookie(req, res, SESSION_COOKIE_NAME, '', 0);
}

export async function revokeCurrentSessionIfPresent(req: ApiRequest): Promise<void> {
  const rawToken = getSessionCookie(req);
  if (!rawToken) return;
  try {
    const sql = getSql();
    const tokenHash = hashSessionToken(rawToken);
    await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
  } catch {
    // ignore cleanup error
  }
}

export function getRequestOrigin(req: ApiRequest): string {
  return getSafeRequestOrigin(req);
}

export function getGoogleRedirectUri(req: ApiRequest): string {
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${getRequestOrigin(req)}/api/auth/google/callback`;
}

export class InvalidJsonError extends Error {
  constructor() {
    super('Invalid JSON body');
    this.name = 'InvalidJsonError';
  }
}

export class PayloadTooLargeError extends Error {
  constructor() {
    super('Payload too large');
    this.name = 'PayloadTooLargeError';
  }
}

export async function readRawBody(
  req: ApiRequest,
  maxBytes = 256 * 1024
): Promise<string> {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) throw new PayloadTooLargeError();
    return req.body.toString('utf8');
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) throw new PayloadTooLargeError();
    return req.body;
  }
  if (req.body && typeof req.body === 'object') {
    const serialized = JSON.stringify(req.body);
    if (Buffer.byteLength(serialized, 'utf8') > maxBytes) throw new PayloadTooLargeError();
    return serialized;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new PayloadTooLargeError();
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function readJsonBody<T = Record<string, unknown>>(
  req: ApiRequest,
  maxBytes = 256 * 1024
): Promise<T> {
  try {
    if (req.body && typeof req.body === 'object') {
      const serialized = JSON.stringify(req.body);
      if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
        throw new PayloadTooLargeError();
      }
      return req.body as T;
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        throw new PayloadTooLargeError();
      }
      return JSON.parse(req.body || '{}') as T;
    }
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        throw new PayloadTooLargeError();
      }
      chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return (raw ? JSON.parse(raw) : {}) as T;
  } catch (err) {
    if (err instanceof PayloadTooLargeError) throw err;
    throw new InvalidJsonError();
  }
}

export function sendJson(
  res: ApiResponse,
  statusCode: number,
  data: unknown,
  cacheControl = 'no-store'
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applySecurityHeaders(res, cacheControl);
  res.end(JSON.stringify(data));
}

export function redirect(res: ApiResponse, location: string): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  applySecurityHeaders(res);
  res.end();
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role: UserRole;
  avatarUrl: string;
  isActive: boolean;
  authProvider: 'google' | 'password' | 'both';
  createdAt: string;
  lastLoginAt: string | null;
}

export function toSafeUser(row: Record<string, unknown>): SafeUser {
  const hasGoogle = Boolean(row.google_id || row.has_google);
  const hasPassword =
    typeof row.has_password === 'boolean'
      ? row.has_password
      : typeof row.password_hash === 'string' && row.password_hash.includes(':');
  const authProvider: SafeUser['authProvider'] =
    hasGoogle && hasPassword ? 'both' : hasGoogle ? 'google' : 'password';

  const email = String(row.email).trim().toLowerCase();
  const effectiveRole: UserRole =
    row.role === 'admin' && isAdminEmail(email) ? 'admin' : 'user';

  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    countryCode: String(row.country_code ?? '+212'),
    role: effectiveRole,
    avatarUrl: String(row.avatar_url ?? ''),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    authProvider,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    lastLoginAt: row.last_login_at
      ? row.last_login_at instanceof Date
        ? row.last_login_at.toISOString()
        : String(row.last_login_at)
      : null,
  };
}

export function sessionExpiryDate(): Date {
  return new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export async function getAuthenticatedUser(req: ApiRequest): Promise<SafeUser | null> {
  const rawToken = getSessionCookie(req);
  if (!rawToken) return null;

  await ensureSchema();
  const sql = getSql();
  const tokenHash = hashSessionToken(rawToken);

  const rows = await sql`
    SELECT u.id, u.full_name, u.email, u.phone, u.country_code,
           (u.password_hash LIKE '%:%') AS has_password,
           (u.google_id IS NOT NULL) AS has_google,
           u.avatar_url, u.role, u.is_active, u.created_at, u.last_login_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.is_active === false) return null;

  // Strictly sync DB role to allowlist (promotes authorized owner, demotes anyone else)
  const email = String(row.email);
  const expectedRole: UserRole = isAdminEmail(email) ? 'admin' : 'user';
  if (row.role !== expectedRole) {
    await sql`UPDATE users SET role = ${expectedRole} WHERE id = ${row.id}`;
    row.role = expectedRole;
  }

  return toSafeUser(row);
}

export async function requireAdmin(
  req: ApiRequest,
  res: ApiResponse
): Promise<SafeUser | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, {
      error: 'unauthorized',
      message: 'Authentication required.',
    });
    return null;
  }
  if (user.role !== 'admin' || !isAdminEmail(user.email)) {
    sendJson(res, 403, {
      error: 'forbidden',
      message: 'Access restricted to the authorized administrator account.',
    });
    return null;
  }
  return user;
}

export async function logAudit(
  actor: { id: string | null; email: string },
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  try {
    const sql = getSql();
    await sql`
      INSERT INTO audit_logs (actor_user_id, actor_email, action, target_type, target_id, details)
      VALUES (${actor.id}, ${actor.email}, ${action}, ${targetType}, ${targetId}, ${details})
    `;
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { code?: string }).code === '23505';
}
