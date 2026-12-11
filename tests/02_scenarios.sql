-- Scénarios automatiques (base de TEST locale uniquement). Chaque "assert" lève une erreur si faux.
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'ÉCHEC : %', msg; else raise notice 'OK    : %', msg; end if; end $$;

-- Comptes de test (admin existant = ...01, Alice annuelle = ...02, Bob mensuel = ...03)
insert into auth.users(id,email,created_at) values
 ('00000000-0000-0000-0000-000000000005','dina@x.fr', now()-interval '1 day'),
 ('00000000-0000-0000-0000-000000000006','eric@x.fr', now()-interval '3 hours')
on conflict do nothing;
update public.profiles set pseudo='Dina', avatar='a4.svg' where id='00000000-0000-0000-0000-000000000005';
update public.profiles set pseudo='Eric', avatar='a5.svg' where id='00000000-0000-0000-0000-000000000006';
select pg_temp.ok((select count(*) from public.profiles)= (select count(*) from auth.users), 'chaque compte a un profil (trigger + rattrapage)');

-- ===== Quotas =====
select pg_temp.ok(public.utiliser_quota('t', current_date, 3)=1 and public.utiliser_quota('t', current_date, 3)=2 and public.utiliser_quota('t', current_date, 3)=3 and public.utiliser_quota('t', current_date, 3)=-1, 'quota : 3 passent, le 4e est refusé');
select public.rendre_quota('t', current_date);
select pg_temp.ok(public.utiliser_quota('t', current_date, 3)=3, 'quota : un essai rendu est de nouveau disponible');
select pg_temp.ok(public.debit_ok('r',2,60) and public.debit_ok('r',2,60) and not public.debit_ok('r',2,60), 'débit : 3e requête de la fenêtre refusée');
select pg_temp.ok(public.budget_ok(current_date,2) and public.budget_ok(current_date,2) and not public.budget_ok(current_date,2), 'budget global : plafond respecté');

-- ===== Classement : anti-triche =====
select pg_temp.ok(public.compter_utilisation('00000000-0000-0000-0000-000000000005','h1'), 'classement : 1re demande comptée');
select pg_temp.ok(not public.compter_utilisation('00000000-0000-0000-0000-000000000005','h1'), 'classement : même question le même jour = pas comptée');
do $$ declare i int; c int := 0; begin
  for i in 1..320 loop if public.compter_utilisation('00000000-0000-0000-0000-000000000006','x'||i) then c := c+1; end if; end loop;
  perform pg_temp.ok(c = 300, 'classement : plafond de 300 par jour (compté ' || c || ')');
end $$;

-- ===== Mois précédent : Eric 1er (gratuit), Dina 2e, Bob 3e, Alice annuelle 4e, Admin gros score mais hors concours =====
do $$ declare m date := (public.mois_paris() - interval '1 month')::date; begin
  delete from public.stats_mensuelles where mois = m;
  delete from public.mois_finalises where mois = m;
  delete from public.classements_finaux where mois = m;
  insert into public.stats_mensuelles(user_id,mois,n,maj) values
   ('00000000-0000-0000-0000-000000000001', m, 500, now()),
   ('00000000-0000-0000-0000-000000000006', m, 80, now()),
   ('00000000-0000-0000-0000-000000000005', m, 70, now()),
   ('00000000-0000-0000-0000-000000000003', m, 70, now()+interval '1 minute'),
   ('00000000-0000-0000-0000-000000000002', m, 60, now());
end $$;
select pg_temp.ok((select pseudo from public.classement_brut((public.mois_paris() - interval '1 month')::date) where rang=1)='Eric', 'classement : Eric 1er, admin hors concours');
select pg_temp.ok((select pseudo from public.classement_brut((public.mois_paris() - interval '1 month')::date) where rang=3)='Bob', 'classement : égalité départagée (Dina a atteint 70 avant Bob)');
select pg_temp.ok((select rang from public.classement_brut((public.mois_paris() - interval '1 month')::date) where pseudo='Naru') is null, 'classement : admin sans rang');

select public.tick();
select pg_temp.ok((select statut from public.recompenses where user_id='00000000-0000-0000-0000-000000000006')='active', 'lot : Eric (gratuit) -> récompense active immédiatement');
select pg_temp.ok((select fin - debut from public.recompenses where user_id='00000000-0000-0000-0000-000000000006') = interval '14 days', 'lot : durée 14 jours');
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000006' and titre like '%première place%')=1, 'message 1re place envoyé une fois');
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000006' and titre like '%démarre%')=0, 'pas de 2e message de démarrage pour Eric');
select pg_temp.ok((select count(*) from public.messages where titre like '%deuxième%' and user_id='00000000-0000-0000-0000-000000000005')=1, 'message 2e place');
select pg_temp.ok((select count(*) from public.messages where titre like '%troisième%' and user_id='00000000-0000-0000-0000-000000000003')=1, 'message 3e place');
select pg_temp.ok((select count(*) from public.recompenses where user_id='00000000-0000-0000-0000-000000000001')=0, 'admin : aucun lot');
select pg_temp.ok(public.badges_calcules('00000000-0000-0000-0000-000000000006') @> array['top1']::text[], 'badge TOP #1 pour Eric (mois suivant)');
select pg_temp.ok(public.badges_calcules('00000000-0000-0000-0000-000000000002') @> array['premium_annuel']::text[] and not public.badges_calcules('00000000-0000-0000-0000-000000000002') @> array['top1']::text[], 'badge premium annuel (étoile dorée)');
select pg_temp.ok(public.badges_calcules('00000000-0000-0000-0000-000000000003') @> array['premium_mensuel','top3']::text[], 'Bob : premium mensuel + TOP #3');

