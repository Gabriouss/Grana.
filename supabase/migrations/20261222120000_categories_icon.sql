-- Arquivo de produção lido em 2026-12-22T17:25:17.029Z. Apenas arquivo, sem aplicação.
-- icon: text, nullable, sem default. Sem índices específicos ou triggers.
BEGIN;
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS icon text;
ALTER TABLE public.categories ALTER COLUMN icon DROP DEFAULT;
ALTER TABLE public.categories ALTER COLUMN icon DROP NOT NULL;
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_icon_len;
ALTER TABLE public.categories ADD CONSTRAINT categories_icon_len CHECK (((icon IS NULL) OR (((char_length(TRIM(BOTH FROM icon)) >= 1) AND (char_length(TRIM(BOTH FROM icon)) <= 40)) AND (icon ~ '^[a-z0-9_-]+$'::text))));
DROP FUNCTION IF EXISTS public.atualizar_categoria(uuid,text,text,text);
CREATE OR REPLACE FUNCTION public.atualizar_categoria(p_category_id uuid, p_old_name text, p_new_name text, p_color text, p_icon text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_icon text := nullif(trim(p_icon), '');
begin
  if v_user is null or not public.tem_direito_acesso() then
    raise exception 'Acesso não autorizado' using errcode = '42501';
  end if;
  if p_new_name is null
     or p_color is null
     or char_length(trim(p_new_name)) not between 1 and 60
     or char_length(p_color) > 9
     or (
       v_icon is not null
       and (
         char_length(v_icon) not between 1 and 40
         or v_icon !~ '^[a-z0-9_-]+$'
       )
     ) then
    raise exception 'Categoria inválida' using errcode = '22023';
  end if;

  perform 1 from public.categories c
  where c.id = p_category_id and c.user_id = v_user and c.name = p_old_name
  for update;
  if not found then
    raise exception 'Categoria não encontrada' using errcode = 'P0002';
  end if;

  update public.categories
  set name = trim(p_new_name),
      color = p_color,
      icon = coalesce(nullif(trim(p_icon), ''), icon)
  where id = p_category_id and user_id = v_user;

  update public.transactions
  set category = trim(p_new_name), color = p_color
  where user_id = v_user and category = p_old_name;

  update public.bills
  set category = trim(p_new_name), color = p_color
  where user_id = v_user and category = p_old_name;

  update public.budgets
  set category = trim(p_new_name), color = p_color
  where user_id = v_user and category = p_old_name;
end;
$function$
;
ALTER FUNCTION public.atualizar_categoria(uuid,text,text,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.atualizar_categoria(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_categoria(uuid,text,text,text,text) TO authenticated, service_role;
COMMIT;
