#!/usr/bin/env bash

set -euo pipefail

# This script retrieves transaction data for a specific project from the LFX Crowdfunding API.
# The project is identified by its ID in the API request URL.
# The retrieved data is in JSON format and is saved to a temporary file.
# The script validates the response and filters the JSON data to select certain fields and remove others.

transactions_file="$(mktemp)"
trap 'rm -f "$transactions_file"' EXIT

# Send a GET request to the LFX Crowdfunding API to retrieve transaction data for a specific project.
curl --silent --show-error --fail --compressed \
  'https://api.crowdfunding.lfx.linuxfoundation.org/v1/projects/bce45251-1ff4-4131-9699-0a0017b31495/transactions' \
  -H 'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:126.0) Gecko/20100101 Firefox/126.0' \
  -H 'Accept: application/json, text/plain, */*' \
  -H 'Accept-Language: en-US,en;q=0.5' \
  -H 'Origin: https://crowdfunding.lfx.linuxfoundation.org' \
  -H 'Connection: keep-alive' \
  -H 'Sec-Fetch-Dest: empty' \
  -H 'Sec-Fetch-Mode: cors' \
  -H 'Sec-Fetch-Site: same-site' \
  -H 'Pragma: no-cache' \
  -H 'Cache-Control: no-cache' \
  -H 'TE: trailers' \
  -o "$transactions_file"

# Validate that the response is valid JSON containing an entries array before filtering.
jq -e '.entries | type == "array"' "$transactions_file" >/dev/null

# Process the JSON data to select certain fields and remove others.
# The jq command is used to filter the JSON data.
# The filter selects entries where the 'type' field is not 'expense'.
# If the 'organizationId' field of the 'organization' object is empty, the 'organization' object is removed.
# The 'merchantName', 'amountInCents', 'feesMerchantInCents', 'feesPlatformInCents', 'creditInCents', 'runningBalanceInCents', 'deltaInCents', 'submitterName', and 'description' fields are removed.
jq -ce '[.entries[] | select(.type != "expense") | if .organization.organizationId == "" then del(.organization) else . end | del(.merchantName, .amountInCents, .feesMerchantInCents, .feesPlatformInCents, .creditInCents, .runningBalanceInCents, .deltaInCents, .submitterName, .description)] | select(length > 0)' "$transactions_file"
