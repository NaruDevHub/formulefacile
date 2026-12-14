-- Scénarios FormulaSnap (base de TEST locale uniquement). À lancer APRÈS 01, 02, 07 et 08.
create or replace function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'ÉCHEC : %', msg; else raise notice 'OK    : %', msg; end if; end $$;
create or replace function pg_temp.u(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create or replace function pg_temp.rejette(q text, attendu text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return position(attendu in sqlerrm) > 0; end $$;
create or replace function pg_temp.comme(r text, sub text, q text, attendu text) returns boolean language plpgsql as $$
declare res boolean;
begin
  execute 'set session authorization ' || quote_ident(r);
  perform set_config('request.jwt.claim.sub', coalesce(sub,''), false);
  begin execute q; res := (attendu is null); exception when others then res := attendu is not null and position(attendu in sqlerrm) > 0; end;
  execute 'reset session authorization';
  perform set_config('request.jwt.claim.sub', '', false);
  return res;
end $$;

select public.premier_fondateur('admin@x.fr');   -- Naru = Fondateur ; Alice (2) et Bob (3) : membres

-- ===== 1) Préférences =====
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences('en','sombre','de','sheets','pv')$$, null), 'un membre enregistre ses préférences');
select pg_temp.ok((select langue||theme||langue_formule||logiciel_pref||sep_formule from public.profiles where id = pg_temp.u(2)) = 'ensombredesheetspv', 'les 5 préférences sont stockées sur le compte');
select pg_temp.ok((select langue is null from public.profiles where id = pg_temp.u(3)), 'un autre compte n''est pas touché (préférences indépendantes par compte)');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences('es')$$, null), 'mise à jour partielle acceptée');
select pg_temp.ok((select langue||theme from public.profiles where id = pg_temp.u(2)) = 'essombre', 'un paramètre absent ne change rien aux autres préférences');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences('xx')$$, 'LANGUE_INVALIDE'), 'langue invalide refusée');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences(null,'rose')$$, 'THEME_INVALIDE'), 'thème invalide refusé');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences(null,null,null,'word')$$, 'LOGICIEL_INVALIDE'), 'tableur invalide refusé');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.maj_preferences(null,null,null,null,'point')$$, 'SEPARATEUR_INVALIDE'), 'séparateur invalide refusé');
select pg_temp.ok(pg_temp.comme('anon', null, $$select public.maj_preferences('en')$$, 'permission denied'), 'un visiteur ne peut pas appeler maj_preferences');
select pg_temp.ok(pg_temp.comme('authenticated', null, $$select public.maj_preferences('en')$$, 'NON_CONNECTE'), 'sans compte vérifié : refusé');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$update public.profiles set langue='fr' where id = '00000000-0000-0000-0000-000000000002'$$, 'permission denied'), 'pas d''écriture directe dans profiles depuis le navigateur');
select pg_temp.ok(pg_temp.rejette($$update public.profiles set langue='klingon' where id = '00000000-0000-0000-0000-000000000002'$$, 'profiles_langue_valide'), 'la base refuse aussi une langue inconnue');

-- ===== 2) Marque + langue d'origine + officiel =====
insert into public.annonces (titre, texte, auteur_id) values ('Bienvenue sur FormuleFacile', 'La formule facile : FormuleFacile 2.0 est là !', null);
select pg_temp.ok((select titre from public.annonces order by id desc limit 1) = 'Bienvenue sur FormulaSnap', 'nouvelle annonce : l''ancien nom est remplacé à l''écriture');
select pg_temp.ok((select texte from public.annonces order by id desc limit 1) like '%FormulaSnap 2.0%' and (select texte from public.annonces order by id desc limit 1) like '%La formule facile%', 'seul le nom de marque change (phrase courante conservée)');
select pg_temp.ok((select langue_origine from public.annonces order by id desc limit 1) = 'fr', 'langue d''origine = français par défaut');
-- ancien contenu inséré AVANT le déclencheur : on le simule en le réécrivant à la main
alter table public.annonces disable trigger contenu_avant_insertion_ann;
insert into public.annonces (titre, texte, auteur_id) values ('Ancienne : FormuleFacile', 'Texte ancien FormuleFacile', null);
insert into public.annonces (titre, texte, auteur_id) values ('Perso', 'Message de Naru', pg_temp.u(1));
alter table public.annonces enable trigger contenu_avant_insertion_ann;
update public.annonces set officiel = true where auteur_id is null;
select pg_temp.ok((select titre_original from (select titre as titre_original from public.annonces where titre like 'Ancienne : %') x) = 'Ancienne : FormuleFacile', 'la ligne en base garde son texte original');
select pg_temp.ok((select (public.fondateur_contenus(pg_temp.u(1), 'annonces', 50)) @> '[{"titre":"Ancienne : FormulaSnap"}]'::jsonb), 'affichage : l''ancienne annonce affiche FormulaSnap');
select pg_temp.ok((select officiel from public.liste_nouveautes(10) where titre like 'Ancienne : %'), 'ancienne annonce sans auteur = OFFICIELLE (fiable : colonne, pas le pseudo)');
select pg_temp.ok((select auteur_pseudo is null and auteur_badges is null from public.liste_nouveautes(10) where titre like 'Ancienne : %'), 'une annonce officielle n''affiche pas de profil personnel');
select pg_temp.ok(not (select officiel from public.liste_nouveautes(10) where titre = 'Perso'), 'annonce personnelle : PAS de badge officiel');
select pg_temp.ok((select auteur_pseudo from public.liste_nouveautes(10) where titre = 'Perso') = 'Naru', 'annonce personnelle : pseudo de l''auteur conservé');
-- un membre ne peut pas se déclarer officiel
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$insert into public.annonces(titre,texte,officiel) values ('x','y',true)$$, 'permission denied'), 'un membre ne peut rien écrire dans annonces (pas d''usurpation officielle)');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$update public.annonces set officiel = true$$, 'permission denied'), 'ni modifier le drapeau officiel');
select pg_temp.ok(pg_temp.comme('anon', null, $$select * from public.liste_nouveautes(5)$$, null), 'un visiteur peut lire les nouveautés');

