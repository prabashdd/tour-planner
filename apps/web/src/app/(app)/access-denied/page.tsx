import type { Metadata } from "next";
import { LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Access denied" };

export default function AccessDeniedPage() {
  return (
    <>
      <PageHeader title="Access denied" />
      <Card>
        <p className="text-sm leading-6 text-ink-2">Your role does not include this page. If you think it should, ask Head Office.</p>
        <div className="mt-5">
          <LinkButton href="/">Back to the dashboard</LinkButton>
        </div>
      </Card>
    </>
  );
}
