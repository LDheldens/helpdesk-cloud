#!/usr/bin/env bash
# HelpDesk Cloud - public Standard Load Balancer for the application VMs.
# Usage: bash infra/loadbalancer.sh   (requires infra/network.sh; not idempotent)
set -euo pipefail
source "$(dirname "$0")/env.sh"

echo "==> Public IP"
az network public-ip create --resource-group "$RG" --name pip-lb-helpdesk --location "$LOCATION" \
  --sku Standard --allocation-method Static --version IPv4 --output none

echo "==> Load balancer (frontend + backend pool)"
az network lb create --resource-group "$RG" --name lb-helpdesk --location "$LOCATION" --sku Standard \
  --public-ip-address pip-lb-helpdesk --frontend-ip-name fe-public --backend-pool-name be-app --output none

echo "==> Health probe (GET /healthz on port 80)"
az network lb probe create --resource-group "$RG" --lb-name lb-helpdesk --name probe-healthz \
  --protocol Http --port 80 --path /healthz --interval 5 --threshold 2 --output none

echo "==> Rule: HTTP 80 -> backend pool (also gives the pool outbound Internet through the LB IP)"
az network lb rule create --resource-group "$RG" --lb-name lb-helpdesk --name rule-http \
  --protocol Tcp --frontend-port 80 --backend-port 80 --frontend-ip-name fe-public \
  --backend-pool-name be-app --probe-name probe-healthz --idle-timeout 4 --output none

echo "==> NAT rules: SSH through the LB IP (2201 -> vm1, 2202 -> vm2, 2203 -> vm3)"
for i in 1 2 3; do
  az network lb inbound-nat-rule create --resource-group "$RG" --lb-name lb-helpdesk \
    --name "ssh-vm$i" --protocol Tcp --frontend-port "220$i" --backend-port 22 \
    --frontend-ip-name fe-public --output none
done

echo "==> Done. Load balancer public IP:"
az network public-ip show --resource-group "$RG" --name pip-lb-helpdesk --query ipAddress --output tsv