-- messages : système (officiel) vs admin (personnel) vs membre
select public.envoyer_general(pg_temp.u(1), 'Hello FormuleFacile', 'Texte général', false);
select pg_temp.ok((select count(*) from public.messages where auteur = 'systeme' and titre = 'Hello FormulaSnap') = (select count(*) from public.profiles), 'message général : envoyé à tous, nouveau nom appliqué');
select public.envoyer_admin(pg_temp.u(1), pg_temp.u(2), 'Perso', 'Salut');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok((select bool_and(officiel) from public.mes_messages(20) where auteur = 'systeme'), 'messages système : drapeau officiel');
select pg_temp.ok(not (select bool_or(officiel) from public.mes_messages(20) where auteur = 'admin'), 'message d''un admin : pas officiel');
select pg_temp.ok((select count(*) from public.mes_messages(20) where auteur = 'admin' and admin_pseudo = 'Naru') = 1, 'message personnel : pseudo, avatar et badges conservés');
reset role; reset session authorization;
select public.envoyer_systeme_prive(pg_temp.u(1), pg_temp.u(3), 'Officiel privé', 'Pour Bob uniquement');
select pg_temp.ok((select count(*) from public.messages where titre = 'Officiel privé' and auteur = 'systeme') = 1, 'message officiel privé : un seul destinataire');
select pg_temp.ok(pg_temp.rejette($$select public.envoyer_systeme_prive('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','x','y')$$, 'INTERDIT'), 'un simple membre ne peut pas envoyer un message officiel');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select public.envoyer_systeme_prive('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003','x','y')$$, 'permission denied'), 'la fonction n''est pas appelable depuis le navigateur');

