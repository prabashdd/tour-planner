import { describe, expect, it } from "vitest";
import { intentsFor } from "./handlers";

const ctx = { appUrl: "https://app.example.test", companyName: "Serene Travels (Pvt) Ltd" };
const agentId = "11111111-1111-4111-8111-111111111111";

describe("intentsFor", () => {
  it("FR-13.1: a finalized quotation tells its Agent, with the total, validity and a link", () => {
    const [intent, ...rest] = intentsFor(
      { type: "quotation.finalized", subjectType: "quotation", subjectId: "12", payload: { quotationId: 12, reference: "QT-2026-0012", agentId, clientName: "The Fernando family", totalCents: 241540, validUntil: "2026-12-05", by: "APPROVED", managerName: "Mala Manager" } },
      ctx,
    );
    expect(rest).toEqual([]);
    expect(intent).toMatchObject({ userId: agentId, kind: "quotation.finalized", title: "QT-2026-0012 is finalized", link: "/quotations/12", ref: "quotation:12" });
    expect(intent!.body).toContain("The Fernando family");
    expect(intent!.body).toContain("Mala Manager approved it");
    expect(intent!.body).toContain("$2,415.40");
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
