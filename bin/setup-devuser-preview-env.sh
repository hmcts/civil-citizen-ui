# ccdBranch and generalAppCCDBranch are no longer used: the CCD definitions come from civil-service at
# civilServiceRef. They keep their places so the other arguments do too.
ccdBranch=${1:-master}
camundaBranch=${2:-master}
dmnBranch=${3:-master}
waStandaloneBranch=${4:-master}
generalAppCCDBranch=${5:-master}
# The civil-service branch, tag or pr-N to take the CCD definitions from.
civilServiceRef=${6:-master}

if [ "${ccdBranch}" != master ] || [ "${generalAppCCDBranch}" != master ]; then
  echo "WARNING: the CCD definition branches (${ccdBranch}, ${generalAppCCDBranch}) are ignored. The definitions come from civil-service ${civilServiceRef}."
fi

echo "Loading Environment Variables"
source ./bin/variables/load-dev-user-preview-environment-variables.sh
. ./bin/shared/idam-get-tokens.sh

echo "Importing Roles to the CCD pod"
./bin/shared/add-roles.sh

echo "Importing Camunda definitions"
./bin/pull-latest-camunda-files.sh ${camundaBranch}
./bin/pull-latest-dmn-files.sh ${dmnBranch}
./bin/pull-latest-camunda-wa-files.sh ${waStandaloneBranch}
rm -rf $(pwd)/civil-bpmn

echo "Importing CCD definitions"
./bin/import-ccd-definition.sh "-e *-prod.json,*-shuttered.json" "${civilServiceRef}"
rm -rf $(pwd)/ccd-definition
./bin/import-ga-ccd-definition.sh "-e *-prod.json" "${civilServiceRef}"
rm -rf $(pwd)/ga-ccd-definition

rm -rf $(pwd)/build/ccd-development-config

echo "ENV variables set for devuser-preview environment."
echo "XUI_URL: $XUI_WEBAPP_URL"
echo "CUI_URL: $TEST_URL"