-- idempotence : relancer ne duplique rien
select public.tick(); select public.tick();
select public.finaliser_classement((public.mois_paris() - interval '1 month')::date);
select pg_temp.ok((select count(*) from public.recompenses where user_id='00000000-0000-0000-0000-000000000006')=1, 'idempotence : un seul lot');
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000006' and titre like '%première place%')=1, 'idempotence : un seul message');

-- ===== Lots en file / annuelle en réserve =====
-- Alice (annuelle) gagne : lot en réserve, pas actif
do $$ declare m date := (public.mois_paris() - interval '2 months')::date; begin
  delete from public.mois_finalises where mois = m; delete from public.classements_finaux where mois = m; delete from public.stats_mensuelles where mois = m;
  insert into public.stats_mensuelles(user_id,mois,n) values ('00000000-0000-0000-0000-000000000002', m, 9);
end $$;
select public.finaliser_classement((public.mois_paris() - interval '2 months')::date, false);
select pg_temp.ok((select statut from public.recompenses where user_id='00000000-0000-0000-0000-000000000002')='reserve', 'annuel : lot mis en réserve');
select pg_temp.ok((select texte from public.messages where user_id='00000000-0000-0000-0000-000000000002' and titre like '%première%') like '%annuel%', 'annuel : message variante réserve');
select public.activer_recompenses();
select pg_temp.ok((select statut from public.recompenses where user_id='00000000-0000-0000-0000-000000000002')='reserve', 'annuel : reste en réserve tant que l''annuel est actif');
update public.profiles set plan='gratuit', statut='canceled' where id='00000000-0000-0000-0000-000000000002';
select public.activer_recompenses();
select pg_temp.ok((select statut from public.recompenses where user_id='00000000-0000-0000-0000-000000000002')='active', 'annuel terminé : le lot démarre automatiquement');
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000002' and titre like '%démarre%')=1, 'message de démarrage envoyé');
select public.activer_recompenses();
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000002' and titre like '%démarre%')=1, 'message de démarrage non dupliqué');
-- files : Eric gagne un 2e mois d'affilée pendant son lot -> en attente
do $$ declare m date := (public.mois_paris() - interval '3 months')::date; begin
  delete from public.mois_finalises where mois = m; delete from public.stats_mensuelles where mois = m;
  insert into public.stats_mensuelles(user_id,mois,n) values ('00000000-0000-0000-0000-000000000006', m, 9);
end $$;
select public.finaliser_classement((public.mois_paris() - interval '3 months')::date, false);
select pg_temp.ok((select count(*) from public.recompenses where user_id='00000000-0000-0000-0000-000000000006' and statut='reserve')=1, 'file : 2e victoire en attente, jamais perdue');
update public.recompenses set fin = now() - interval '1 minute' where user_id='00000000-0000-0000-0000-000000000006' and statut='active';
select public.activer_recompenses();
select pg_temp.ok((select count(*) from public.recompenses where user_id='00000000-0000-0000-0000-000000000006' and statut='active')=1 and (select count(*) from public.recompenses where user_id='00000000-0000-0000-0000-000000000006' and statut='terminee')=1, 'file : le suivant démarre quand le premier se termine');

-- ===== Messagerie =====
select public.envoyer_admin('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005','Salut','Message admin 1');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select pg_temp.ok(public.repondre('Ma réponse') is not null, 'messagerie : 1re réponse acceptée');
do $$ begin begin perform public.repondre('Deuxième'); raise exception 'AURAIT_DU_ECHOUER'; exception when others then
  if sqlerrm <> 'REPONSE_INTERDITE' then raise; end if; end; raise notice 'OK    : messagerie : 2e réponse refusée'; end $$;
reset role;
select public.envoyer_admin('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005','Re','Message admin 2');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select pg_temp.ok(public.repondre('Réponse 2') is not null, 'messagerie : nouveau droit après un nouveau message admin');
-- un utilisateur sans conversation ne peut pas écrire
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
do $$ begin begin perform public.repondre('Je démarre'); raise exception 'AURAIT_DU_ECHOUER'; exception when others then
  if sqlerrm <> 'REPONSE_INTERDITE' then raise; end if; end; raise notice 'OK    : messagerie : impossible de démarrer une conversation'; end $$;
