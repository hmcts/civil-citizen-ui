#!/usr/bin/env bash

set -eu

params="$1"
# The civil-service branch, tag or pr-N to take the definitions from.
civilServiceRef="${2:-master}"

rm -rf ccd-definition civil-ccd-definition

./bin/pull-civil-ccd-definitions.sh "${civilServiceRef}"

if [ ! -d "ccd-definition/civil" ]; then
  echo "Unable to locate civil CCD definition directory at ccd-definition/civil."
  exit 1
fi

definition_input_dir=$(realpath 'ccd-definition/civil')
definition_output_file="$(realpath ".")/build/ccd-development-config/ccd-civil-dev.xlsx"

./bin/shared/import-ccd-definition.sh "${definition_input_dir}" "${definition_output_file}" "${params}"
