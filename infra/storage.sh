#!/usr/bin/env bash
# HelpDesk Cloud - Blob storage for ticket attachments.
# Usage: bash infra/storage.sh   (requires infra/network.sh to have created the resource group)
set -euo pipefail
source "$(dirname "$0")/env.sh"

echo "==> Storage account $STORAGE_ACCOUNT ($LOCATION)"
az storage account create --name "$STORAGE_ACCOUNT" --resource-group "$RG" --location "$LOCATION" \
  --sku Standard_LRS --kind StorageV2 --access-tier Hot \
  --allow-blob-public-access false --min-tls-version TLS1_2 --https-only true --output none

echo "==> Private blob container $STORAGE_CONTAINER"
az storage container create --account-name "$STORAGE_ACCOUNT" --name "$STORAGE_CONTAINER" \
  --auth-mode key --public-access off --output none

echo "==> Soft delete for blobs (7 days)"
az storage account blob-service-properties update --account-name "$STORAGE_ACCOUNT" \
  --resource-group "$RG" --enable-delete-retention true --delete-retention-days 7 --output none

echo "==> Done"
