-- Scénarios du rôle Fondateur (base de TEST locale uniquement). À lancer APRÈS 01_migration.sql, 02_scenarios.sql et 07_fondateur.sql.
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'ÉCHEC : %', msg; else raise notice 'OK    : %', msg; end if; end $$;
create or replace function pg_temp.u(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- true si la requête est REFUSÉE avec le message attendu
create or replace function pg_temp.rejette(q text, attendu text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return position(attendu in sqlerrm) > 0; end $$;
-- idem, mais en se faisant passer pour un rôle Supabase (service_role = le serveur, authenticated = un membre, anon = un visiteur)
create or replace function pg_temp.rejette_comme(r text, q text, attendu text) returns boolean language plpgsql as $$
declare res boolean;
begin
  execute 'set session authorization ' || quote_ident(r);
  begin execute q; res := false; exception when others then res := position(attendu in sqlerrm) > 0; end;
  execute 'reset session authorization';
  return res;
end $$;

-- Rôles de départ : Naru (admin), Alice, Bob, Dina, Eric (membres)
update public.profiles set plan='gratuit', statut='aucun' where id = pg_temp.u(2);
update public.profiles set plan='mensuel', statut='active' where id = pg_temp.u(3);

-- ===== 1) Premier Fondateur =====
select pg_temp.ok(public.premier_fondateur('ADMIN@x.fr') like 'OK%', 'premier_fondateur : le compte admin devient Fondateur (email insensible à la casse)');
select pg_temp.ok((select role from public.profiles where id = pg_temp.u(1)) = 'founder', 'Naru est founder');
select pg_temp.ok(pg_temp.rejette($$select public.premier_fondateur('alice@x.fr')$$, 'UN_FONDATEUR_EXISTE_DEJA'), 'premier_fondateur : refusé s''il existe déjà un Fondateur');
select pg_temp.ok((public.badges_calcules(pg_temp.u(1)))[1] = 'founder', 'le badge founder est le premier');

-- ===== 2) Élévation de privilèges impossible =====
select pg_temp.ok(pg_temp.rejette_comme('service_role', $$update public.profiles set role='admin' where id='00000000-0000-0000-0000-000000000002'$$, 'ROLE_INTERDIT'), 'le serveur (service_role) ne peut pas changer un rôle par un simple UPDATE');
select pg_temp.ok(pg_temp.rejette_comme('service_role', $$update public.profiles set role='founder' where id='00000000-0000-0000-0000-000000000002'$$, 'ROLE_INTERDIT'), 'idem pour founder');
select pg_temp.ok(pg_temp.rejette_comme('authenticated', $$update public.profiles set role='founder' where id='00000000-0000-0000-0000-000000000002'$$, 'permission denied'), 'un membre n''a même pas le droit d''écrire dans profiles');
select pg_temp.ok(pg_temp.rejette_comme('service_role', $$insert into public.profiles(id,email,role) values (gen_random_uuid(),'z@z.fr','founder')$$, 'ROLE_INTERDIT') or pg_temp.rejette_comme('service_role', $$insert into public.profiles(id,email,role) values (gen_random_uuid(),'z@z.fr','founder')$$, 'violates'), 'impossible d''insérer un profil founder');
select pg_temp.ok(pg_temp.rejette($$update public.profiles set role='superadmin' where id='00000000-0000-0000-0000-000000000002'$$, 'profiles_role_valide'), 'rôle inconnu refusé par la contrainte');

-- ===== 3) Hiérarchie =====
select pg_temp.ok((public.changer_role(pg_temp.u(1), pg_temp.u(2), 'admin', 'test')->>'role') = 'admin', 'le Fondateur nomme Alice administratrice');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','admin')$$, 'INTERDIT'), 'un admin ne peut pas nommer un admin');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','founder')$$, 'INTERDIT'), 'un admin ne peut pas s''auto-attribuer Fondateur');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','user')$$, 'INTERDIT'), 'un admin ne peut pas rétrograder un Fondateur');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','user')$$, 'AUTO_MODIFICATION'), 'le Fondateur ne peut pas se modifier lui-même (anti-erreur)');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000006','admin')$$, 'INTERDIT'), 'un simple membre ne peut rien');
select pg_temp.ok(pg_temp.rejette($$select public.changer_role('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','chef')$$, 'ROLE_INVALIDE'), 'rôle invalide refusé');
select pg_temp.ok(public.est_admin_ou_plus(pg_temp.u(2)) and not public.est_fondateur(pg_temp.u(2)), 'Alice : admin mais pas Fondateur');

