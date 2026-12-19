#!/usr/bin/env bash
# Backup-and-restore drill for the payout database. Run it before the first real payout, then monthly.
#
#   SOURCE_DATABASE_URL=...  TARGET_DATABASE_URL=...  bash scripts/restore-drill.sh [anchors.jsonl]
#
# 1. Backs up SOURCE with pg_dump (custom format, schema + data).
# 2. Restores it into TARGET, which must be an EMPTY database (never point this at production).
# 3. Proves the copy is trustworthy, not just present:
#    - the audit hash chain verifies end to end and its head matches the source's head,
#    - every saved anchor (if a file is given) still matches the restored chain,
#    - the ledger balances (sum 0, one pair per confirmed payout) and payout_integrity is empty,
#    - row counts match the source.
# Exits non-zero on any mismatch. Writes nothing to SOURCE.
set -euo pipefail

: "${SOURCE_DATABASE_URL:?set SOURCE_DATABASE_URL}"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (an empty database)}"
ANCHORS="${1:-}"
q() { psql "$1" -X -At -v ON_ERROR_STOP=1 -c "$2"; }

if [ "$(q "$TARGET_DATABASE_URL" "select count(*) from pg_tables where schemaname = 'public'")" != "0" ]; then
  echo "TARGET is not empty. Refusing to restore over existing tables." >&2
  exit 2
fi

dump="$(mktemp -t urithi-drill.XXXXXX.dump)"
trap 'rm -f "$dump" "$dump.list"' EXIT

start=$(date +%s)
pg_dump "$SOURCE_DATABASE_URL" -Fc --no-owner -n public -f "$dump"
# A fresh database already has the public schema: restore everything except that one entry.
pg_restore -l "$dump" | grep -v ' SCHEMA - public ' > "$dump.list"
pg_restore -d "$TARGET_DATABASE_URL" --no-owner --exit-on-error -L "$dump.list" "$dump"
took=$(( $(date +%s) - start ))

fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1 (expected $3, got $2)"; fail=1; fi; }

check "audit chain intact" "$(q "$TARGET_DATABASE_URL" "select intact from public.payout_audit_verify()")" "t"
check "audit head matches source" \
  "$(q "$TARGET_DATABASE_URL" "select seq || ':' || hash from public.payout_audit_head")" \
  "$(q "$SOURCE_DATABASE_URL" "select seq || ':' || hash from public.payout_audit_head")"
check "integrity problems" "$(q "$TARGET_DATABASE_URL" "select count(*) from public.payout_integrity")" "0"
check "ledger sums to zero" "$(q "$TARGET_DATABASE_URL" "select coalesce(sum(delta_cents), 0) from public.payout_postings")" "0"
check "one pair per confirmed payout" \
  "$(q "$TARGET_DATABASE_URL" "select count(*) from public.payout_postings")" \
  "$(q "$TARGET_DATABASE_URL" "select 2 * count(*) from public.payouts p where exists (select 1 from public.payout_postings x where x.key = p.key)")"
for t in payouts payout_postings payout_audit; do
  check "$t rows match source" "$(q "$TARGET_DATABASE_URL" "select count(*) from public.$t")" "$(q "$SOURCE_DATABASE_URL" "select count(*) from public.$t")"
done
# The restored database must still refuse ledger edits: try one for real (in a transaction) and expect refusal.
refused=$(psql "$TARGET_DATABASE_URL" -X -At -v ON_ERROR_STOP=1 -c "begin; update public.payout_postings set delta_cents = delta_cents; rollback;" 2>&1 | grep -c "append-only" || true)
check "ledger still refuses edits after restore" "$refused" "1"

if [ -n "$ANCHORS" ]; then
  if AUDIT_DATABASE_URL="$TARGET_DATABASE_URL" node "$(dirname "$0")/audit-anchor.mjs" check --file "$ANCHORS" >/dev/null; then
    echo "PASS  saved anchors match the restored chain"
  else
    echo "FAIL  saved anchors do not match the restored chain"; fail=1
  fi
fi

echo "Backup + restore took ${took}s."
if [ "$fail" = 0 ]; then echo "DRILL PASSED"; else echo "DRILL FAILED"; exit 1; fi
