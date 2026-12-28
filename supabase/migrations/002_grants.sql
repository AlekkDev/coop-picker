-- Grant table & sequence privileges for Supabase anon, authenticated, and service_role
grant usage on schema public to anon, authenticated, service_role;

grant select on public.catalog_items to anon, authenticated;
grant all on public.catalog_items to service_role;

grant select, insert, update on public.lobbies to anon, authenticated;
grant all on public.lobbies to service_role;

grant select, insert, update, delete on public.lobby_votes to anon, authenticated;
grant all on public.lobby_votes to service_role;

grant usage, select on all sequences in schema public to anon, authenticated, service_role;
