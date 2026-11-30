-- Seed Data for Government Polytechnic College Palakkad (Phase 1 Demo)
-- Run AFTER creating auth users in Supabase Auth (or run via setup script that links auth.users UUIDs).

INSERT INTO public.departments (id, code, name) VALUES
  ('11111111-1111-4111-8111-111111111101', 'CT', 'Computer Engineering'),
  ('11111111-1111-4111-8111-111111111102', 'EL', 'Electronics Engineering'),
  ('11111111-1111-4111-8111-111111111103', 'ME', 'Mechanical Engineering')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.batches (id, department_id, code, name, semester, academic_year) VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'CT-S5-2026', 'CT Semester 5 (2024-27)', 5, '2026-27'),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111101', 'CT-S3-2026', 'CT Semester 3 (2025-28)', 3, '2026-27'),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111102', 'EL-S5-2026', 'EL Semester 5 (2024-27)', 5, '2026-27')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.subjects (id, department_id, code, name, semester, is_lab, credits) VALUES
  ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111101', 'CT501', 'Web Programming & DBMS Lab', 5, TRUE, 3.0),
  ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111101', 'CT502', 'Operating Systems & System Software', 5, FALSE, 4.0),
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111101', 'CT301', 'Data Structures in C Lab', 3, TRUE, 3.0),
  ('33333333-3333-4333-8333-333333333304', '11111111-1111-4111-8111-111111111102', 'EL501', 'Embedded Systems & C Lab', 5, TRUE, 3.0)
ON CONFLICT (code) DO NOTHING;

-- Note: profiles, subject_allocations, enrollments, assignments, submissions, notifications,
-- and activity_logs require real auth.users UUIDs. See scripts/seed-demo-users.mjs or docs/deployment.md
-- to provision demo users via Supabase Admin API safely without hardcoded credentials in production.
