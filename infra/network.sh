#!/usr/bin/env bash
# HelpDesk Cloud - network layer on Azure:
# resource group, VNet, public/private subnets, NSGs and private DNS zone for PostgreSQL.
# Usage: bash infra/network.sh   (requires `az login`; not idempotent, run once on an empty group)
set -euo pipefail
source "$(dirname "$0")/env.sh"

echo "==> Resource group $RG ($LOCATION)"
az group create --name "$RG" --location "$LOCATION" \
  --tags proyecto=servicios-cloud curso=utp-cloud --output none

echo "==> VNet and public subnet"
az network vnet create --resource-group "$RG" --name vnet-helpdesk --location "$LOCATION" \
  --address-prefixes 10.0.0.0/16 --subnet-name snet-public --subnet-prefixes 10.0.1.0/24 --output none

echo "==> Private subnet (delegated to PostgreSQL flexible server)"
az network vnet subnet create --resource-group "$RG" --vnet-name vnet-helpdesk \
  --name snet-private --address-prefixes 10.0.2.0/24 \
  --delegations Microsoft.DBforPostgreSQL/flexibleServers --output none

echo "==> Network security groups"
az network nsg create --resource-group "$RG" --name nsg-public --location "$LOCATION" --output none
az network nsg create --resource-group "$RG" --name nsg-private --location "$LOCATION" --output none

echo "==> Rules: public subnet (HTTP from Internet, SSH only from my IPv4)"
az network nsg rule create --resource-group "$RG" --nsg-name nsg-public \
  --name allow-http --priority 100 --direction Inbound --access Allow \
  --protocol Tcp --source-address-prefixes Internet \
  --destination-address-prefixes '*' --destination-port-ranges 80 --output none

MY_IP4=$(curl -4 -s https://ifconfig.me)
[ -n "$MY_IP4" ] || { echo "ERROR: could not get your public IPv4"; exit 1; }
echo "    My IPv4: $MY_IP4"
az network nsg rule create --resource-group "$RG" --nsg-name nsg-public \
  --name allow-ssh-myip --priority 110 --direction Inbound --access Allow \
  --protocol Tcp --source-address-prefixes "$MY_IP4" \
  --destination-address-prefixes '*' --destination-port-ranges 22 --output none

echo "==> Rules: private subnet (PostgreSQL only from the public subnet)"
az network nsg rule create --resource-group "$RG" --nsg-name nsg-private \
  --name allow-postgres-from-public --priority 100 --direction Inbound --access Allow \
  --protocol Tcp --source-address-prefixes 10.0.1.0/24 \
  --destination-address-prefixes '*' --destination-port-ranges 5432 --output none
az network nsg rule create --resource-group "$RG" --nsg-name nsg-private \
  --name deny-all-inbound --priority 4000 --direction Inbound --access Deny \
  --protocol '*' --source-address-prefixes '*' \
  --destination-address-prefixes '*' --destination-port-ranges '*' --output none

echo "==> Associate NSGs to subnets"
az network vnet subnet update --resource-group "$RG" --vnet-name vnet-helpdesk \
  --name snet-public --network-security-group nsg-public --output none
az network vnet subnet update --resource-group "$RG" --vnet-name vnet-helpdesk \
  --name snet-private --network-security-group nsg-private --output none

echo "==> Private DNS zone for PostgreSQL and link to the VNet"
az network private-dns zone create --resource-group "$RG" --name "$PG_DNS_ZONE" --output none
az network private-dns link vnet create --resource-group "$RG" --zone-name "$PG_DNS_ZONE" \
  --name link-vnet-helpdesk --virtual-network vnet-helpdesk --registration-enabled false --output none

echo "==> Done"