-- ===== 3) Traductions : cache, anti-doublon, confidentialité =====
select pg_temp.ok(public.traduction_reserver('h1', 'en') = 'a_faire', 'première demande : on peut traduire');
select pg_temp.ok(public.traduction_reserver('h1', 'en') = 'en_cours', 'deuxième demande simultanée : PAS de second appel IA');
select public.traduction_enregistrer('h1', 'en', 'ok', 'Title', 'Body', 'fr', 'test');
select pg_temp.ok(public.traduction_reserver('h1', 'en') = 'deja', 'traduction sauvegardée = réutilisée (aucun nouvel appel)');
select pg_temp.ok(public.traduction_reserver('h1', 'es') = 'a_faire', 'une autre langue est traduite séparément');
select public.traduction_enregistrer('h1', 'es', 'echec', null, null, null, 'test');
select pg_temp.ok(public.traduction_reserver('h1', 'es') = 'attendre', 'après un échec : pas de nouvel appel immédiat');
update public.traductions set maj_le = now() - interval '11 minutes' where empreinte = 'h1' and langue = 'es';
select pg_temp.ok(public.traduction_reserver('h1', 'es') = 'a_faire', 'après 10 minutes : nouvel essai autorisé');
select public.traduction_enregistrer('h1', 'es', 'identique', null, null, 'es', 'test');
select pg_temp.ok((select statut from public.traductions where empreinte = 'h1' and langue = 'es') = 'identique' and (select texte is null from public.traductions where empreinte = 'h1' and langue = 'es'), 'texte déjà dans la bonne langue : marqué identique, rien stocké');
select pg_temp.ok(pg_temp.rejette($$select public.traduction_enregistrer('h1','en','nimporte','a','b','fr','t')$$, 'STATUT_INVALIDE'), 'statut invalide refusé');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select * from public.traductions$$, 'permission denied'), 'le navigateur ne lit pas la table des traductions');
select pg_temp.ok(pg_temp.comme('anon', null, $$select public.traduction_reserver('a','en')$$, 'permission denied'), 'un visiteur ne peut pas réserver une traduction');
-- accès aux contenus traduisibles
select pg_temp.ok((select count(*) from public.contenu_traduisible('message', array(select id from public.messages), pg_temp.u(2), false)) = (select count(*) from public.messages where user_id = pg_temp.u(2)), 'un membre n''obtient que SES messages (jamais ceux d''un autre)');
select pg_temp.ok((select count(*) from public.contenu_traduisible('message', array(select id from public.messages where user_id = pg_temp.u(3)), pg_temp.u(2), false)) = 0, 'message privé d''un autre membre : aucun accès à la traduction');
select pg_temp.ok((select count(*) from public.contenu_traduisible('message', array(select id from public.messages where user_id = pg_temp.u(3)), pg_temp.u(2), true)) > 0, 'l''équipe peut traduire pour lire (boîte admin)');
select pg_temp.ok((select count(*) from public.contenu_traduisible('annonce', array(select id from public.annonces), null, false)) = (select count(*) from public.annonces), 'les annonces sont publiques');
select pg_temp.ok(pg_temp.comme('authenticated', pg_temp.u(2)::text, $$select * from public.contenu_traduisible('annonce', array[1]::bigint[], null, true)$$, 'permission denied'), 'le navigateur ne peut pas appeler contenu_traduisible (impossible de se déclarer équipe)');

