-- Adiciona coluna city em potholes e preenche relatos existentes a partir de street_address
alter table public.potholes
  add column if not exists city text null;

create index if not exists idx_potholes_city
  on public.potholes (city);

update public.potholes
set city = nullif(
  trim(
    split_part(
      street_address,
      ' — ',
      array_length(string_to_array(street_address, ' — '), 1)
    )
  ),
  ''
)
where city is null
  and street_address is not null
  and position(' — ' in street_address) > 0
  and trim(
    split_part(
      street_address,
      ' — ',
      array_length(string_to_array(street_address, ' — '), 1)
    )
  ) not in (
    'Região detectada por GPS',
    'Cidade não informada',
    'Sua cidade',
    'Via localizada no mapa',
    'Localização detectada por GPS'
  );