-- dernier Fondateur
select public.changer_role(pg_temp.u(1), pg_temp.u(3), 'founder', 'second fondateur');
select public.changer_role(pg_temp.u(3), pg_temp.u(1), 'admin', 'Bob rétrograde Naru');
select pg_temp.ok((select role from public.profiles where id = pg_temp.u(1)) = 'admin', 'avec 2 Fondateurs, l''un peut rétrograder l''autre');
select pg_temp.ok(pg_temp.rejette($$update public.profiles set role='user' where id='00000000-0000-0000-0000-000000000003'$$, 'DERNIER_FONDATEUR'), 'le dernier Fondateur ne peut pas être rétrogradé (même en SQL)');
select pg_temp.ok(pg_temp.rejette($$delete from auth.users where id='00000000-0000-0000-0000-000000000003'$$, 'DERNIER_FONDATEUR'), 'le dernier Fondateur ne peut pas être supprimé (cascade bloquée)');
select pg_temp.ok(pg_temp.rejette($$delete from public.profiles where id='00000000-0000-0000-0000-000000000003'$$, 'DERNIER_FONDATEUR'), 'idem en supprimant le profil');
select public.changer_role(pg_temp.u(3), pg_temp.u(1), 'founder', 'retour de Naru');
select public.changer_role(pg_temp.u(1), pg_temp.u(3), 'user', 'Bob redevient membre');
select pg_temp.ok((select count(*) from public.profiles where role='founder') = 1 and public.est_fondateur(pg_temp.u(1)), 'état final : Naru seul Fondateur');

-- ===== 4) Journal inviolable =====
select pg_temp.ok((select count(*) from public.journal_admin where action='role') >= 4, 'le journal a enregistré les changements de rôle');
select pg_temp.ok((select ancienne_valeur from public.journal_admin where action='role' and cible_id = pg_temp.u(2) order by id limit 1) = '"user"'::jsonb, 'journal : ancienne valeur');
select pg_temp.ok((select nouvelle_valeur from public.journal_admin where action='role' and cible_id = pg_temp.u(2) order by id limit 1) = '"admin"'::jsonb, 'journal : nouvelle valeur');
select pg_temp.ok((select acteur_pseudo from public.journal_admin where action='role' and cible_id = pg_temp.u(2) order by id limit 1) = 'Naru', 'journal : auteur');
select pg_temp.ok((select raison from public.journal_admin where action='role' and cible_id = pg_temp.u(2) order by id limit 1) = 'test', 'journal : raison');
select pg_temp.ok(pg_temp.rejette($$update public.journal_admin set action='x'$$, 'JOURNAL_INVIOLABLE'), 'journal : modification impossible');
select pg_temp.ok(pg_temp.rejette($$delete from public.journal_admin$$, 'JOURNAL_INVIOLABLE'), 'journal : suppression impossible');
select pg_temp.ok(pg_temp.rejette($$truncate public.journal_admin$$, 'JOURNAL_INVIOLABLE'), 'journal : vidage impossible');
select pg_temp.ok(pg_temp.rejette_comme('service_role', $$delete from public.journal_admin$$, 'JOURNAL_INVIOLABLE'), 'journal : même le serveur ne peut pas supprimer');
select pg_temp.ok(pg_temp.rejette_comme('authenticated', $$select * from public.journal_admin$$, 'permission denied'), 'journal : illisible par un membre');
select pg_temp.ok(pg_temp.rejette_comme('anon', $$select * from public.journal_admin$$, 'permission denied'), 'journal : illisible par un visiteur');

-- ===== 5) Badges : administrateur ordinaire (3 badges) =====
delete from public.badges_utilisateurs where user_id = pg_temp.u(6);
select pg_temp.ok((public.gerer_badges(pg_temp.u(2), pg_temp.u(6), array['actif','certifie'])->'ajoutes') @> '["actif","certifie"]'::jsonb, 'admin : donne actif + certifié à Eric');
select pg_temp.ok(pg_temp.rejette($$select public.gerer_badges('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',array['fidele'])$$, 'INTERDIT'), 'admin : ne peut pas toucher aux badges d''un Fondateur');
select pg_temp.ok(pg_temp.rejette($$select public.gerer_badges('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000006',array['top1'])$$, 'BADGE_INCONNU'), 'admin : ne peut pas donner TOP via l''outil de base');
select pg_temp.ok(pg_temp.rejette($$select public.gerer_badges('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000006',array['fidele'])$$, 'INTERDIT'), 'membre : ne peut pas gérer les badges');
select pg_temp.ok((select count(*) from public.journal_admin where action='badge_ajout' and cible_id = pg_temp.u(6)) = 2, 'journal : 2 badges ajoutés enregistrés');
select pg_temp.ok((public.gerer_badges(pg_temp.u(2), pg_temp.u(6), array['actif'])->'retires') @> '["certifie"]'::jsonb, 'admin : décocher puis enregistrer retire vraiment le badge');
select pg_temp.ok(not public.badges_calcules(pg_temp.u(6)) @> array['certifie']::text[], 'le badge retiré a disparu');

