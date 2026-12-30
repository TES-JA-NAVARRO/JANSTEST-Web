-- JANSTEST · Ejecutar UNA vez en Supabase: SQL Editor > New query > Run
-- Proyecto: https://uzkjrswxjrjfoverzrdw.supabase.co
-- Crea perfiles + datos por categoría con RLS. El primer usuario registrado
-- queda administrador (regístrate tú primero, José, antes de compartir).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  nombre text not null default '',
  email text not null default '',
  admin boolean not null default false,
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create table if not exists public.datos_categoria (
  user_id uuid not null references public.profiles(id) on delete cascade,
  categoria text not null,
  historial jsonb not null default '[]'::jsonb,
  errores jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now(),
  primary key (user_id, categoria)
);

alter table public.profiles enable row level security;
alter table public.datos_categoria enable row level security;

create or replace function public.es_admin()
returns boolean language sql security definer set search_path = public stable as $$
  select coalesce((select admin from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.cuenta_activa()
returns boolean language sql security definer set search_path = public stable as $$
  select coalesce((select activo from public.profiles where id = auth.uid()), false);
$$;

-- Perfil automático al registrarse; el primero es administrador.
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, nombre, email, admin)
  values (
    new.id,
    lower(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1))),
    coalesce(new.raw_user_meta_data->>'nombre', ''),
    coalesce(new.email, ''),
    not exists (select 1 from public.profiles)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists al_registrarse on auth.users;
create trigger al_registrarse
  after insert on auth.users
  for each row execute function public.crear_perfil();

-- Nadie se hace admin ni se reactiva solo; solo un admin puede tocar eso.
create or replace function public.proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    new.admin := old.admin;
    new.activo := old.activo;
    new.id := old.id;
  end if;
  return new;
end;
$$;

drop trigger if exists proteger_perfil on public.profiles;
create trigger proteger_perfil
  before update on public.profiles
  for each row execute function public.proteger_perfil();

drop policy if exists "perfil propio o admin" on public.profiles;
create policy "perfil propio o admin" on public.profiles
  for select using (id = auth.uid() or public.es_admin());

drop policy if exists "editar perfil propio o admin" on public.profiles;
create policy "editar perfil propio o admin" on public.profiles
  for update using (id = auth.uid() or public.es_admin())
  with check (id = auth.uid() or public.es_admin());

drop policy if exists "admin borra perfiles" on public.profiles;
create policy "admin borra perfiles" on public.profiles
  for delete using (public.es_admin() and id <> auth.uid());

drop policy if exists "datos propios" on public.datos_categoria;
create policy "datos propios" on public.datos_categoria
  for all using (user_id = auth.uid() and public.cuenta_activa())
  with check (user_id = auth.uid() and public.cuenta_activa());

drop policy if exists "admin lee datos" on public.datos_categoria;
create policy "admin lee datos" on public.datos_categoria
  for select using (public.es_admin());

-- Comprobar usuario libre sin exponer la tabla.
create or replace function public.usuario_disponible(u text)
returns boolean language sql security definer set search_path = public stable as $$
  select not exists (select 1 from public.profiles where username = lower(u));
$$;
grant execute on function public.usuario_disponible(text) to anon, authenticated;

-- Permisos de tabla para la API (PostgREST). Sin esto, aunque las tablas
-- existan y RLS esté bien, la web recibe «permission denied for table
-- profiles» al leer el perfil tras registrarse/entrar. RLS sigue mandando:
-- cada usuario solo ve y toca lo suyo (y el admin, todo).
grant usage on schema public to anon, authenticated;
grant select, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.datos_categoria to authenticated;
grant execute on function public.es_admin() to authenticated;
grant execute on function public.cuenta_activa() to authenticated;
notify pgrst, 'reload schema';

-- OPCIONAL pero recomendado para que el registro entre al momento sin
-- confirmar correo: Authentication > Sign In / Providers > Email >
-- desactivar "Confirm email". Si lo dejas activado, cada usuario debe
-- confirmar desde su correo antes de entrar.
