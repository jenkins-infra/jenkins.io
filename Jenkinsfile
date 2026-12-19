#!/usr/bin/env groovy

/* Only keep the 10 most recent builds. */
def projectProperties = [
    [$class: 'BuildDiscarderProperty',strategy: [$class: 'LogRotator', numToKeepStr: '5']],
]
def imageName = 'jenkinsciinfra/jenkinsio'

if (!env.CHANGE_ID) {
    if (env.BRANCH_NAME == null) {
        projectProperties.add(pipelineTriggers([cron('H/30 * * * *'), pollSCM('H/5 * * * *')]))
        projectProperties.add(disableConcurrentBuilds())
    }
}

properties(projectProperties)

/* Assuming that wherever we're going to build, we have nodes labelled with
* "Docker" so we can have our own isolated build environment
*/
node('docker&&linux') {
    stage('Clean workspace') {
        /* Running on a fresh Docker instance makes this redundant, but just in
        * case the host isn't configured to give us a new Docker image for every
        * build, make sure we clean things before we do anything
        */
        deleteDir()
        sh 'ls -lah'
    }

    stage('Checkout source') {
        /*
        * Represents the SCM configuration in a "Workflow from SCM" project build. Use checkout
        * scm to check out sources matching Jenkinsfile with the SCM details from
        * the build that is executing this Jenkinsfile.
        *
        * when not in multibranch: https://issue-redirect.jenkins.io/issue/31386
        */
        checkout scm
    }

    stage('Checks') {
        /* The Jenkins which deploys doesn't use multibranch or GitHub Org Folders.
         * Checks are advisory only.
         * They are intentionally skipped when preparing a deployment.
        */
        if (!infra.isTrusted() && env.BRANCH_NAME != null) {
            sh 'make check'
            recordIssues(tools: [sarif(id: 'typos', name: 'Typos', pattern: 'typos.sarif')],
                         qualityGates: [[threshold: 1, type: 'TOTAL', unstable: true]])
        }
    }

    stage('Check links') {
        if (!infra.isTrusted() && env.BRANCH_NAME != null) {
            sh 'make check-links'
        }
    }

    stage('Build site') {
        /* If the agent can't gather resources and build the site in 60 minutes,
        * something is very wrong
        */
        timeout(60) {
            // Use the tools installed in the agents like on infra.ci.jenkins.io
            withEnv(['USE_LOCAL_NODE=true', 'USE_LOCAL_RUBY=true']) {
                sh '''#!/usr/bin/env bash
                set -o errexit
                set -o nounset
                set -o pipefail
                set -o xtrace

                make all

                illegal_filename="$( find . -name '*[<>]*' )"
                if [[ -n "$illegal_filename" ]] ; then
                    echo "Failing build due to illegal filename:" >&2
                    echo "$illegal_filename" >&2
                    exit 1
                fi
                '''
            }
        }
    }

    /* The Jenkins which deploys doesn't use multibranch or GitHub Org Folders.
    */
    if (infra.isTrusted() && env.BRANCH_NAME == null) {
        stage('Publish Site') {
            stash includes: 'build/_site/**', name: 'site'
            
            node('updatecenter') {
                unstash 'site'
                sh '''
                rsync --recursive --links --times -D --checksum --verbose \
                    ./build/_site/ `# Source` \
                    /data-storage-jenkins-io/www.jenkins.io/ `# Destination`
                '''
            }
        }
        stage('Purge pages on CDN') {
            withCredentials([
                string(credentialsId: 'fastly-api-token-purge', variable: 'FASTLY_API_TOKEN'),
            ]) {
                // Purge cache for pages which usually requires some time before being updated
                sh '''
                pages_to_purge=(
                    'https://www.jenkins.io/css/jenkins.css'
                    'https://www.jenkins.io/stylesheets/styles.css'
                    'https://www.jenkins.io/changelog-stable'
                    'https://www.jenkins.io/changelog'
                )

                for page in "${pages_to_purge[@]}"; do
                    curl --silent --location --request PURGE --header "Fastly-Key: ${FASTLY_API_TOKEN}" "${page}"
                done
                '''
            }
        }
        stage ('Publish build report') {
            publishBuildStatusReport()
        }
    }
}
// vim: ft=groovy
