-- Energiebilanz v0.68: einmalig im Supabase SQL Editor ausführen (New query → einfügen → Run).
-- Neue Spalten im Ladebuch: Akkustand vorher und nachher in Prozent (optional). Damit rechnet die App den Verbrauch
-- je Abschnitt und den Ladeverlust je Ladung genau. Bestehende Werte bleiben unverändert. Mehrfaches Ausführen ist unschädlich.
alter table charge_log add column if not exists soc_from smallint;
alter table charge_log add column if not exists soc_to smallint;
alter table charge_log drop constraint if exists charge_log_soc_check;
alter table charge_log add constraint charge_log_soc_check check (
  (soc_from is null or soc_from between 0 and 100) and (soc_to is null or soc_to between 0 and 100)
  and (soc_from is null or soc_to is null or soc_to > soc_from));
notify pgrst, 'reload schema';
-- Kontrolle: zwei Zeilen „soc_from | smallint“ und „soc_to | smallint“
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'charge_log' and column_name in ('soc_from', 'soc_to') order by 1;