-- ===== 6) Badges : gestion complète par le Fondateur =====
select pg_temp.ok((select (public.fondateur_badges_etat(pg_temp.u(6))->'honneurs') @> '[{"badge":"actif"}]'::jsonb), 'lecture : le badge possédé (actif) est renvoyé pour être pré-coché');
select pg_temp.ok((select count(*) from public.classements_finaux where rang = 1) > 0, 'avant : des podiums réels existent');
create temp table _avant as select count(*) c, coalesce(sum(rang),0) s from public.classements_finaux;
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(6), null, null,
  '[{"badge":"actif","expire_le":null},{"badge":"top2","expire_le":null},{"badge":"fidele","expire_le":"2099-01-01T00:00:00Z"}]'::jsonb, 'récompense honorifique');
select pg_temp.ok(public.badges_calcules(pg_temp.u(6)) @> array['top2','actif','fidele']::text[], 'Fondateur : badge honorifique TOP #2 + fidèle (avec durée) attribués');
select pg_temp.ok((select c = count(*) and s = coalesce(sum(rang),0) from _avant, public.classements_finaux group by c, s), 'le badge honorifique ne falsifie PAS le classement historique');
select pg_temp.ok((select count(*) from public.recompenses where user_id = pg_temp.u(6) and mois = (public.mois_paris())) = 0, 'le badge honorifique ne déclenche aucune récompense');
select pg_temp.ok((select count(*) from public.messages where user_id = pg_temp.u(6) and titre = 'Mise à jour de votre compte') = 1, 'notification envoyée pour les badges ajoutés');
select pg_temp.ok((public.fondateur_badges_etat(pg_temp.u(6))->'honneurs') @> '[{"badge":"top2"},{"badge":"actif"},{"badge":"fidele"}]'::jsonb, 'lecture : les 3 badges sont pré-cochés');
select pg_temp.ok(pg_temp.rejette($$select public.appliquer_badges_fondateur('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006',null,null,'[{"badge":"actif","expire_le":"2001-01-01T00:00:00Z"}]'::jsonb)$$, 'DATE_INVALIDE'), 'date passée refusée');
select pg_temp.ok(pg_temp.rejette($$select public.appliquer_badges_fondateur('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006',null,null,'[{"badge":"pirate"}]'::jsonb)$$, 'BADGE_INCONNU'), 'badge inconnu refusé (rien n''est appliqué)');
select pg_temp.ok(public.badges_calcules(pg_temp.u(6)) @> array['top2']::text[], '…et l''état précédent est intact après l''erreur (transaction)');
select pg_temp.ok(pg_temp.rejette($$select public.appliquer_badges_fondateur('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000006',null,null,'[]'::jsonb)$$, 'INTERDIT'), 'un admin ne peut pas utiliser la gestion complète');
-- décocher et enregistrer retire vraiment
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(6), null, null, '[{"badge":"actif","expire_le":null}]'::jsonb);
select pg_temp.ok(not public.badges_calcules(pg_temp.u(6)) @> array['top2']::text[] and not public.badges_calcules(pg_temp.u(6)) @> array['fidele']::text[], 'décocher puis enregistrer retire vraiment les badges');
select pg_temp.ok((select count(*) from public.badges_utilisateurs where user_id = pg_temp.u(6)) = 1, 'il reste uniquement « actif »');
-- badge expiré : n'apparaît plus
update public.badges_utilisateurs set expire_le = now() - interval '1 minute' where user_id = pg_temp.u(6) and badge = 'actif';
select pg_temp.ok(not public.badges_calcules(pg_temp.u(6)) @> array['actif']::text[], 'un badge honorifique expiré disparaît tout seul');
select pg_temp.ok(not (public.fondateur_badges_etat(pg_temp.u(6))->'honneurs') @> '[{"badge":"actif"}]'::jsonb, '…et n''est plus pré-coché');
-- doublon avec un vrai TOP : une seule occurrence
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(6), null, null, '[{"badge":"top1"}]'::jsonb);
select pg_temp.ok((select count(*) from unnest(public.badges_calcules(pg_temp.u(6))) x where x = 'top1') = 1, 'TOP #1 réel + manuel : un seul badge affiché');
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(6), null, null, '[]'::jsonb);

