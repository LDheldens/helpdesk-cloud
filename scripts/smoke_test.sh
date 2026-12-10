#!/usr/bin/env sh
# Smoke test of a running deployment: health, auth, ticket, attachment, dashboard (optional), instance rotation.
#   scripts/smoke_test.sh [BASE_URL]        default http://localhost
# Optional: SMOKE_STAFF_EMAIL / SMOKE_STAFF_PASSWORD (agent or admin) to also check the dashboard.
# Exit status is non-zero as soon as one check fails.
set -eu

BASE="${1:-http://localhost}"
API="$BASE/api/v1"
PASSWORD="SmokeTest-$(date +%s)!"
EMAIL="smoke.$(date +%s).$$@example.com"
TMP_FILE="$(mktemp)"
TMP_DOWN="$(mktemp)"
trap 'rm -f "$TMP_FILE" "$TMP_DOWN"' EXIT

fail() { echo "FAIL  $*" >&2; exit 1; }
pass() { echo "ok    $*"; }
# First occurrence of a string field. A greedy sed would capture the LAST "id"
# (for example creator.id instead of the ticket id), so grep+cut is used on purpose.
json_field() { grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | cut -d'"' -f4; }

# 1. Load balancer probe through the entry point
[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/healthz")" = 200 ] || fail "/healthz is not 200"
pass "/healthz"

# 2. Readiness: the database must be up; "degraded" (Redis or storage) is acceptable
READY="$(curl -s "$BASE/api/health/ready")"
echo "$READY" | grep -q '"status":"\(ok\|degraded\)"' || fail "/api/health/ready: $READY"
pass "/api/health/ready -> $(echo "$READY" | json_field status)"

# 3. Register and log in (fresh user, no seed data needed)
REG_CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/register" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"full_name\":\"Smoke Test\",\"password\":\"$PASSWORD\"}")"
[ "$REG_CODE" = 201 ] || fail "register returned $REG_CODE"
TOKEN="$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | json_field access_token)"
[ -n "$TOKEN" ] || fail "login did not return a token"
pass "register + login"

# 4. Create a project (the smoke user becomes its owner) and a card in it.
#    The worker adds a system comment shortly after.
PROJECT="$(curl -s -X POST "$API/projects" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"name\":\"Smoke $EMAIL\",\"description\":\"Proyecto temporal creado por el smoke test\",\"color\":\"blue\"}" \
  | json_field id)"
[ -n "$PROJECT" ] || fail "project creation failed"
pass "project created ($PROJECT)"
TICKET="$(curl -s -X POST "$API/projects/$PROJECT/tickets" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Smoke test ticket","description":"Creado por scripts/smoke_test.sh","category":"otros","priority":"low"}' \
  | json_field id)"
[ -n "$TICKET" ] || fail "ticket creation failed"
pass "ticket created ($TICKET)"

# 5. Upload a PNG and download it back, byte for byte
printf '\211PNG\r\n\032\n' > "$TMP_FILE"
head -c 128 /dev/zero >> "$TMP_FILE"
UP_CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/tickets/$TICKET/attachments" \
  -H "Authorization: Bearer $TOKEN" -F "file=@$TMP_FILE;filename=smoke-test.png;type=image/png")"
[ "$UP_CODE" = 201 ] || fail "attachment upload returned $UP_CODE"
ATTACHMENT="$(curl -s "$API/tickets/$TICKET/attachments" -H "Authorization: Bearer $TOKEN" | json_field id)"
curl -s -o "$TMP_DOWN" "$API/attachments/$ATTACHMENT/download" -H "Authorization: Bearer $TOKEN"
cmp -s "$TMP_FILE" "$TMP_DOWN" || fail "downloaded attachment differs from the upload"
pass "attachment uploaded and downloaded byte-for-byte"

# 6. Board and project dashboard (the smoke user is the project owner)
BOARD_CODE="$(curl -s -o /dev/null -w '%{http_code}' "$API/projects/$PROJECT/board" -H "Authorization: Bearer $TOKEN")"
[ "$BOARD_CODE" = 200 ] || fail "board returned $BOARD_CODE"
DASH_CODE="$(curl -s -o /dev/null -w '%{http_code}' "$API/projects/$PROJECT/dashboard/stats" -H "Authorization: Bearer $TOKEN")"
[ "$DASH_CODE" = 200 ] || fail "dashboard returned $DASH_CODE"
pass "board and project dashboard"

# 7. Which instance answers: 10 requests; more than one value proves load balancing
echo "      instances answering (X-Served-By, 10 requests):"
SEEN="$(i=0; while [ $i -lt 10 ]; do
  curl -s -D - -o /dev/null "$BASE/api/health/live" | tr -d '\r' | sed -n 's/^[Xx]-[Ss]erved-[Bb]y: //p'
  i=$((i + 1))
done | sort | uniq -c)"
echo "$SEEN" | sed 's/^/        /'
[ -n "$SEEN" ] || fail "no X-Served-By header received"

echo "SMOKE TEST PASSED"
