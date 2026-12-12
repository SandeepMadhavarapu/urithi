// PHASE 2 — NOT DEPLOYED IN THE DEMO.
// Supabase Scheduled Edge Function (Cron: daily)
// Retention policy: purge_after = closed_at + 90 days.
// Performs crypto-shredding (wipes wrapped DEKs + removes Storage blobs + deletes expired cases).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async () => {
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const nowIso = new Date().toISOString();
  const { data: expiredCases, error } = await admin
    .from("cases")
    .select("id")
    .lte("purge_after", nowIso);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  let purgedCases = 0;
  let purgedDocs = 0;

  for (const c of expiredCases ?? []) {
    const { data: docs } = await admin
      .from("case_documents")
      .select("id, storage_path")
      .eq("case_id", c.id);

    const paths = (docs ?? []).map((d) => d.storage_path);
    if (paths.length > 0) {
      await admin.storage.from("vault-documents").remove(paths);
      purgedDocs += paths.length;
    }

    // Crypto-shred: delete case (cascades case_documents and wrapped DEKs)
    const { error: delErr } = await admin.from("cases").delete().eq("id", c.id);
    if (!delErr) {
      purgedCases += 1;
      // The audit trail survives the purge (no FK cascade on case_events).
      await admin.from("case_events").insert({ case_id: c.id, actor_id: null, event: "CASE_PURGED_RETENTION" });
    }
  }

  return Response.json({
    purged_at: nowIso,
    purged_cases: purgedCases,
    purged_documents: purgedDocs,
  });
});