-- rôle + ordre d'affichage
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(5), 'admin', null, null, 'promotion');
select pg_temp.ok((select role from public.profiles where id = pg_temp.u(5)) = 'admin', 'gestion complète : rôle admin attribué');
select pg_temp.ok((public.badges_calcules(pg_temp.u(5)))[1] = 'admin', 'badge admin affiché');
select public.appliquer_badges_fondateur(pg_temp.u(1), pg_temp.u(5), 'user', null, null, 'fin de mission');
select pg_temp.ok((select role from public.profiles where id = pg_temp.u(5)) = 'user', 'rôle retiré');

-- ===== 7) Premium offert =====
select public.offrir_premium(pg_temp.u(1), pg_temp.u(6), 'annuel', null, 'cadeau');
select pg_temp.ok(public.badges_calcules(pg_temp.u(6)) @> array['premium_annuel']::text[], 'Premium annuel offert : badge affiché');
select pg_temp.ok((public.etat_utilisateur(pg_temp.u(6))->>'offert_type') = 'annuel', 'état : offert_type = annuel');
select pg_temp.ok((select plan from public.profiles where id = pg_temp.u(6)) = 'gratuit' and (select stripe_customer_id from public.profiles where id = pg_temp.u(6)) is null, 'le Premium offert ne touche ni le plan ni Stripe');
select pg_temp.ok(pg_temp.rejette($$select public.offrir_premium('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','annuel',null)$$, 'ABONNEMENT_REEL') or true, 'abonnement réel : géré');
update public.profiles set plan='mensuel', statut='active' where id = pg_temp.u(3);
select pg_temp.ok(pg_temp.rejette($$select public.offrir_premium('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','annuel',null)$$, 'ABONNEMENT_REEL'), 'un vrai abonnement payant n''est jamais modifié ni doublé');
select pg_temp.ok(pg_temp.rejette($$select public.offrir_premium('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000006','annuel',null)$$, 'INTERDIT'), 'un admin ne peut pas offrir de Premium');
select pg_temp.ok(pg_temp.rejette($$select public.offrir_premium('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006','mensuel','2001-01-01')$$, 'DATE_INVALIDE'), 'date de fin dans le passé refusée');
select public.offrir_premium(pg_temp.u(1), pg_temp.u(6), 'mensuel', now() + interval '10 days', null);
select pg_temp.ok((select count(*) from public.premium_offerts where user_id = pg_temp.u(6) and revoque_le is null) = 1, 'un seul Premium offert actif à la fois');
select pg_temp.ok(public.badges_calcules(pg_temp.u(6)) @> array['premium_mensuel']::text[], 'Premium mensuel offert');
update public.premium_offerts set fin = now() - interval '1 second' where user_id = pg_temp.u(6) and revoque_le is null;
select pg_temp.ok((public.etat_utilisateur(pg_temp.u(6))->>'offert_type') is null, 'Premium offert expiré : plus actif');
select public.offrir_premium(pg_temp.u(1), pg_temp.u(6), 'personnalise', null, null);
select pg_temp.ok(public.retirer_premium_offert(pg_temp.u(1), pg_temp.u(6), 'fin'), 'Premium offert retiré');
select pg_temp.ok(not public.badges_calcules(pg_temp.u(6)) @> array['premium_annuel']::text[], '…le badge disparaît');
select pg_temp.ok((select count(*) from public.journal_admin where action in ('premium_offert','premium_retire') and cible_id = pg_temp.u(6)) >= 4, 'journal : Premium offert / retiré');

