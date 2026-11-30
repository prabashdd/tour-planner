import { describe, expect, it } from "vitest";
import { intentsFor } from "./handlers";

const ctx = { appUrl: "https://app.example.test", companyName: "Serene Travels (Pvt) Ltd" };
const agentId = "11111111-1111-4111-8111-111111111111";

describe("intentsFor", () => {
  it("FR-13.1: a finalized quotation tells its Agent, with the validity and a link (no total: ADR 0073)", () => {
    const [intent, ...rest] = intentsFor(
      { type: "quotation.finalized", subjectType: "quotation", subjectId: "12", payload: { quotationId: 12, reference: "QT-2026-0012", agentId, clientName: "The Fernando family", totalCents: 241540, validUntil: "2026-12-05", by: "APPROVED", managerName: "Mala Manager" } },
      ctx,
    );
    expect(rest).toEqual([]);
    expect(intent).toMatchObject({ userId: agentId, kind: "quotation.finalized", title: "QT-2026-0012 is finalized", link: "/quotations/12", ref: "quotation:12" });
    expect(intent!.body).toContain("The Fernando family");
    expect(intent!.body).toContain("Mala Manager approved it");
    expect(intent!.body).not.toContain("$2,415.40"); // ADR 0073: the Agent is told it is final, not what it costs
    expect(intent!.body).toContain("5 Dec 2026");
    const text = intent!.emailText("Asela");
    expect(text.startsWith("Hello Asela,")).toBe(true);
    expect(text).toContain("https://app.example.test/quotations/12");
    expect(text.trimEnd().endsWith("Serene Travels (Pvt) Ltd")).toBe(true);
  });

  it("a Head Office finalize does not claim a Manager approved it", () => {
    const [intent] = intentsFor({ type: "quotation.finalized", subjectType: "quotation", subjectId: "3", payload: { quotationId: 3, reference: "QT-2026-0003", agentId, clientName: "", totalCents: 100, validUntil: "2026-12-05", by: "FINALIZED", managerName: null } }, ctx);
    expect(intent!.body).not.toContain("approved");
    expect(intent!.body.startsWith("Finalized.")).toBe(true);
  });

  it("a returned quotation carries the Manager's comment", () => {
    const [intent] = intentsFor({ type: "quotation.returned", subjectType: "quotation", subjectId: "7", payload: { quotationId: 7, reference: "QT-2026-0007", agentId, clientName: "Mr and Mrs Hughes", comment: "Raise the markup to 8%.", managerName: "Mala Manager" } }, ctx);
    expect(intent).toMatchObject({ kind: "quotation.returned", title: "QT-2026-0007 was returned to you" });
    expect(intent!.body).toContain("Raise the markup to 8%.");
    expect(intent!.emailText("Asela")).toContain("Comment: Raise the markup to 8%.");
  });

  it("an unknown event or an unusable payload tells nobody (it is marked done, not retried for ever)", () => {
    expect(intentsFor({ type: "something.else", subjectType: "x", subjectId: "1", payload: { quotationId: 1, reference: "R", agentId } }, ctx)).toEqual([]);
    expect(intentsFor({ type: "quotation.finalized", subjectType: "quotation", subjectId: "1", payload: { reference: "R" } }, ctx)).toEqual([]);
    expect(intentsFor({ type: "quotation.returned", subjectType: "quotation", subjectId: "1", payload: null }, ctx)).toEqual([]);
  });
});

