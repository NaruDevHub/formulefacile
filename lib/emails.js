// Envoi des emails (Resend) à partir de la file "emails_a_envoyer".
// Un échec d'email ne bloque JAMAIS le message sur le site : l'email est simplement réessayé plus tard.
import { admin } from "./serveur.js";

const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function emailsConfigures() {
  return !!process.env.RESEND_API_KEY;
}

export async function envoyerFile(max = 10) {
  if (!emailsConfigures()) return { actif: false, envoyes: 0 };
  const plafond = Number(process.env.EMAIL_PLAFOND_JOUR) || 90;   // le plan gratuit Resend : 100 par jour
  const site = (process.env.SITE_URL || "https://formulefacile.vercel.app").replace(/\/$/, "");
  const de = process.env.EMAIL_FROM || "FormuleFacile <onboarding@resend.dev>";
  const { data: lignes, error } = await admin.rpc("reserver_emails", { p_max: max, p_plafond: plafond });
  if (error) return { actif: true, envoyes: 0, erreur: error.message };
  let envoyes = 0, echecs = 0;
  for (const l of lignes || []) {
    try {
      const html =
        `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1b2a22;max-width:560px">` +
        `<h2 style="margin:0 0 12px">${echapper(l.sujet)}</h2>` +
        `<p style="white-space:pre-wrap;margin:0 0 18px">${echapper(l.corps)}</p>` +
        `<p><a href="${site}/#messagerie" style="background:#1d6b43;color:#fff;padding:10px 16px;text-decoration:none">Ouvrir ma messagerie</a></p>` +
        `<p style="color:#56645b;font-size:13px">Tu reçois cet email car tu as un compte FormuleFacile. Tu peux désactiver les emails non essentiels dans Messagerie &gt; Réglages.</p></div>`;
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
      await admin.rpc("marquer_email", { p_id: l.id, p_ok: false, p_erreur: String(e.message || e) });
      console.error("email", l.id, e.message);
    }
  }
  return { actif: true, envoyes, echecs };
}
