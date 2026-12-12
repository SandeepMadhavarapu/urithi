// Encrypt a Daraja initiator password into a SecurityCredential (RSA PKCS#1 v1.5, base64).
// Run once per environment on YOUR machine, then store only the output as DARAJA_SECURITY_CREDENTIAL.
//
//   node scripts/daraja-security-credential.mjs path/to/SandboxCertificate.cer
//
// The password is read from the DARAJA_INITIATOR_PASSWORD environment variable so it never
// appears in your shell history. Download the certificate from the Daraja portal only.
import { publicEncrypt, constants, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";

const certPath = process.argv[2];
const password = process.env.DARAJA_INITIATOR_PASSWORD;
if (!certPath || !password) {
  console.error("Usage: set DARAJA_INITIATOR_PASSWORD, then run: node scripts/daraja-security-credential.mjs <certificate.cer>");
  process.exit(1);
}
const pem = readFileSync(certPath, "utf8");
const cert = new X509Certificate(pem);
console.error(`Certificate subject: ${cert.subject.split("\n").join(", ")}`);
console.error(`Valid until: ${cert.validTo}`);
const out = publicEncrypt({ key: cert.publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(password, "utf8"));
console.log(out.toString("base64"));
