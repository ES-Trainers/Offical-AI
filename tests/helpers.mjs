import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
export const E = require("../ai-engine.js");
export const D = require("../firebase.js");
export const kb = JSON.parse(readFileSync(new URL("../knowledge.json", import.meta.url), "utf8"));
export const NOW = Date.parse("2026-12-12T00:00:00Z"), DAY = 86400000;
const iso = d => new Date(NOW + d * DAY).toISOString();

/* synthetic tournaments, shaped like the real documents in the owner's screenshots (title is assumed) */
export const docs = () => [
  { id: "es-04", title: "ES Trainers BGMI Tournament #04", status: "registration_open", registrationEnabled: true, match: "Erangel (Ranked)", date: iso(10), entryFee: "₹300 / team", entryFeeInr: 300, prizePool: "₹500", maxTeams: 20, registeredTeams: 7, rules: "Four players per team. No hacks." },
  { id: "es-05", title: "ES Trainers BGMI Tournament #05", status: "upcoming", registrationEnabled: false, match: "Miramar", date: iso(20), entryFee: "₹200 / team", entryFeeInr: 200, prizePool: "₹300", maxTeams: 16, registeredTeams: 0, rules: "Rules text." },
  { id: "es-wk-2", title: "Weekend Cup 2", status: "registration_open", registrationEnabled: true, date: iso(15), entryFeeInr: 100, maxTeams: 10, registeredTeams: 3, rules: "r" },
  { id: "es-wk-3", title: "Weekend Cup 3", status: "registration_open", registrationEnabled: true, date: iso(16), entryFeeInr: 100, maxTeams: 10, registeredTeams: 10, rules: "r" },
  { id: "bgmi-test-1", title: "SECRET TEST TOURNAMENT", status: "upcoming", registrationEnabled: false, date: iso(5), entryFeeInr: 300, maxTeams: 20, registeredTeams: 1, rules: "x" },
  { id: "BGMI-TEST-ZZ", title: "SECRET TEST TWO", status: "registration_open", registrationEnabled: true, date: iso(6), entryFeeInr: 1, maxTeams: 20, registeredTeams: 1, rules: "x" },
];
/* Fake Apps Script data client (same interface as firebase.js createApiClient). Options:
   teams   {"tid|normalized name": "active"|"inactive"|"unavailable"|"disabled"|"rate_limited"}   (missing key = inactive)
   contacts{"tid|normalized name": {status:"public",email}|{status:"not_public"}}
   reservations/verify: older fixture style, translated (a reservation without a verifier answer = cannot be confirmed)
   fail    {list, team}: backend failure codes */
export function mkDeps({ tournaments = docs(), teams = {}, contacts = {}, reservations = {}, verify = {}, fail = {}, extra = {} } = {}) {
  const calls = { list: 0, get: [], team: [], contact: [], total: () => calls.list + calls.get.length + calls.team.length + calls.contact.length };
  const norm = n => String(n).toLowerCase().replace(/\s+/g, " ").trim();
  const asOf = new Date(NOW).toISOString();
  const statusOf = (tid, n) => {
    const k = tid + "|" + n; if (k in teams) return typeof teams[k] === "string" ? teams[k] : teams[k].status;
    const v = verify[k]; if (v) return v.status === "active" ? "active" : v.status === "inactive" ? "inactive" : "unavailable";
    return (reservations[tid] || {})[n] ? "unavailable" : "inactive";
  };
  const data = {
    async listTournaments() { calls.list++; if (fail.list) return { ok: false, code: fail.list }; return { ok: true, tournaments: tournaments.map(t => ({ ...t })), asOf }; },
    async getTournament(id) { calls.get.push(id); const t = tournaments.find(x => x.id === id); return t ? { ok: true, tournament: { ...t }, asOf } : { ok: false, code: "not_found" }; },
    async checkTeam({ tournamentId, teamName }) { const n = norm(teamName); calls.team.push(tournamentId + "|" + n); if (fail.team || fail.reservation) return { status: "unavailable" }; return { status: statusOf(tournamentId, n) }; },
    async getPublicContact({ tournamentId, teamName }) {
      const n = norm(teamName), k = tournamentId + "|" + n; calls.contact.push(k); if (fail.team || fail.reservation) return { status: "unavailable" };
      if (contacts[k]) return contacts[k]; const v = verify[k]; if (v && v.status === "active") return v.publicContactEmail ? { status: "public", email: v.publicContactEmail } : { status: "not_public" };
      const st = statusOf(tournamentId, n); return st === "active" ? { status: "not_public" } : { status: st };
    },
  };
  return { kb, data, now: () => NOW, ...extra, _calls: calls };
}
export const engine = (o, extra) => E.createEngine({ ...mkDeps(o), ...(extra || {}) });
export async function say(eng, state, ...msgs) { const out = []; for (const m of msgs) out.push(await eng.reply(m, state)); return out; }

/* template text exactly as the engine renders it */
const ORGV = { EMAIL: kb.organization.email, WA: kb.organization.whatsapp, SITE: kb.organization.website, IG: kb.organization.instagram, IGH: kb.organization.instagramHandle };
export const T = (id, lang, v = {}) => (kb.templates[id][lang] || kb.templates[id].en).replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)).replace(/\{(\w+)\}/g, (m, k) => ORGV[k] ?? m);
export const FX = (id, lang) => (kb.fixed[id][lang] || kb.fixed[id].en).replace(/\{(\w+)\}/g, (m, k) => ORGV[k] ?? m);
