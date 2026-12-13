-- Energiebilanz v0.71: einmalig im Supabase SQL Editor ausführen (New query → einfügen → Run).
-- Neue Spalte im Ladebuch: Ladedauer in Minuten (aktive Ladezeit, optional). Damit zeigt die App die Ø Ladeleistung je
-- Ladung und den Ladeverlust abhängig von der Leistung. Bestehende Werte bleiben unverändert. Mehrfaches Ausführen ist unschädlich.
alter table charge_log add column if not exists duration_min integer;
alter table charge_log drop constraint if exists charge_log_duration_check;
alter table charge_log add constraint charge_log_duration_check check (duration_min is null or (duration_min > 0 and duration_min < 6000));
notify pgrst, 'reload schema';
-- Kontrolle: „duration_min | integer“
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'charge_log' and column_name = 'duration_min';
