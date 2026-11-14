begin;
-- One SELECT creates the entire bounded export under one PostgreSQL statement
-- snapshot. It cannot mix records from separate offset-page transactions.
create function public.export_snapshot(p_table text,p_options jsonb default '{}') returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare source text; clause text:=''; sorting text; column_name text; kind text; item jsonb; ordinal integer:=0;
  column_type text; value_sql text; conditions text[]:=array[]::text[]; search_conditions text[]:=array[]::text[];
  pattern text; answer jsonb; relation regclass;
begin
  if not private.is_admin() then raise exception 'Administrator access required' using errcode='42501'; end if;
  if p_table not in ('truck_overview','dispatch_overview','service_overview','attendance_overview','attendance_in_period') then raise exception 'Unsupported export source'; end if;
  if octet_length(p_options::text)>16384 then raise exception 'Export options are too large'; end if;
  relation:=case when p_table='attendance_in_period' then 'public.attendance_overview'::regclass else ('public.'||p_table)::regclass end;
  source:=case when p_table='attendance_in_period' then format('public.attendance_in_period(%L::date,%L::date)',p_options->'rpcParams'->>'p_from',p_options->'rpcParams'->>'p_to')
    else format('public.%I',p_table) end;
  for item in select value from jsonb_array_elements(coalesce(p_options->'filters','[]')) loop
    kind:=item->>0; column_name:=item->>1;
    select format_type(atttypid,atttypmod) into column_type from pg_attribute where attrelid=relation and attname=column_name and attnum>0 and not attisdropped;
    if column_type is null or kind not in ('eq','neq','gte','gt','lte','lt','in','is','notNull') then raise exception 'Unsupported export filter'; end if;
    value_sql:=format('($1->''filters''->%s->>2)::%s',ordinal,column_type);
    if kind in ('is','notNull') then
      if kind='is' and item->2<>'null'::jsonb then raise exception 'Only NULL is supported for is filters'; end if;
      conditions:=array_append(conditions,format('%I is %snull',column_name,case when kind='notNull' then 'not ' else '' end));
    elsif kind='in' then
      if jsonb_typeof(item->2)<>'array' then raise exception 'Invalid in filter'; end if;
      conditions:=array_append(conditions,format('%I in (select value::%s from jsonb_array_elements_text($1->''filters''->%s->2))',column_name,column_type,ordinal));
    else
      conditions:=array_append(conditions,format('%I %s %s',column_name,case kind when 'eq' then '=' when 'neq' then '<>' when 'gte' then '>=' when 'gt' then '>' when 'lte' then '<=' else '<' end,value_sql));
    end if;
    ordinal:=ordinal+1;
  end loop;
  if length(trim(coalesce(p_options->>'search','')))>0 then
    pattern:='%'||replace(replace(replace(p_options->>'search',E'\\',E'\\\\'),'%',E'\\%'),'_',E'\\_')||'%';
    for column_name in select jsonb_array_elements_text(coalesce(p_options->'searchColumns',jsonb_build_array(p_options->>'searchColumn'))) loop
      if not exists(select 1 from pg_attribute where attrelid=relation and attname=column_name and attnum>0 and not attisdropped) then raise exception 'Unsupported search column'; end if;
      search_conditions:=array_append(search_conditions,format('%I::text ilike %L',column_name,pattern));
    end loop;
    if cardinality(search_conditions)>0 then conditions:=array_append(conditions,'('||array_to_string(search_conditions,' or ')||')'); end if;
  end if;
  if cardinality(conditions)>0 then clause:=' where '||array_to_string(conditions,' and '); end if;
  column_name:=coalesce(nullif(p_options->>'order',''),'created_at');
  if not exists(select 1 from pg_attribute where attrelid=relation and attname=column_name and attnum>0 and not attisdropped) then raise exception 'Unsupported export ordering'; end if;
  sorting:=format(' order by %I %s,id',column_name,case when coalesce((p_options->>'ascending')::boolean,false) then 'asc' else 'desc' end);
  execute 'select coalesce(jsonb_agg(row_to_json(export_row)),''[]''::jsonb) from (select * from '||source||clause||sorting||' limit 50001) export_row'
    into answer using p_options;
  if jsonb_array_length(answer)>50000 then raise exception 'Export exceeds 50,000 records. Narrow the date range'; end if;
  return jsonb_build_object('rows',answer,'snapshot_at',statement_timestamp(),'timezone','Asia/Manila');
end $$;
revoke all on function public.export_snapshot(text,jsonb) from public,anon;
grant execute on function public.export_snapshot(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
