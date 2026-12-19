import { v } from "convex/values";
import { query, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { caseCode, clinicYear, requirePermission } from "./lib/access";

const DAY = 24 * 60 * 60 * 1000;

function clinicDay(ms: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Tijuana" }).format(ms);
}

function makeNames(ctx: QueryCtx) {
  const cache = new Map<string, string>();
  return async (userId: Id<"users"> | undefined) => {
    if (!userId) return "—";
    if (!cache.has(userId)) {
      const p = await ctx.db
        .query("profiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      cache.set(userId, p?.name ?? "Usuario");
    }
    return cache.get(userId)!;
  };
}

/** Lo más reciente primero, hasta llegar a `since`. */
async function since<T extends "cases" | "events" | "services" | "reports" | "adminEvents">(
  ctx: QueryCtx,
  table: T,
  from: number,
  max = 5000,
): Promise<Doc<T>[]> {
  const out: Doc<T>[] = [];
  for await (const doc of ctx.db.query(table).order("desc")) {
    if (doc._creationTime < from || out.length >= max) break;
    out.push(doc as Doc<T>);
  }
  return out;
}

/** Estadísticas de la operación para el dashboard administrativo. */
export const stats = query({
  args: { days: v.number() },
  handler: async (ctx, { days }) => {
    await requirePermission(ctx, "verAdministracion");
    const span = Math.min(Math.max(Math.round(days), 1), 365);
    const now = Date.now();
    const from = now - span * DAY;
    const nameOf = makeNames(ctx);

    const cases = await since(ctx, "cases", from);
    const services = await since(ctx, "services", from);
    const reports = await since(ctx, "reports", from);

    // Pacientes por día, con los días sin pacientes en cero.
    const perDayMap = new Map<string, number>();
    for (let t = from + DAY; t <= now + 1; t += DAY) perDayMap.set(clinicDay(t), 0);
    for (const c of cases) {
      const d = clinicDay(c._creationTime);
      perDayMap.set(d, (perDayMap.get(d) ?? 0) + 1);
    }

    const perDoctorMap = new Map<string, number>();
    for (const c of cases) {
      const name = c.medicoId ? await nameOf(c.medicoId) : "Sin asignar";
      perDoctorMap.set(name, (perDoctorMap.get(name) ?? 0) + 1);
    }

    // Tiempo desde que llega hasta que está listo.
    const durations: number[] = [];
    let hospitalized = 0;
    for (const c of cases) {
      const events = await ctx.db
        .query("events")
        .withIndex("by_case", (q) => q.eq("caseId", c._id))
        .collect();
      const ready = events.find((e) => e.kind === "listo" || e.kind === "regreso");
      if (ready) durations.push(ready._creationTime - c._creationTime);
      if (events.some((e) => e.kind === "hospitalizacion")) hospitalized++;
    }

    const count = <T extends string>(items: T[]) =>
      items.reduce<Record<string, number>>((acc, k) => ((acc[k] = (acc[k] ?? 0) + 1), acc), {});

    const openNow = await ctx.db.query("cases").withIndex("by_status", (q) => q.eq("status", "abierto")).collect();
    const closedNow = await ctx.db.query("cases").withIndex("by_status", (q) => q.eq("status", "cerrado")).collect();

    return {
      days: span,
      totalCases: cases.length,
      perDay: [...perDayMap.entries()].map(([day, n]) => ({ day, n })),
      perDoctor: [...perDoctorMap.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
      openCases: openNow.length,
      closedCases: closedNow.length,
      hospitalizedNow: openNow.filter((c) => c.clinicalStatus === "hospitalizado").length,
      hospitalizedInRange: hospitalized,
      avgHoursToReady: durations.length
        ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length / 3600000) * 10) / 10
        : null,
      readyCount: durations.length,
      authorizations: count(services.filter((s) => s.authorization !== "no_requiere").map((s) => s.authorization)),
      reports: count(reports.map((r) => r.status)),
      reportsSent: reports.filter((r) => r.sentAt).length,
    };
  },
});

/**
 * Auditoría: quién hizo qué, sobre qué paciente y cuándo. Junta la actividad
 * de los casos con las acciones administrativas (usuarios y roles).
 */
export const audit = query({
  args: { days: v.number(), userId: v.optional(v.id("users")), text: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, "verAdministracion");
    const from = Date.now() - Math.min(Math.max(args.days, 1), 365) * DAY;
    const nameOf = makeNames(ctx);
    const caseInfo = new Map<string, { code: string; petName: string }>();
    const infoOf = async (caseId: Id<"cases">) => {
      if (!caseInfo.has(caseId)) {
        const c = await ctx.db.get(caseId);
        const pet = c ? await ctx.db.get(c.petId) : null;
        caseInfo.set(caseId, {
          code: c ? (c.code ?? caseCode(clinicYear(c._creationTime), c.folio)) : "",
          petName: pet?.name ?? "",
        });
      }
      return caseInfo.get(caseId)!;
    };

    const rows: {
      _id: string;
      at: number;
      who: string;
      userId: Id<"users">;
      what: string;
      patient: string;
      caseId: Id<"cases"> | null;
      admin: boolean;
    }[] = [];
    for (const e of await since(ctx, "events", from, 3000)) {
      if (args.userId && e.userId !== args.userId) continue;
      const info = await infoOf(e.caseId);
      rows.push({
        _id: e._id,
        at: e._creationTime,
        who: await nameOf(e.userId),
        userId: e.userId,
        what: e.action,
        patient: info.petName ? `${info.petName} · ${info.code}` : info.code,
        caseId: e.caseId,
        admin: false,
      });
    }
    for (const e of await since(ctx, "adminEvents", from, 1000)) {
      if (args.userId && e.userId !== args.userId) continue;
      rows.push({
        _id: e._id,
        at: e._creationTime,
        who: await nameOf(e.userId),
        userId: e.userId,
        what: e.action,
        patient: "",
        caseId: null,
        admin: true,
      });
    }
    const q = args.text?.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) => `${r.who} ${r.what} ${r.patient}`.toLowerCase().includes(q))
      : rows;
    return filtered.sort((a, b) => b.at - a.at).slice(0, 500);
  },
});

/** Para el filtro de la auditoría. */
export const people = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, "verAdministracion");
    const ps = await ctx.db.query("profiles").collect();
    return ps.map((p) => ({ userId: p.userId, name: p.name }));
  },
});