describe("intentsFor: the office roles (ADR 0041)", () => {
  const base = { quotationId: 21, reference: "QT-2026-0021", agentId, clientName: "The Smith family", actorId: "22222222-2222-4222-8222-222222222222", startDate: "2027-02-10", endDate: "2027-02-14", needsTransport: true };
  const moved = (to: string, over: Record<string, unknown> = {}) => intentsFor({ type: "quotation.moved", subjectType: "quotation", subjectId: "21", payload: { ...base, from: "X", to, ...over } }, ctx);
  const who = (list: ReturnType<typeof moved>) => list.map((i) => i.userId ?? i.audience);

  it("a submitted quotation tells the Managers, but only when it needs a review", () => {
    const submitted = (reviewRequired: boolean) => intentsFor({ type: "quotation.submitted", subjectType: "quotation", subjectId: "21", payload: { ...base, totalCents: 57038, reviewRequired } }, ctx);
    expect(submitted(true)).toHaveLength(1);
    expect(submitted(true)[0]).toMatchObject({ audience: "OPERATIONS", title: "QT-2026-0021 is waiting for review", link: "/quotations/21" });
    expect(submitted(true)[0]!.body).toContain("$570.38");
    expect(submitted(false)).toEqual([]);
  });

  it("each status change tells the role that has to act next", () => {
    expect(who(moved("AGENT_CONFIRMED"))).toEqual(["OPERATIONS"]);
    expect(who(moved("CONVERTED"))).toEqual(["TRANSPORT", "RESERVATION"]);
    expect(who(moved("CONFIRMED"))).toEqual([agentId, "RESERVATION", "TRANSPORT", "ACCOUNTS"]);
    expect(who(moved("COMPLETED"))).toEqual(["ACCOUNTS"]);
    expect(who(moved("IN_PROGRESS"))).toEqual([]);
    const [reservation] = moved("CONFIRMED").filter((i) => i.audience === "RESERVATION");
    expect(reservation!.title).toBe("QT-2026-0021 is confirmed: make the hotel vouchers");
    expect(reservation!.body).toContain("10 Feb 2027 to 14 Feb 2027");
  });

  it("a trip that needs no vehicle does not trouble Transport", () => {
    expect(who(moved("CONVERTED", { needsTransport: false }))).toEqual(["RESERVATION"]);
    expect(who(moved("CONFIRMED", { needsTransport: false }))).toEqual([agentId, "RESERVATION", "ACCOUNTS"]);
  });

  it("a cancellation tells everyone involved, with the reason and what each has to undo", () => {
    const list = moved("CANCELLED", { comment: "The client changed plans" });
    expect(who(list)).toEqual([agentId, "OPERATIONS", "RESERVATION", "TRANSPORT", "ACCOUNTS"]);
    expect(list.every((i) => i.body.includes("The client changed plans"))).toBe(true);
    expect(list.find((i) => i.audience === "RESERVATION")!.emailText("Ravi")).toContain("Release the hotels.");
    expect(list.find((i) => i.audience === "ACCOUNTS")!.emailText("Anusha")).toContain("credit note");
  });

  it("the other events: flights changed, vehicle and driver allocated, hotel vouchers made", () => {
    const flights = intentsFor({ type: "quotation.flights_changed", subjectType: "quotation", subjectId: "21", payload: { ...base, flights: "arrives 11:15 (UL 504); departs 20:15 (UL 505)" } }, ctx);
    expect(who(flights)).toEqual(["TRANSPORT", "RESERVATION"]);
    expect(flights[0]!.body).toContain("arrives 11:15 (UL 504)");

    const ready = intentsFor({ type: "booking.resources_ready", subjectType: "quotation", subjectId: "21", payload: { ...base, vehicle: "KX-9876 · Car, 2 seats", driver: "SANATH DE SILVA" } }, ctx);
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ audience: "OPERATIONS", title: "QT-2026-0021 has its vehicle and driver" });
    expect(ready[0]!.body).toContain("vehicle KX-9876 · Car, 2 seats and driver SANATH DE SILVA");

    const first = intentsFor({ type: "booking.hotel_vouchers_issued", subjectType: "quotation", subjectId: "21", payload: { ...base, again: false } }, ctx);
    const again = intentsFor({ type: "booking.hotel_vouchers_issued", subjectType: "quotation", subjectId: "21", payload: { ...base, again: true } }, ctx);
    expect(first[0]!.title).toBe("QT-2026-0021: hotel vouchers made");
    expect(again[0]!.title).toBe("QT-2026-0021: hotel vouchers issued again");
  });

  it("every email greets the person and links to the booking", () => {
    for (const intent of moved("CONVERTED")) {
      const text = intent.emailText("Tharindu");
      expect(text.startsWith("Hello Tharindu,")).toBe(true);
      expect(text).toContain("https://app.example.test/quotations/21");
    }
  });
});
