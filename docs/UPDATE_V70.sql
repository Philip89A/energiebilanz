-- Energiebilanz v0.70: einmalig im Supabase SQL Editor ausführen (New query → einfügen → Run).
-- Neue Spalte im Fahrzeugbuch: Akkustand in Prozent beim Kilometerstand (optional, Tavascan). Damit rechnet die App
-- km je % Akku und Verbrauch auch zwischen zwei Ladungen. Bestehende Werte bleiben unverändert. Mehrfaches Ausführen ist unschädlich.
alter table car_log add column if not exists soc smallint;
alter table car_log drop constraint if exists car_log_soc_check;
alter table car_log add constraint car_log_soc_check check (soc is null or soc between 0 and 100);
notify pgrst, 'reload schema';
-- Kontrolle: „soc | smallint“
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'car_log' and column_name = 'soc';
