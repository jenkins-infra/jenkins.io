#!/usr/bin/env bash

set -euo pipefail

# This script retrieves donation transaction data for Jenkins from the LFX Crowdfunding API.
# It paginates through results, validates each response, and keeps only public donor fields.

page_file="$(mktemp)"
all_donations_file="$(mktemp)"
merged_file="$(mktemp)"
trap 'rm -f "$page_file" "$all_donations_file" "$merged_file"' EXIT

printf '[]\n' > "$all_donations_file"

limit=100
offset=0

while :; do
  curl --silent --show-error --fail --compressed \
    "https://crowdfunding.linuxfoundation.org/api/initiatives/jenkins/transactions?type=donations&limit=${limit}&offset=${offset}" \
    -o "$page_file"

  # Validate that the response is valid JSON containing a data array and numeric totalCount.
  jq -e '(.data | type == "array") and (.totalCount | type == "number")' "$page_file" >/dev/null

  jq -s '.[0] + [.[1].data[] | {id, type, donorName, donorLogoUrl, donorType, date}]' \
    "$all_donations_file" "$page_file" > "$merged_file"
  mv "$merged_file" "$all_donations_file"

  total_count="$(jq -r '.totalCount' "$page_file")"
  page_count="$(jq -r '.data | length' "$page_file")"

  offset=$((offset + page_count))
  if [ "$page_count" -eq 0 ] || [ "$offset" -ge "$total_count" ]; then
    break
  fi
done

jq -ce 'select(length > 0)' "$all_donations_file"
