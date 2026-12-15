# Optional fixture generator. Python cryptography. Never persists the signing key.
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.serialization import pkcs7
from datetime import datetime,timezone,timedelta
from pathlib import Path
key=rsa.generate_private_key(65537,2048)
name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'Urithi Synthetic Lab')])
now=datetime.now(timezone.utc)
cert=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=365)).sign(key,hashes.SHA256())
stream=b'BT /F1 18 Tf 55 710 Td (URITHI   /   SYNTHETIC RECORD) Tj 0 -50 Td (Case UR-1001   -   Training only) Tj ET'
objects=[b'<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R] /SigFlags 3 >> >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [6 0 R] >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',b'<< /Length %d >>\nstream\n'%len(stream)+stream+b'\nendstream',b'<< /Type /Annot /Subtype /Widget /FT /Sig /T (Training) /V 7 0 R /Rect [0 0 0 0] /P 3 0 R >>',b'<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 XXXXXXXXXX YYYYYYYYYY ZZZZZZZZZZ] /Contents <'+b'0'*8192+b'> >>']
pdf=b'%PDF-1.7\n'; offsets=[]
for i,obj in enumerate(objects):
 offsets.append(len(pdf));pdf+=b'%d 0 obj\n'%(i+1)+obj+b'\nendobj\n'
pos=len(pdf)
pdf+=b'xref\n0 8\n0000000000 65535 f \n'+b''.join(b'%010d 00000 n \n'%o for o in offsets)+b'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%pos
a=pdf.index(b'<'+b'0'*8192);b=a+8194
pdf=pdf.replace(b'XXXXXXXXXX YYYYYYYYYY ZZZZZZZZZZ',b'%010d %010d %010d'%(a,b,len(pdf)-b))
sig=pkcs7.PKCS7SignatureBuilder().set_data(pdf[:a]+pdf[b:]).add_signer(cert,key,hashes.SHA256()).sign(serialization.Encoding.DER,[pkcs7.PKCS7Options.DetachedSignature,pkcs7.PKCS7Options.Binary])
assert len(sig)<4096
Path('sample.pdf').write_bytes(pdf[:a+1]+sig.hex().encode().ljust(8192,b'0')+pdf[b-1:])
Path('sample.pin').write_text(cert.fingerprint(hashes.SHA256()).hex())
