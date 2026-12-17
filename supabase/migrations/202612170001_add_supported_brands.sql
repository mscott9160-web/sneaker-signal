-- More brands for the release desk. Each brand is also its own official retailer, under the same
-- name. Keep the slugs in step with officialHosts in src/draft-import.ts; a unit test checks them.
with added (name, slug, official_us_url) as (
  values
    ('ASICS', 'asics', 'https://www.asics.com/us/en-us/'),
    ('PUMA', 'puma', 'https://us.puma.com/us/en'),
    ('Reebok', 'reebok', 'https://www.reebok.com/'),
    ('Converse', 'converse', 'https://www.converse.com/'),
    ('Vans', 'vans', 'https://www.vans.com/en-us'),
    ('HOKA', 'hoka', 'https://www.hoka.com/en/us/'),
    ('On', 'on', 'https://www.on.com/en-us/'),
    ('Salomon', 'salomon', 'https://www.salomon.com/en-us')
), new_brands as (
  insert into public.brands (name, slug, official_us_url)
  select name, slug, official_us_url from added
  on conflict do nothing
)
insert into public.retailers (name, official_us_url)
select name, official_us_url from added
on conflict do nothing;
