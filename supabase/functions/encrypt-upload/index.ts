// PHASE 2 — NOT DEPLOYED IN THE DEMO.
// Supabase Edge Function (Deno): Envelope-encrypts uploaded document with AES-256-GCM
// using a per-file DEK wrapped by a master key in Supabase Vault.
// Enforces JWT auth + AAL2 (TOTP MFA), magic-byte validation, 10 MB limit, and PDF JS rejection.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MAX_BYTES = 10 * 1024 * 1024;

function detectMagicMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return "application/pdf";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Enforce TOTP MFA (AAL2) before accepting vault uploads
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== "aal2") {
    return Response.json({ error: "TOTP MFA verification required" }, { status: 403 });
  }

  const form = await req.formData();
  const caseId = String(form.get("case_id") ?? "");
  const docType = String(form.get("doc_type") ?? "");
  const file = form.get("file");

  if (!caseId || !docType || !(file instanceof File)) {
    return Response.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Ownership check BEFORE touching storage: RLS returns no row for someone else's case.
  const { data: ownedCase } = await supabase
    .from("cases")
    .select("id")
    .eq("id", caseId)
    .maybeSingle();
  if (!ownedCase) {
    return Response.json({ error: "Case not found" }, { status: 404 });
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  if (rawBytes.byteLength === 0 || rawBytes.byteLength > MAX_BYTES) {
    return Response.json({ error: "Invalid file size (max 10 MB)" }, { status: 400 });
  }

  const detectedMime = detectMagicMime(rawBytes);
  if (!detectedMime) {
    return Response.json({ error: "Only PDF, JPEG, and PNG files are allowed" }, { status: 400 });
  }

  if (detectedMime === "application/pdf") {
    const ascii = new TextDecoder("latin1").decode(rawBytes);
    for (const token of ["/JavaScript", "/JS", "/EmbeddedFile", "/Launch", "/OpenAction"]) {
      if (ascii.includes(token)) {
        return Response.json({ error: "Malicious PDF content rejected" }, { status: 400 });
      }
    }
  }

  // Compute SHA-256 of plaintext
  const digestBuf = await crypto.subtle.digest("SHA-256", rawBytes);
  const sha256 = Array.from(new Uint8Array(digestBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  // Generate fresh 256-bit DEK and encrypt payload with AES-256-GCM
  const dek = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const dataIv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuf = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: dataIv }, dek, rawBytes)
  );

  // Retrieve master key from Supabase Vault via service-role client
  const adminClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );
  const { data: vaultKeyRow, error: vaultErr } = await adminClient
    .schema("vault")
    .from("decrypted_secrets")
    .select("decrypted_secret")
    .eq("name", Deno.env.get("URITHI_MASTER_KEY_VAULT_NAME") ?? "urithi_vault_master_key")
    .single();

  if (vaultErr || !vaultKeyRow?.decrypted_secret) {
    return Response.json({ error: "Vault master key unavailable" }, { status: 500 });
  }

  const kekBytes = Uint8Array.from(atob(vaultKeyRow.decrypted_secret), (c) => c.charCodeAt(0));
  const kek = await crypto.subtle.importKey("raw", kekBytes, "AES-GCM", false, ["encrypt"]);
  const rawDek = new Uint8Array(await crypto.subtle.exportKey("raw", dek));
  const dekIv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedDek = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: dekIv }, kek, rawDek)
  );
  rawDek.fill(0);

  const storagePath = `${userData.user.id}/${caseId}/${crypto.randomUUID()}.enc`;
  const { error: uploadErr } = await adminClient.storage
    .from("vault-documents")
    .upload(storagePath, encryptedBuf, { contentType: "application/octet-stream", upsert: false });

  if (uploadErr) {
    return Response.json({ error: "Encrypted storage write failed" }, { status: 500 });
  }

  const { error: insertErr } = await supabase.from("case_documents").insert({
    case_id: caseId,
    owner_id: userData.user.id,
    doc_type: docType,
    storage_path: storagePath,
    sha256,
    size_bytes: rawBytes.byteLength,
    mime: detectedMime,
    encrypted: true,
    wrapped_dek: btoa(String.fromCharCode(...wrappedDek)),
    // WebCrypto AES-GCM appends the 16-byte auth tag to the ciphertext.
    dek_iv: btoa(String.fromCharCode(...dekIv)),
    data_iv: btoa(String.fromCharCode(...dataIv)),
  });

  if (insertErr) {
    await adminClient.storage.from("vault-documents").remove([storagePath]);
    return Response.json({ error: "Metadata save failed" }, { status: 500 });
  }

  await supabase.from("case_events").insert({
    case_id: caseId,
    actor_id: userData.user.id,
    event: "DOCUMENT_UPLOADED",
  });

  return Response.json({ status: "encrypted_and_stored", sha256, mime: detectedMime }, { status: 201 });
});
