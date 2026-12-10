#!/usr/bin/env bash
# HelpDesk Cloud - PostgreSQL flexible server with private access (VNet integration).
# Usage: bash infra/database.sh   (requires infra/network.sh; admin password in ~/.helpdesk-secrets)
set -euo pipefail
source "$(dirname "$0")/env.sh"

PASS_FILE="$HOME/.helpdesk-secrets/pg_admin_password"
[ -s "$PASS_FILE" ] || { echo "ERROR: missing $PASS_FILE"; exit 1; }
PG_PASS=$(cat "$PASS_FILE")

VNET_ID=$(az network vnet show --resource-group "$RG" --name vnet-helpdesk --query id --output tsv)
ZONE_ID=$(az network private-dns zone show --resource-group "$RG" --name "$PG_DNS_ZONE" --query id --output tsv)

echo "==> PostgreSQL flexible server $PG_SERVER ($LOCATION), Burstable B1ms, 32 GB, private access"
az postgres flexible-server create \
  --resource-group "$RG" \
  --name "$PG_SERVER" \
  --location "$LOCATION" \
  --version 16 \
  --tier Burstable \
  --sku-name Standard_B1ms \
  --storage-size 32 \
  --admin-user helpdeskadmin \
  --admin-password "$PG_PASS" \
  --vnet "$VNET_ID" \
  --subnet snet-private \
  --private-dns-zone "$ZONE_ID" \
  --backup-retention 7 \
  --yes \
  --output none
unset PG_PASS

echo "==> Database helpdesk"
az postgres flexible-server db create \
  --resource-group "$RG" \
  --server-name "$PG_SERVER" \
  --name helpdesk \
  --output none

echo "==> Done"