-- ===== 4) Suppression par le Fondateur =====
insert into public.traductions (empreinte, langue, statut, titre, texte, maj_le) values ('orphelin', 'en', 'ok', 'a', 'b', now() - interval '3 days');
insert into public.traductions (empreinte, langue, statut, titre, texte, maj_le) values ('recent', 'en', 'ok', 'a', 'b', now());
select pg_temp.ok(public.nettoyer_traductions() >= 1, 'ménage : des traductions orphelines sont supprimées');
select pg_temp.ok(not exists (select 1 from public.traductions where empreinte = 'orphelin') and exists (select 1 from public.traductions where empreinte = 'recent'), 'ménage : l''orpheline a disparu, la récente est gardée');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_contenus('00000000-0000-0000-0000-000000000002','annonces')$$, 'INTERDIT'), 'un simple membre ne liste pas les contenus officiels');
select public.changer_role(pg_temp.u(1), pg_temp.u(2), 'admin', 'test');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_contenus('00000000-0000-0000-0000-000000000002','annonces')$$, 'INTERDIT'), 'un ADMINISTRATEUR ne gère pas les contenus officiels (Fondateur seulement)');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_supprimer_contenu('00000000-0000-0000-0000-000000000002','annonce',1,'annonce')$$, 'INTERDIT'), 'un administrateur ne supprime pas une annonce par cette voie');
select pg_temp.ok(jsonb_array_length(public.fondateur_contenus(pg_temp.u(1), 'messages', 50)) >= 2, 'le Fondateur voit les messages système regroupés par envoi');
select pg_temp.ok((select (g->>'destinataires')::int from jsonb_array_elements(public.fondateur_contenus(pg_temp.u(1), 'messages', 50)) g where g->>'titre' = 'Hello FormulaSnap') = (select count(*) from public.profiles), 'le groupe « message général » compte tous les destinataires');
-- supprimer un seul destinataire
select public.fondateur_supprimer_contenu(pg_temp.u(1), 'message', (select id from public.messages where titre = 'Hello FormulaSnap' and user_id = pg_temp.u(3)), 'un');
select pg_temp.ok((select count(*) from public.messages where titre = 'Hello FormulaSnap') = (select count(*) from public.profiles) - 1, 'portée « un » : un seul message supprimé');
-- supprimer tout l'envoi
select pg_temp.ok((public.fondateur_supprimer_contenu(pg_temp.u(1), 'message', (select min(id) from public.messages where titre = 'Hello FormulaSnap'), 'groupe')->>'supprimes')::int = (select count(*) from public.profiles) - 1, 'portée « groupe » : tous les autres destinataires');
select pg_temp.ok(not exists (select 1 from public.messages where titre = 'Hello FormulaSnap'), 'le message général a disparu pour tout le monde');
select pg_temp.ok(not exists (select 1 from public.messages where titre = 'Officiel privé') is false, 'les autres messages (officiel privé, personnels) ne sont PAS touchés');
select pg_temp.ok((select count(*) from public.messages where auteur = 'admin' and titre = 'Perso') = 1, 'un message personnel d''admin n''est jamais supprimé par cette voie');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_supprimer_contenu('00000000-0000-0000-0000-000000000001','message',(select id from public.messages where auteur='admin' limit 1),'un')$$, 'INTROUVABLE'), 'un message non système est refusé');
-- message automatique supprimé = jamais recréé
select public.ajouter_message(pg_temp.u(3), 'systeme', null, 'Récompense', 'Bravo FormuleFacile', true, true, 'rang:2026-11');
select pg_temp.ok(exists (select 1 from public.messages where cle_unique = 'rang:2026-11' and user_id = pg_temp.u(3)), 'message automatique créé');
select public.fondateur_supprimer_contenu(pg_temp.u(1), 'message', (select id from public.messages where cle_unique = 'rang:2026-11' and user_id = pg_temp.u(3)), 'un');
select public.ajouter_message(pg_temp.u(3), 'systeme', null, 'Récompense', 'Bravo FormuleFacile', true, true, 'rang:2026-11');
select pg_temp.ok(not exists (select 1 from public.messages where cle_unique = 'rang:2026-11'), 'la tâche automatique ne recrée PAS le message supprimé');
-- annonce
select pg_temp.ok((public.fondateur_supprimer_contenu(pg_temp.u(1), 'annonce', (select id from public.annonces where titre like 'Ancienne : %'), 'annonce')->>'supprimes')::int = 1, 'annonce officielle supprimée');
select pg_temp.ok(not exists (select 1 from public.annonces where titre like 'Ancienne : %'), 'elle ne réapparaît pas dans la liste');
select pg_temp.ok((select count(*) from public.journal_admin where action in ('annonce_supprimee','message_systeme_supprime')) >= 4, 'suppressions journalisées (journal non supprimable)');
select pg_temp.ok(pg_temp.rejette($$delete from public.journal_admin$$, 'JOURNAL_INVIOLABLE'), 'le journal reste inviolable');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_supprimer_contenu('00000000-0000-0000-0000-000000000001','annonce',999999,'annonce')$$, 'INTROUVABLE'), 'annonce inexistante : erreur propre');
select pg_temp.ok(pg_temp.rejette($$select public.fondateur_supprimer_contenu('00000000-0000-0000-0000-000000000001','profil',1,'un')$$, 'TYPE_INVALIDE'), 'type inconnu refusé (aucune table sensible atteignable)');

-- ===== 5) Droits =====
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname in
  ('traduction_reserver','traduction_enregistrer','contenu_traduisible','nettoyer_traductions','envoyer_systeme_prive','fondateur_contenus','fondateur_supprimer_contenu')
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))) = 0, 'nouvelles fonctions sensibles : fermées aux visiteurs et aux membres');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.proname in
  ('traduction_reserver','traduction_enregistrer','contenu_traduisible','nettoyer_traductions','envoyer_systeme_prive','fondateur_contenus','fondateur_supprimer_contenu','maj_preferences')
  and not has_function_privilege('service_role', p.oid, 'execute')) = 0, 'service_role peut appeler toutes les nouvelles fonctions');
select pg_temp.ok(has_table_privilege('service_role', 'public.traductions', 'select,insert,update,delete') and has_table_privilege('service_role', 'public.messages_supprimes', 'select,insert,update,delete'), 'service_role a accès aux nouvelles tables');
select pg_temp.ok(not has_table_privilege('authenticated', 'public.traductions', 'select') and not has_table_privilege('anon', 'public.messages_supprimes', 'select'), 'navigateur : aucun accès direct aux nouvelles tables');
select pg_temp.ok((select count(*) from pg_tables where schemaname='public' and not rowsecurity) = 0, 'RLS activé sur toutes les tables');
select pg_temp.ok(has_function_privilege('anon', 'public.liste_nouveautes(int,bigint)', 'execute') and not has_function_privilege('anon', 'public.mes_messages(int,bigint)', 'execute') and has_function_privilege('authenticated', 'public.mes_messages(int,bigint)', 'execute'), 'droits de lecture inchangés (nouveautés publiques, messagerie membres)');
select pg_temp.ok((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname='public' and p.prokind='f' and has_function_privilege('anon', p.oid, 'execute')) = 7, 'fonctions ouvertes aux visiteurs : toujours exactement les 7 d''avant');