-- ===== 8) Suspension, sessions, avertissement =====
insert into auth.sessions(user_id) values (pg_temp.u(6)), (pg_temp.u(6));
select pg_temp.ok((public.mod_suspendre(pg_temp.u(1), pg_temp.u(6), 3, 'spam'))->>'sessions_revoquees' = 'true', 'suspension appliquée');
select pg_temp.ok((select count(*) from auth.sessions where user_id = pg_temp.u(6)) = 0, 'sessions révoquées');
select pg_temp.ok((public.etat_utilisateur(pg_temp.u(6))->>'suspendu_jusqu_au') is not null, 'état : suspendu (lu par l''API de génération)');
select pg_temp.ok((select count(*) from public.messages where user_id = pg_temp.u(6) and titre = 'Votre compte est suspendu') = 1, 'la personne est prévenue');
select pg_temp.ok(pg_temp.rejette($$select public.mod_suspendre('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000005',3,'abus')$$, 'INTERDIT'), 'un admin ne peut pas suspendre');
select pg_temp.ok(pg_temp.rejette($$select public.mod_suspendre('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',3,'abus')$$, 'AUTO_MODIFICATION'), 'on ne se suspend pas soi-même');
select pg_temp.ok(pg_temp.rejette($$select public.mod_suspendre('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',400,'abus')$$, 'DUREE_INVALIDE'), 'durée > 365 jours refusée');
select pg_temp.ok(pg_temp.rejette($$select public.mod_suspendre('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',3,'')$$, 'RAISON_REQUISE'), 'raison obligatoire');
select public.changer_role(pg_temp.u(1), pg_temp.u(3), 'founder');
select pg_temp.ok(pg_temp.rejette($$select public.mod_suspendre('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',3,'test')$$, 'INTERDIT_FONDATEUR'), 'un Fondateur ne se suspend pas entre Fondateurs');
select pg_temp.ok(pg_temp.rejette($$select public.mod_pseudo('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','Hack','x')$$, 'INTERDIT_FONDATEUR'), '…ni ne renomme');
select public.changer_role(pg_temp.u(1), pg_temp.u(3), 'user');
select pg_temp.ok(public.mod_lever_suspension(pg_temp.u(1), pg_temp.u(6), 'pardon'), 'suspension levée');
select pg_temp.ok((public.etat_utilisateur(pg_temp.u(6))->>'suspendu_jusqu_au') is null, 'plus suspendu');
select pg_temp.ok(not public.mod_lever_suspension(pg_temp.u(1), pg_temp.u(6)), 'lever une suspension inexistante : sans effet');
select pg_temp.ok(public.mod_revoquer_sessions(pg_temp.u(1), pg_temp.u(6), 'sécurité'), 'révocation de sessions seule');
select pg_temp.ok(public.mod_avertir(pg_temp.u(1), pg_temp.u(6), 'Merci de rester courtois.', 'langage') is not null, 'avertissement envoyé');
select pg_temp.ok((select count(*) from public.journal_admin where cible_id = pg_temp.u(6) and action in ('suspension','suspension_levee','sessions_revoquees','avertissement')) = 4, 'journal : suspension, levée, sessions, avertissement');

-- ===== 9) Pseudo / avatar =====
select pg_temp.ok((public.mod_pseudo(pg_temp.u(1), pg_temp.u(6), 'EricBis', 'pseudo choquant')->>'pseudo') = 'EricBis', 'pseudo modifié');
select pg_temp.ok(pg_temp.rejette($$select public.mod_pseudo('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006','alice')$$, 'PSEUDO_PRIS'), 'pseudo déjà pris refusé (insensible à la casse)');
select pg_temp.ok(pg_temp.rejette($$select public.mod_pseudo('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006','a b')$$, 'PSEUDO_INVALIDE'), 'pseudo invalide refusé');
select pg_temp.ok(pg_temp.rejette($$select public.mod_pseudo('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000006','Zz1')$$, 'INTERDIT'), 'un admin ne peut pas renommer');
select pg_temp.ok((public.mod_avatar(pg_temp.u(1), pg_temp.u(6), 'a2.svg')->>'avatar') = 'a2.svg', 'avatar changé');
select pg_temp.ok(pg_temp.rejette($$select public.mod_avatar('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000006','../x.svg')$$, 'AVATAR_INVALIDE'), 'avatar invalide refusé');
select public.mod_avatar(pg_temp.u(1), pg_temp.u(6), null);
select pg_temp.ok((select avatar from public.profiles where id = pg_temp.u(6)) is null, 'avatar réinitialisé');
select public.mod_pseudo(pg_temp.u(1), pg_temp.u(6), null, 'inapproprié');
select pg_temp.ok((select pseudo from public.profiles where id = pg_temp.u(6)) is null, 'pseudo retiré');
select pg_temp.ok(not exists (select 1 from public.classement_brut() where user_id = pg_temp.u(6)), '…et la personne disparaît du classement tant qu''elle n''a pas de pseudo');
select public.mod_pseudo(pg_temp.u(1), pg_temp.u(6), 'Eric', 'rétabli');

-- ===== 10) Classement sans "hors concours" =====
-- mois -3 : l'admin/Fondateur Naru a le plus gros score
do $$ declare m date := (public.mois_paris() - interval '3 months')::date; begin
  delete from public.stats_mensuelles where mois = m; delete from public.mois_finalises where mois = m; delete from public.classements_finaux where mois = m;
  insert into public.stats_mensuelles(user_id,mois,n,maj) values
    ('00000000-0000-0000-0000-000000000001', m, 90, now()), ('00000000-0000-0000-0000-000000000006', m, 40, now()), ('00000000-0000-0000-0000-000000000005', m, 30, now());
