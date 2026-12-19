-- Adiciona coluna resolved_at em potholes para ciclo de vida de 7d (mapa principal) + 7d (aba Resolvidos)
alter table public.potholes
  add column if not exists resolved_at timestamptz null;

create index if not exists idx_potholes_status_resolved_at
  on public.potholes (status, resolved_at);

-- Preenche resolved_at para relatos já resolvidos usando a verificação mais recente de status = 'fixed'
update public.potholes p
set resolved_at = coalesce(
  (
    select max(u.created_at)
    from public.pothole_updates u
    where u.pothole_id = p.id
      and u.status = 'fixed'
  ),
  p.created_at
)
where p.status = 'fixed'
  and p.resolved_at is null;

-- Mantém resolved_at sincronizado automaticamente em transições de status
create or replace function public.sync_pothole_resolved_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'fixed' then
    if tg_op = 'INSERT' then
      new.resolved_at := coalesce(new.resolved_at, now());
    elsif old.status is distinct from 'fixed' or new.resolved_at is null then
      new.resolved_at := coalesce(new.resolved_at, now());
    end if;
  elsif new.status = 'open' then
    new.resolved_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_pothole_resolved_at on public.potholes;
create trigger trg_sync_pothole_resolved_at
before insert or update of status, resolved_at on public.potholes
for each row
execute function public.sync_pothole_resolved_at();
