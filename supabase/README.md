# MeetDoc — Supabase Database Integration Guide

This directory contains the production-ready PostgreSQL migrations for the central **meetdoc1** Supabase project shared between the React Web application and Flutter Mobile application.

---

## Migration Files Overview

| File | Purpose | Description |
|---|---|---|
| `01_schema.sql` | **Core Tables & Constraints** | 14 normalized tables, foreign keys, indexes, and `btree_gist` exclusion constraints ensuring zero double-bookings. |
| `02_functions.sql` | **Triggers & Atomic RPCs** | Stored procedures for atomic booking, rescheduling, cancellations, schedule delays, consultation completion, anti-tamper triggers, and demo account provisioners. |
| `03_rls.sql` | **Row Level Security (RLS)** | Granular policies enforcing HIPAA-compliant patient medical privacy (blocking administrators from private clinical notes and documents). Idempotent (`DROP POLICY IF EXISTS`). |
| `04_storage.sql` | **Supabase Storage Buckets** | Configures `avatars` (public) and `medical_vault` (private) with storage RLS policies. Idempotent (`DROP POLICY IF EXISTS`). |
| `05_seed.sql` | **Seed Data & Fictional Records** | Bilingual medical specialties, BMDC doctors, multi-interval 20-min weekly schedules, appointments, reviews, and notifications with dynamic Auth user ID resolution. |
| `06_integration_fixes.sql` | **Integration Fixes, Hardening & Realtime** | Fixes SQL bugs in `reschedule_appointment`, `cancel_appointment_patient`, and `admin_create_doctor`; adds `get_public_doctors`, `get_doctor_booked_slots`, `update_appointment_status`, `admin_resolve_dispute`, and `admin_process_refund`; hardens RLS; enforces `Asia/Dhaka` timezone & honest payment statuses; enables Realtime. |
| `07_oauth_profile_metadata.sql` | **OAuth Profile Metadata** | Extracts Google OAuth profile metadata (`full_name`, `avatar_url`) in `handle_new_user()` while strictly enforcing `role = 'patient'` for public/OAuth signups. |
| `08_bkash_payment_settlement.sql` | **bKash Payment Settlement** | Adds payment settlement support for verified bKash transactions. |
| `09_doctor_applications.sql` | **Doctor Applications & Admin Approval** | Creates `public.doctor_applications` table with RLS & Realtime, updates `handle_new_user()` for pending doctor signups, and adds `submit_doctor_application`, `admin_approve_doctor_application`, and `admin_reject_doctor_application` RPCs. |
| `10_doctor_credentials_and_info_request.sql` | **Doctor Credentials & Info Requests** | Creates private `doctor_credentials` storage bucket (BMDC certificate, NID, degree uploads), adds `INFO_REQUESTED` status, and adds `admin_request_more_info`, `admin_update_doctor_application`, and `resubmit_doctor_application` RPCs. |

---

## Step-by-Step First Deployment Instructions (Supabase Dashboard)

1. Open your Supabase Dashboard: **[https://supabase.com/dashboard/project/meetdoc1](https://supabase.com/dashboard)**.
2. Navigate to the **SQL Editor** in the left sidebar.
3. Open and run the migration files in this exact sequence:

### Step 1: Run `01_schema.sql`
- Paste the complete contents of `01_schema.sql` into the SQL Editor and click **Run**.
- Creates the 14 core tables, custom types, extensions (`btree_gist`, `pgcrypto`), and exclusion constraints.

### Step 2: Run `02_functions.sql`
- Paste the complete contents of `02_functions.sql` and click **Run**.
- Creates security triggers, anti-tamper guards, atomic RPC functions, and the `provision_demo_accounts()` helper.

### Step 3: Run `03_rls.sql`
- Paste the complete contents of `03_rls.sql` and click **Run**.
- Enables RLS on all 14 tables with medical privacy enforcement. Can be safely re-run at any time.

### Step 4: Run `04_storage.sql`
- Paste the complete contents of `04_storage.sql` and click **Run**.
- Configures `avatars` and `medical_vault` storage buckets and storage RLS policies.

### Step 5: Provision Demo Auth Accounts (One Command)
- In the SQL Editor, execute the following command, replacing `'YourSecureDemoPassword123!'` with your desired development test password:

```sql
SELECT public.provision_demo_accounts('YourSecureDemoPassword123!');
```

*This securely provisions all 10 demo identities in `auth.users` (1 patient, 1 doctor, 1 admin, 4 directory doctors, 3 seed patients) with matching deterministic UUIDs and Bcrypt password hashes, without hardcoding or exposing passwords in source control.*

### Step 6: Run `05_seed.sql`
- Paste the complete contents of `05_seed.sql` and click **Run**.
- Dynamically resolves the provisioned Auth user IDs and links all 8 medical specialties, 5 verified BMDC doctors, 20-min slot schedules, blackout dates, seed appointments, payment transactions, reviews, e-prescriptions, and notifications.
- Fully idempotent: Re-running will not create duplicate appointments, doctors, transactions, or notifications.

---

## Client Environment Configuration

### Web (`web/.env`)
```ini
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-publishable-key>
VITE_ENABLE_DEMO_LOGIN=true
VITE_API_URL=http://localhost:8000
```

### Mobile (`mobile/`)
Run or build with `--dart-define`:
```sh
flutter run --dart-define=SUPABASE_URL=https://<your-project-ref>.supabase.co --dart-define=SUPABASE_ANON_KEY=<your-anon-publishable-key>
```