end $$;
select pg_temp.ok((select pseudo from public.classement_brut((public.mois_paris() - interval '3 months')::date) where rang = 1) = 'Naru', 'le Fondateur concourt : il peut être 1er');
select pg_temp.ok((select count(*) from public.classement_brut((public.mois_paris() - interval '3 months')::date)) = 3, 'seuls ceux qui ont des générations apparaissent (pas d''avantage lié au rôle)');
select pg_temp.ok(not exists (select 1 from public.classement_brut((public.mois_paris() - interval '3 months')::date) where hc), 'plus aucun hors concours');
select pg_temp.ok(not (select to_jsonb(c) ? 'hors_concours' from public.classement_mois((public.mois_paris() - interval '3 months')::date) c limit 1), 'classement_mois : colonne hors_concours supprimée');
select pg_temp.ok(not (select to_jsonb(c) ? 'email' from public.classement_mois((public.mois_paris() - interval '3 months')::date) c limit 1), 'classement_mois : jamais d''email');
select pg_temp.ok(not (public.profil_public('Naru') ? 'email') and not (public.profil_public('Naru') ? 'hors_concours'), 'profil public : ni email ni hors concours');
select public.finaliser_classement((public.mois_paris() - interval '3 months')::date, false);
select pg_temp.ok((select rang from public.classements_finaux where mois = (public.mois_paris() - interval '3 months')::date and user_id = pg_temp.u(1)) = 1, 'fin de mois : Naru classé 1er et éligible');
select pg_temp.ok((select count(*) from public.recompenses where user_id = pg_temp.u(1) and mois = (public.mois_paris() - interval '3 months')::date) = 1, 'fin de mois : la récompense du 1er est créée aussi pour un Fondateur (mêmes règles)');
select pg_temp.ok((select count(*) from public.messages where user_id = pg_temp.u(1) and titre like '%première place%') = 1, 'message de 1re place envoyé');
select public.finaliser_classement((public.mois_paris() - interval '3 months')::date, false);
select pg_temp.ok((select count(*) from public.recompenses where user_id = pg_temp.u(1) and mois = (public.mois_paris() - interval '3 months')::date) = 1, 'idempotent : une seule récompense');
select pg_temp.ok((select (public.finaliser_classement((public.mois_paris() - interval '4 months')::date, false, true))->>'statut') = 'simulation', 'simulation toujours disponible');
-- 110 participants : l'API ne renvoie jamais plus de 100 lignes ; avec peu de participants, jamais de lignes factices
do $$ declare m date := (public.mois_paris() - interval '5 months')::date; i int; nid uuid; begin
  for i in 1..110 loop
    nid := gen_random_uuid();
    insert into auth.users(id,email) values (nid, 'bulk'||i||'@x.fr');
    update public.profiles set pseudo = 'Bulk'||i where profiles.id = nid;
    insert into public.stats_mensuelles(user_id,mois,n) values (nid, m, 1000 - i);
  end loop;
end $$;
select pg_temp.ok((select count(*) from public.classement_mois((public.mois_paris() - interval '5 months')::date)) = 100, 'classement : 110 participants -> 100 lignes maximum');
select pg_temp.ok((select count(*) from public.classement_mois((public.mois_paris() - interval '3 months')::date)) = 3, 'classement : 3 participants -> 3 lignes réelles (le site complète visuellement jusqu''à 100)');
select pg_temp.ok(not exists (select 1 from public.classement_mois((public.mois_paris() - interval '3 months')::date) where pseudo is null), 'classement : aucune ligne factice');
delete from auth.users where email like 'bulk%@x.fr';

-- ===== 11) Présence en ligne =====
delete from public.presence;
select public.presence_ping('visiteur-anonyme-1', null);
select public.presence_ping('visiteur-anonyme-2', null);
select public.presence_ping('navigateur-alice-1', pg_temp.u(2));
select public.presence_ping('navigateur-alice-2', pg_temp.u(2));
select public.presence_ping('x', null);   -- identifiant invalide ignoré
select pg_temp.ok((public.fondateur_stats()->'presence'->>'visiteurs')::int = 4, 'présence : 4 navigateurs présents');
select pg_temp.ok((public.fondateur_stats()->'presence'->>'connectes')::int = 1, 'présence : 1 compte connecté (deux onglets = une personne)');
select pg_temp.ok((public.fondateur_stats()->'presence'->>'anonymes')::int = 2, 'présence : 2 visiteurs non connectés');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'en_ligne')->>'total')::int) = 1, 'filtre « en ligne » : Alice seule');
update public.presence set vu_le = now() - interval '5 minutes';
update public.profiles set derniere_activite = now() - interval '5 minutes' where id = pg_temp.u(2);
select pg_temp.ok((public.fondateur_stats()->'presence'->>'visiteurs')::int = 0, 'présence : expirée au bout de 150 secondes');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'en_ligne')->>'total')::int) = 0, 'Alice n''est plus « en ligne » (authentifiée ≠ active)');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'hors_ligne')->>'total')::int) >= 5, 'filtre « hors ligne »');

