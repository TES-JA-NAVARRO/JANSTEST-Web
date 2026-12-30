-- JANSTEST · Arreglo de permisos (ejecutar UNA vez en Supabase SQL Editor > Run)
-- Las tablas profiles/datos_categoria ya existen; falta dar permiso de tabla
-- a los roles de la API. Sin esto la web recibe «permission denied for table
-- profiles» tras registrarse y no puede cargar el perfil. RLS sigue activo:
-- cada usuario solo accede a lo suyo.
grant usage on schema public to anon, authenticated;
grant select, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.datos_categoria to authenticated;
grant execute on function public.usuario_disponible(text) to anon, authenticated;
grant execute on function public.es_admin() to authenticated;
grant execute on function public.cuenta_activa() to authenticated;
notify pgrst, 'reload schema';