-- lecture : seulement ses messages
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select pg_temp.ok((select count(*) from public.messages)= (select count(*) from public.mes_messages(50)), 'RLS : je ne vois que mes messages');
select pg_temp.ok((select (public.compteurs()->>'non_lus')::int) = 3, 'compteurs : non lus = 3 (2 admin + 1 rang)');
select pg_temp.ok((select (public.compteurs()->>'non_lus_dores')::int) = 1, 'compteurs : 1 doré (2e place)');
select public.marquer_lu((select id from public.mes_messages(50) where auteur <> 'utilisateur' limit 1));
select pg_temp.ok((select (public.compteurs()->>'non_lus')::int) = 2, 'lecture message par message');
-- l'utilisateur ne peut pas se mettre admin / lire les autres tables
do $$ begin begin update public.profiles set role='admin' where id='00000000-0000-0000-0000-000000000005'; raise exception 'AURAIT_DU_ECHOUER';
  exception when insufficient_privilege then raise notice 'OK    : impossible de modifier son profil depuis le site'; end; end $$;
do $$ begin begin perform * from public.conversations; raise exception 'AURAIT_DU_ECHOUER';
  exception when insufficient_privilege then raise notice 'OK    : conversations inaccessibles en direct'; end; end $$;
do $$ begin begin perform public.envoyer_admin('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000006','x','y'); raise exception 'AURAIT_DU_ECHOUER';
  exception when insufficient_privilege then raise notice 'OK    : un utilisateur ne peut pas appeler envoyer_admin'; end; end $$;
reset role;

-- ===== Public (anon) : aucune fuite =====
set role anon;
select pg_temp.ok(public.profil_public('alice') is not null, 'profil public lisible par anon');
select pg_temp.ok(not (public.profil_public('alice')::text ~* '(email|@x\.fr|stripe|"id")'), 'profil public : aucun email / stripe / id');
select pg_temp.ok(not (select to_jsonb(c)::text ~* '(@x\.fr|user_id|email)' from public.classement_mois((public.mois_paris() - interval '1 month')::date) c limit 1), 'classement public : pas de donnée privée');
do $$ begin begin perform * from public.profiles; raise exception 'AURAIT_DU_ECHOUER';
  exception when insufficient_privilege then raise notice 'OK    : profiles illisible par anon'; end; end $$;
do $$ begin begin perform * from public.annonces; raise exception 'AURAIT_DU_ECHOUER';
  exception when insufficient_privilege then raise notice 'OK    : annonces illisible en direct'; end; end $$;
select pg_temp.ok((select count(*) from public.liste_nouveautes(10)) >= 1, 'nouveautés lisibles via la fonction');
reset role;
select pg_temp.ok((select auteur_pseudo from public.liste_nouveautes(10) where titre='Ancienne') is null, 'ancienne annonce sans auteur -> Équipe FormuleFacile');

-- ===== Badges manuels =====
select pg_temp.ok((select (public.gerer_badges('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006', array['actif','fidele'])->'ajoutes') = '["actif","fidele"]'::jsonb), 'badges : ajout actif + fidèle');
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000006' and titre='Nouveaux badges !')=1, 'badges : un seul message groupé');
select pg_temp.ok((select texte from public.messages where titre='Nouveaux badges !') like E'%Membre fidèle%\n%Utilisateur actif%', 'badges : texte groupé');
select public.gerer_badges('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006', array['actif']);
select pg_temp.ok((select count(*) from public.messages where user_id='00000000-0000-0000-0000-000000000006' and titre like '%badge%')=1, 'badges : le retrait n''envoie rien');
select pg_temp.ok((select count(*) from public.badges_journal where user_id='00000000-0000-0000-0000-000000000006')=3, 'badges : journal d''audit (2 ajouts + 1 retrait)');
do $$ begin begin perform public.gerer_badges('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000006', array['actif']); raise exception 'AURAIT_DU_ECHOUER';
  exception when others then if sqlerrm<>'INTERDIT' then raise; end if; raise notice 'OK    : seul un admin peut gérer les badges'; end; end $$;

-- ===== Message général + emails =====
select pg_temp.ok(public.envoyer_general('00000000-0000-0000-0000-000000000001','Info','Texte général') = 6, 'général : 6 destinataires');
select pg_temp.ok(public.envoyer_general('00000000-0000-0000-0000-000000000001','Info','Texte général') = 0, 'général : renvoi identique du jour ignoré');
select pg_temp.ok((select count(*) from public.emails_a_envoyer where statut='attente') > 0, 'emails : file remplie par le déclencheur');
update public.profiles set notifs_email=false where id='00000000-0000-0000-0000-000000000003';
select public.envoyer_general('00000000-0000-0000-0000-000000000001','Autre','Autre texte');
select pg_temp.ok(not exists (select 1 from public.emails_a_envoyer where user_id='00000000-0000-0000-0000-000000000003' and sujet='Autre'), 'emails : désinscrit = pas d''email non essentiel');
select pg_temp.ok((select count(*) from public.reserver_emails(3, 90))=3, 'emails : réservation par lots');
select public.marquer_email((select min(id) from public.emails_a_envoyer where statut='envoi'), false, 'boom');
select pg_temp.ok((select statut from public.emails_a_envoyer where erreur='boom')='attente', 'emails : échec -> nouvel essai programmé');
select pg_temp.ok((select count(*) from public.reserver_emails(50, 1)) <= 1, 'emails : plafond journalier respecté');