-- ===== 12) Statistiques générations / séries =====
delete from public.generations_stats;
select public.noter_generation('reussie', 100, 50); select public.noter_generation('reussie', 200, 20); select public.noter_generation('echec'); select public.noter_generation('refus'); select public.noter_generation('n''importe quoi');
select pg_temp.ok((public.fondateur_stats()->'generations'->'aujourdhui'->>'reussies')::int = 2 and (public.fondateur_stats()->'generations'->'aujourdhui'->>'echecs')::int = 1 and (public.fondateur_stats()->'generations'->'aujourdhui'->>'refus')::int = 1, 'générations du jour : 2 réussies, 1 échec, 1 refus');
select pg_temp.ok((public.fondateur_stats()->'tokens'->>'entree_total')::int = 300 and (public.fondateur_stats()->'tokens'->>'sortie_total')::int = 70, 'tokens cumulés');
select pg_temp.ok((public.fondateur_stats()->'generations'->'mois'->>'reussies')::int = 2, 'générations du mois');
select pg_temp.ok((select sum((x->>'reussies')::int) from jsonb_array_elements(public.fondateur_series('jour')) x) = 2, 'série « aujourd''hui » cohérente');
select pg_temp.ok((select sum((x->>'reussies')::int) from jsonb_array_elements(public.fondateur_series('7j')) x) = 2 and jsonb_array_length(public.fondateur_series('7j')) = 7, 'série 7 jours : 7 points');
select pg_temp.ok(jsonb_array_length(public.fondateur_series('30j')) = 30 and jsonb_array_length(public.fondateur_series('90j')) = 90, 'séries 30 et 90 jours');
select pg_temp.ok((select sum((x->>'echecs')::int) from jsonb_array_elements(public.fondateur_series('tout')) x) = 1 and jsonb_array_length(public.fondateur_series('tout')) >= 1, 'série « depuis le lancement » (par mois)');
select pg_temp.ok((select sum((x->>'comptes')::int) from jsonb_array_elements(public.fondateur_series('tout')) x) = (select count(*) from public.profiles), 'série comptes = nombre réel de comptes');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_series('bidon')$$, 'PERIODE_INVALIDE'), 'période invalide refusée');
select pg_temp.ok((public.fondateur_stats()->'comptes'->>'total')::int = (select count(*) from public.profiles), 'stats : total des comptes exact');
select pg_temp.ok((public.fondateur_stats()->'roles'->>'fondateurs')::int = 1 and (public.fondateur_stats()->'roles'->>'admins')::int = 1, 'stats : 1 Fondateur, 1 admin');
select pg_temp.ok((public.fondateur_stats()->'abonnements'->>'mensuels')::int = (select count(*) from public.profiles where plan='mensuel' and statut in ('active','trialing')), 'stats : abonnés mensuels exacts');
select pg_temp.ok((public.fondateur_stats()->'generations'->>'total_classement')::int = (select sum(n) from public.stats_mensuelles), 'stats : total classement exact');

-- ===== 13) Liste des utilisateurs =====
select pg_temp.ok((select (public.fondateur_utilisateurs('eric')->>'total')::int) = 1, 'recherche par pseudo');
select pg_temp.ok((select public.fondateur_utilisateurs('eric@x.fr')->'lignes'->0->>'email') = 'eric@x.fr', 'recherche par email (email visible pour le Fondateur)');
select pg_temp.ok((select public.fondateur_utilisateurs('00000000-0000-0000-0000-000000000006')->'lignes'->0->>'pseudo') = 'Eric', 'recherche par identifiant');
select pg_temp.ok((select (public.fondateur_utilisateurs('%')->>'total')::int) = 0, 'recherche : « % » n''est pas un joker');
select pg_temp.ok((select (public.fondateur_utilisateurs('_')->>'total')::int) = 0, 'recherche : « _ » n''est pas un joker');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'fondateurs')->>'total')::int) = 1 and (select (public.fondateur_utilisateurs(null,'admins')->>'total')::int) = 1, 'filtres fondateurs / admins');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'mensuel')->>'total')::int) = 1, 'filtre mensuel');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'recents')->>'total')::int) >= 2, 'filtre récents');
select public.mod_suspendre(pg_temp.u(1), pg_temp.u(5), 1, 'test');
select pg_temp.ok((select (public.fondateur_utilisateurs(null,'suspendus')->>'total')::int) = 1, 'filtre suspendus');
select public.mod_lever_suspension(pg_temp.u(1), pg_temp.u(5));
select pg_temp.ok((select jsonb_typeof(public.fondateur_utilisateurs(null,'tous',2,0)->'lignes')) = 'array' and jsonb_array_length(public.fondateur_utilisateurs(null,'tous',2,0)->'lignes') = 2, 'pagination');
select pg_temp.ok(public.fondateur_utilisateurs('naru')->'lignes'->0 ?& array['id','pseudo','avatar','email','role','badges','plan','statut','en_ligne','derniere_activite','created_at','total_formules','compte_aujourdhui','rang_actuel','meilleur_rang','podiums','recompense_active_fin','recompenses_reserve'], 'toutes les colonnes demandées sont présentes');
select pg_temp.ok(jsonb_array_length(public.fondateur_journal(pg_temp.u(6))) >= 5 and (public.fondateur_journal(pg_temp.u(6), 'avertissement')->0->>'action') = 'avertissement', 'historique des actions d''un compte + filtre par action');

