-- Centraliza por usuário o status de Boas-vindas (Onboarding) e versão vista de Novidades
-- Olho na Via (2026-12-14)

alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false;

alter table public.profiles
  add column if not exists whats_new_seen_version text;
