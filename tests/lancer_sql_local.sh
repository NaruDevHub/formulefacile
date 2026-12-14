cd /mnt/user-data/outputs/formule-fr
P="psql -h /tmp/pgtest -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists ff" -c "create database ff" 2>/dev/null
$P -d ff -f tests/00_faux_supabase.sql 2>/dev/null; $P -d ff -f tests/01_ancien_schema.sql >/dev/null 2>/tmp/old.err || cat /tmp/old.err
$P -d ff <<'EOS'
insert into auth.users(id,email,created_at) values
 ('00000000-0000-0000-0000-000000000001','admin@x.fr', now()-interval '2 years 6 months'),
 ('00000000-0000-0000-0000-000000000002','alice@x.fr', now()-interval '1 year'),
 ('00000000-0000-0000-0000-000000000003','bob@x.fr', now()-interval '40 days'),
 ('00000000-0000-0000-0000-000000000004','carl@x.fr', now()-interval '10 days');
delete from public.profiles where id='00000000-0000-0000-0000-000000000004';
update public.profiles set role='admin', pseudo='Naru', avatar='a1.svg' where id='00000000-0000-0000-0000-000000000001';
update public.profiles set pseudo='Alice', avatar='a2.svg', plan='annuel', statut='active' where id='00000000-0000-0000-0000-000000000002';
update public.profiles set pseudo='Bob', avatar='a3.svg', plan='mensuel', statut='active' where id='00000000-0000-0000-0000-000000000003';
insert into public.stats_mensuelles(user_id,mois,n) values ('00000000-0000-0000-0000-000000000002','2026-09-01',10),('00000000-0000-0000-0000-000000000003','2026-09-01',12);
insert into public.annonces(titre,texte) values ('Ancienne','Texte ancien');
EOS
$P -d ff -f sql/01_migration.sql >/dev/null 2>/tmp/mig.err && echo "migration ok" || { echo MIG KO; tail /tmp/mig.err; }
$P -d ff -f tests/02_scenarios.sql 2>&1 | grep -E "NOTICE:  OK|ÉCHEC|ERROR" | sed 's/psql:tests.02_scenarios.sql:[0-9]*: //'
$P -d ff -f sql/07_fondateur.sql >/dev/null 2>/tmp/f07.err && echo "07 fondateur ok" || { echo 07 KO; tail /tmp/f07.err; }
$P -d ff -f tests/03_fondateur.sql 2>&1 | grep -E "NOTICE:  OK|ÉCHEC|ERROR" | sed 's/psql:tests.03_fondateur.sql:[0-9]*: //'
$P -d ff -f sql/08_formulasnap.sql >/dev/null 2>/tmp/f08.err && echo "08 formulasnap ok" || { echo 08 KO; tail /tmp/f08.err; }
$P -d ff -f sql/08_formulasnap.sql >/dev/null 2>/tmp/f08b.err && echo "08 rejouée sans erreur (idempotente)" || { echo 08 rejeu KO; tail /tmp/f08b.err; }
$P -d ff -f tests/04_formulasnap.sql 2>&1 | grep -E "NOTICE:  OK|ÉCHEC|ERROR" | sed 's/psql:tests.04_formulasnap.sql:[0-9]*: //'