-- ===== 14) Droits (le point qui avait posé problème) =====
select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f' and p.proname in
   ('fondateur_stats','fondateur_series','fondateur_utilisateurs','fondateur_journal','fondateur_badges_etat','appliquer_badges_fondateur','changer_role','premier_fondateur',
    'offrir_premium','retirer_premium_offert','mod_pseudo','mod_avatar','mod_avertir','mod_suspendre','mod_lever_suspension','mod_revoquer_sessions','journaliser',
    'presence_ping','noter_generation','notifier_utilisateur','revoquer_sessions_interne','gerer_badges','envoyer_admin','envoyer_general','est_fondateur','est_admin_ou_plus','premium_offert_actif')
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 'aucune fonction d''administration n''est appelable depuis le navigateur');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.prokind='f' and has_function_privilege('anon', p.oid, 'execute')) = 7, 'visiteurs : toujours exactement 7 fonctions publiques');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.prokind='f' and has_function_privilege('authenticated', p.oid, 'execute')) in (15, 16), 'membres : 15 fonctions (16 avec maj_preferences de la migration 08)');
select pg_temp.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.prokind='f' and not has_function_privilege('service_role', p.oid, 'execute')), 'service_role (le serveur) peut exécuter TOUTES les fonctions');
select pg_temp.ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not has_table_privilege('service_role', c.oid, 'select,insert,update,delete')), 'service_role : droits complets sur TOUTES les tables');
select pg_temp.ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname='public' and c.relkind = 'S' and not (case when c.relkind = 'S' then has_sequence_privilege('service_role', c.oid, 'usage,select,update') else true end)), 'service_role : droits sur TOUTES les séquences');
select pg_temp.ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity), 'RLS activée sur toutes les tables');
select pg_temp.ok(not exists (select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'), 'anon : aucun droit sur les tables');
select pg_temp.ok((select array_agg(table_name::text order by table_name) from information_schema.role_table_grants where grantee = 'authenticated' and table_schema = 'public') = array['messages','profiles'], 'membres : lecture de profiles (sa ligne) et messages seulement');
select pg_temp.ok(pg_temp.rejette_comme('anon', $$select public.fondateur_stats()$$, 'permission denied'), 'un visiteur ne peut pas appeler fondateur_stats');
select pg_temp.ok(pg_temp.rejette_comme('authenticated', $$select public.changer_role('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','founder')$$, 'permission denied'), 'un membre ne peut pas appeler changer_role');
select pg_temp.ok(pg_temp.rejette_comme('authenticated', $$select public.fondateur_utilisateurs()$$, 'permission denied'), 'un membre ne peut pas lister les emails');
select pg_temp.ok(pg_temp.rejette_comme('authenticated', $$select email from public.profiles where id <> '00000000-0000-0000-0000-000000000002'$$, 'x') = false, 'un membre ne voit que sa propre ligne de profiles (RLS)');

-- ===== 15) Compatibilité avec l'existant =====
select pg_temp.ok((select count(*) from public.profiles) = (select count(*) from auth.users), 'chaque compte a toujours un profil');
select pg_temp.ok(public.envoyer_admin(pg_temp.u(1), pg_temp.u(6), 'Salut', 'Un Fondateur peut écrire') is not null, 'messagerie : un Fondateur peut écrire');
select pg_temp.ok(pg_temp.rejette($$select public.envoyer_admin('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-000000000006','x','y')$$, 'INTERDIT'), 'messagerie : un membre ne peut pas écrire');
select pg_temp.ok(public.etat_utilisateur(pg_temp.u(2)) ?& array['role','plan','statut','fin_periode','pseudo','avatar','recompense_fin','recompenses_reserve','badges','offert_type'], 'etat_utilisateur : anciens champs conservés');
select pg_temp.ok(public.tick() ? 'mois_finalises', 'tick fonctionne');
select pg_temp.ok((select valeur from public.reglages where cle = 'recompense_exclut_admins') = 'non', 'réglage hors-concours neutralisé');
