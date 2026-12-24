-- VOLTA de 20261224140000_leads_aviso_iphone.sql. NÃO é migration: só se roda
-- à mão, com o ok do Gabriel (ou pela ordem que já o prevê em caso de falha na
-- conferência), num lote e numa transação só.
--
-- Desfaz tudo o que a migration criou: o job de limpeza, as duas funções e as
-- duas tabelas. ATENÇÃO: apaga os contatos guardados. Se já houver contatos
-- reais, exporte antes (select * from public.leads) e guarde fora do git.
--
-- Não mexe em nenhum outro job, função ou tabela. Reaplicável.
-- A Edge Function registrar-lead sai à parte (supabase functions delete
-- registrar-lead); sem a tabela e a função SQL ela só responde 500.

begin;
set local lock_timeout = '5s';

select cron.unschedule(jobid) from cron.job where jobname = 'grana-limpa-leads';
drop function if exists public.leads_limpar(timestamptz);
drop function if exists public.registrar_lead(text, text, text, text, boolean, text, jsonb, text, text);
drop table if exists public.leads_limite;
drop table if exists public.leads;

commit;
