-- Energiebilanz v0.73: einmalig im Supabase SQL Editor ausführen (New query → einfügen → Run).
-- Neue Spalte im Ladebuch: davon Solarstrom in kWh (Anker-App „Erneuerbare Energie“ je Sitzung, optional). Damit rechnet
-- die App den Netzanteil des Autos im Allgemeinstrom gemessen statt geschätzt. Mehrfaches Ausführen ist unschädlich.
alter table charge_log add column if not exists solar_kwh numeric;
alter table charge_log drop constraint if exists charge_log_solar_check;
alter table charge_log add constraint charge_log_solar_check check (solar_kwh is null or (solar_kwh >= 0 and solar_kwh <= kwh + 0.001));
notify pgrst, 'reload schema';
-- Kontrolle: „solar_kwh | numeric“
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'charge_log' and column_name = 'solar_kwh';
