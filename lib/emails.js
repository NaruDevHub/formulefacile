// Envoi des emails (Resend) à partir de la file "emails_a_envoyer".
// Un échec d'email ne bloque JAMAIS le message sur le site : l'email est simplement réessayé plus tard.
import { admin } from "./serveur.js";
import { LANGUES } from "./langues.js";
import { traduireUn } from "./traduction.js";

// Textes fixes des emails, dans chaque langue (aucun appel IA pour ceux-là)
const MODELE = {
  fr: { bouton: "Ouvrir ma messagerie", pied: "Tu reçois cet email car tu as un compte FormulaSnap. Tu peux désactiver les emails non essentiels dans Messagerie &gt; Réglages." },
  en: { bouton: "Open my inbox", pied: "You are receiving this email because you have a FormulaSnap account. You can turn off non-essential emails in Messages &gt; Settings." },
  es: { bouton: "Abrir mi mensajería", pied: "Recibes este correo porque tienes una cuenta de FormulaSnap. Puedes desactivar los correos no esenciales en Mensajes &gt; Ajustes." },
  de: { bouton: "Meine Nachrichten öffnen", pied: "Du erhältst diese E-Mail, weil du ein FormulaSnap-Konto hast. Nicht wesentliche E-Mails kannst du unter Nachrichten &gt; Einstellungen abschalten." },
  it: { bouton: "Apri i miei messaggi", pied: "Ricevi questa email perché hai un account FormulaSnap. Puoi disattivare le email non essenziali in Messaggi &gt; Impostazioni." },
  pt: { bouton: "Abrir as minhas mensagens", pied: "Recebe este email porque tem uma conta FormulaSnap. Pode desativar os emails não essenciais em Mensagens &gt; Definições." },
};
// Les emails de l'équipe déjà en file portent encore l'ancien nom : on affiche le nouveau
const marque = (t) => String(t).replace(/FormuleFacile/gi, "FormulaSnap").replace(/Formule Facile/g, "FormulaSnap");

const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function emailsConfigures() {
  return !!process.env.RESEND_API_KEY;
}

export async function envoyerFile(max = 10) {
  if (!emailsConfigures()) return { actif: false, envoyes: 0 };
  const plafond = Number(process.env.EMAIL_PLAFOND_JOUR) || 90;   // le plan gratuit Resend : 100 par jour
  const site = (process.env.SITE_URL || "https://formulefacile.vercel.app").replace(/\/$/, "");
  const de = process.env.EMAIL_FROM || "FormulaSnap <onboarding@resend.dev>";
  const { data: lignes, error } = await admin.rpc("reserver_emails", { p_max: max, p_plafond: plafond });
  if (error) return { actif: true, envoyes: 0, erreur: error.message };
  let envoyes = 0, echecs = 0;
  // Langue de chaque destinataire (préférence du compte) : une seule requête pour toute la fournée
  const langues = {};
  try {
    const adresses = [...new Set((lignes || []).map((l) => l.destinataire))];
    if (adresses.length) {
      const { data: ps } = await admin.from("profiles").select("email,langue").in("email", adresses);
      (ps || []).forEach((p) => { if (LANGUES.includes(p.langue)) langues[p.email] = p.langue; });
    }
  } catch (e) { /* sans langue connue : français */ }
  for (const l0 of lignes || []) {
    try {
      const lg = langues[l0.destinataire] || "fr";
      let l = { ...l0, sujet: marque(l0.sujet), corps: marque(l0.corps) };
      if (lg !== "fr") {
        // traduction mise en cache (un même email envoyé à 1000 personnes = 1 traduction par langue) ; en cas d'échec, texte original
        const t = await traduireUn({ titre: l.sujet, texte: l.corps, langue_origine: "fr" }, lg).catch(() => null);
        if (t && t.statut === "ok") l = { ...l, sujet: t.titre || l.sujet, corps: t.texte };
      }
      const M = MODELE[lg] || MODELE.fr;
      const html =
        `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1b2a22;max-width:560px">` +
        `<h2 style="margin:0 0 12px">${echapper(l.sujet)}</h2>` +
        `<p style="white-space:pre-wrap;margin:0 0 18px">${echapper(l.corps)}</p>` +
        `<p><a href="${site}/#messagerie" style="background:#1d6b43;color:#fff;padding:10px 16px;text-decoration:none">${M.bouton}</a></p>` +
        `<p style="color:#56645b;font-size:13px">${M.pied}</p></div>`;
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.RESEND_API_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": "ff-email-" + l.id,   // même email jamais envoyé deux fois, même en cas de nouvel essai
        },
        body: JSON.stringify({ from: de, to: [l.destinataire], subject: l.sujet, html, text: l.corps + "\n\n" + site + "/#messagerie" }),
      });
      if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
      await admin.rpc("marquer_email", { p_id: l.id, p_ok: true });
      envoyes++;
    } catch (e) {
      echecs++;
      await admin.rpc("marquer_email", { p_id: l0.id, p_ok: false, p_erreur: String(e.message || e) });
      console.error("email", l0.id, e.message);
    }
  }
  return { actif: true, envoyes, echecs };
}
