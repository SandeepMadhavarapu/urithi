# Verify the local sample only. Never infer issuer authority.
param([string]$Pdf="$PSScriptRoot\sample.pdf",[string]$Pin=(Get-Content -Raw "$PSScriptRoot\sample.pin"))
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
if((Get-Item -LiteralPath $Pdf).Length -gt 10485760){throw 'Size limit'}
$b=[IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Pdf).Path)
$s=[Text.Encoding]::ASCII.GetString($b)
$m=[regex]::Matches($s,'/ByteRange\s*\[\s*0\s+(\d+)\s+(\d+)\s+(\d+)\s*\]\s*/Contents\s*(<([0-9a-fA-F]+)>)')
if($m.Count -ne 1 -or !$s.StartsWith('%PDF-') -or !$s.Contains('/adbe.pkcs7.detached')){throw 'Unsupported signature profile'}
$g=$m[0].Groups
$a=[int]$g[1].Value
$end=[int]$g[2].Value
$n=[int]$g[3].Value
if($a -ne $g[4].Index -or $end -ne $a+$g[4].Length -or $n -ne $b.Length-$end){throw 'Uncovered bytes'}
$bytes=New-Object byte[] ($a+$n)
[Array]::Copy($b,0,$bytes,0,$a)
[Array]::Copy($b,$end,$bytes,$a,$n)
$hex=$g[5].Value
if($hex.Length%2 -or $hex.Length -gt 131072){throw 'CMS size'}
$raw=New-Object byte[] ($hex.Length/2)
for($i=0;$i -lt $raw.Length;$i++){$raw[$i]=[Convert]::ToByte($hex.Substring($i*2,2),16)}
$info=[Security.Cryptography.Pkcs.ContentInfo]::new($bytes)
$cms=[Security.Cryptography.Pkcs.SignedCms]::new($info,$true)
$cms.Decode($raw)
if($cms.SignerInfos.Count -ne 1 -or $cms.SignerInfos[0].DigestAlgorithm.Value -ne '2.16.840.1.101.3.4.2.1'){throw 'Expected one SHA256 signer'}
$cms.CheckSignature($true)
$cert=$cms.SignerInfos[0].Certificate
$sha=[Security.Cryptography.SHA256]::Create()
$actual=[BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-','')
if($actual -ne $Pin.Trim() -or (Get-Date) -lt $cert.NotBefore -or (Get-Date) -gt $cert.NotAfter){throw 'Signer not pinned or expired'}
Write-Output 'PASS | detached CMS signature and certificate pin. No issuer authority or revocation check.'
