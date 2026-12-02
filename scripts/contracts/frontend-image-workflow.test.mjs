import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import test from "node:test"

const root = path.resolve(import.meta.dirname, "../..")
const workflowPath = path.join(root, ".github/workflows/frontend-image.yml")
const ciPath = path.join(root, ".github/workflows/ci.yml")

function workflow() {
  assert.equal(existsSync(workflowPath), true, "frontend image workflow must exist")
  const source = readFileSync(workflowPath, "utf8")
  const ruby = ["require 'yaml'", "require 'json'", "puts JSON.generate(YAML.load_file(ARGV.fetch(0)))"].join("; ")
  const parsed = spawnSync("ruby", ["-e", ruby, workflowPath], { encoding: "utf8" })
  assert.equal(parsed.status, 0, parsed.stderr || "frontend image workflow YAML must parse")
  return { source, document: JSON.parse(parsed.stdout) }
}

function step(job, name) {
  const result = job.steps.find((candidate) => candidate.name === name)
  assert.ok(result, `missing workflow step: ${name}`)
  return result
}

function outputValues(source) {
  return Object.fromEntries(
    source
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf("=")
        assert.notEqual(separator, -1, `invalid output line: ${line}`)
        return [line.slice(0, separator), line.slice(separator + 1)]
      }),
  )
}

function deliveryFixture(overrides = {}) {
  const sourceSha = overrides.sourceSha ?? "a".repeat(40)
  const imageDigest = overrides.imageDigest ?? `sha256:${"b".repeat(64)}`
  const targetSha = overrides.targetSha ?? "c".repeat(40)
  return {
    schemaVersion: "1",
    sourceRepository: "AquilaXk/aquila-blog-web",
    sourceSha,
    currentWebMainSha: sourceSha,
    imageDigest,
    imageRef: `ghcr.io/aquilaxk/aquila-blog-web-front@${imageDigest}`,
    targetRepository: "AquilaXk/aquila-blog",
    targetSha,
    producerRunId: "32551475385",
    producerRunAttempt: "1",
    producerRunUrl: "https://github.com/AquilaXk/aquila-blog-web/actions/runs/32551475385",
    webToken: "web-token-fixture",
    platformToken: "platform-token-fixture",
    webApiExitCode: 0,
    targetApiExitCode: 0,
    ...overrides,
  }
}

function expectedDeliveryId(fixture) {
  const canonical = [
    `schema_version=${fixture.schemaVersion}`,
    `source_repository=${fixture.sourceRepository}`,
    `source_sha=${fixture.sourceSha}`,
    `image_digest=${fixture.imageDigest}`,
    `target_repository=${fixture.targetRepository}`,
    `target_sha=${fixture.targetSha}`,
  ].join("\n") + "\n"
  return createHash("sha256").update(canonical).digest("hex")
}

function runFreshnessCheck(overrides = {}) {
  const fixture = deliveryFixture(overrides)
  const freshness = step(workflow().document.jobs.publish, "Check current Web source freshness")
  const directory = mkdtempSync(path.join(tmpdir(), "aquila-web-freshness-"))
  const output = path.join(directory, "output")
  const summary = path.join(directory, "summary")
  const calls = path.join(directory, "calls")
  const gh = path.join(directory, "gh")
  writeFileSync(output, "")
  writeFileSync(summary, "")
  writeFileSync(calls, "")
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
printf '%s\n' "$*" >> "${calls}"
case "$2" in
  repos/AquilaXk/aquila-blog-web/commits/main)
    [ "\${GH_TOKEN}" = "web-token-fixture" ] || { echo "wrong token for Web lookup" >&2; exit 9; }
    [ "\${WEB_API_EXIT_CODE}" = "0" ] || exit "\${WEB_API_EXIT_CODE}"
    printf '%s\n' "\${CURRENT_WEB_MAIN_SHA}"
    ;;
  *)
    echo "unexpected gh args: $*" >&2
    exit 1
    ;;
esac
`,
  )
  chmodSync(gh, 0o755)

  const result = spawnSync("bash", ["-c", freshness.run], {
    encoding: "utf8",
    env: {
      ...process.env,
      SOURCE_REPOSITORY: fixture.sourceRepository,
      SOURCE_SHA: fixture.sourceSha,
      PRODUCER_RUN_ID: fixture.producerRunId,
      PRODUCER_RUN_URL: fixture.producerRunUrl,
      WEB_GH_TOKEN: fixture.webToken,
      CURRENT_WEB_MAIN_SHA: fixture.currentWebMainSha,
      WEB_API_EXIT_CODE: String(fixture.webApiExitCode),
      GITHUB_OUTPUT: output,
      GITHUB_STEP_SUMMARY: summary,
      PATH: `${directory}:${process.env.PATH}`,
    },
  })
  const values = outputValues(readFileSync(output, "utf8"))
  const callLog = readFileSync(calls, "utf8").trim().split("\n").filter(Boolean)
  const summaryText = readFileSync(summary, "utf8")
  rmSync(directory, { recursive: true, force: true })
  return { ...result, fixture, values, callLog, summaryText }
}

function runDeliveryPreparation(overrides = {}) {
  const fixture = deliveryFixture(overrides)
  const prepare = step(workflow().document.jobs.publish, "Prepare immutable Web image delivery")
  const directory = mkdtempSync(path.join(tmpdir(), "aquila-web-delivery-"))
  const output = path.join(directory, "output")
  const calls = path.join(directory, "calls")
  const gh = path.join(directory, "gh")
  writeFileSync(output, "")
  writeFileSync(calls, "")
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
printf '%s\n' "$*" >> "${calls}"
case "$2" in
  repos/AquilaXk/aquila-blog/commits/main)
    [ "\${GH_TOKEN}" = "platform-token-fixture" ] || { echo "wrong token for Platform lookup" >&2; exit 9; }
    [ "\${TARGET_API_EXIT_CODE}" = "0" ] || exit "\${TARGET_API_EXIT_CODE}"
    printf '%s\n' "\${CURRENT_TARGET_MAIN_SHA}"
    ;;
  *)
    echo "unexpected gh args: $*" >&2
    exit 1
    ;;
esac
`,
  )
  chmodSync(gh, 0o755)

  const result = spawnSync("bash", ["-c", prepare.run], {
    encoding: "utf8",
    env: {
      ...process.env,
      SCHEMA_VERSION: fixture.schemaVersion,
      SOURCE_REPOSITORY: fixture.sourceRepository,
      SOURCE_SHA: fixture.sourceSha,
      IMAGE_REF: fixture.imageRef,
      IMAGE_DIGEST: fixture.imageDigest,
      TARGET_REPOSITORY: fixture.targetRepository,
      PRODUCER_RUN_ID: fixture.producerRunId,
      PRODUCER_RUN_ATTEMPT: fixture.producerRunAttempt,
      PRODUCER_RUN_URL: fixture.producerRunUrl,
      PLATFORM_GH_TOKEN: fixture.platformToken,
      CURRENT_TARGET_MAIN_SHA: fixture.targetSha,
      TARGET_API_EXIT_CODE: String(fixture.targetApiExitCode),
      GITHUB_OUTPUT: output,
      PATH: `${directory}:${process.env.PATH}`,
    },
  })
  const values = outputValues(readFileSync(output, "utf8"))
  const callLog = readFileSync(calls, "utf8").trim().split("\n").filter(Boolean)
  rmSync(directory, { recursive: true, force: true })
  return { ...result, fixture, values, callLog }
}

function runDispatch(fixture, values, overrides = {}) {
  const dispatch = step(workflow().document.jobs.publish, "Dispatch immutable Web image to Platform")
  const directory = mkdtempSync(path.join(tmpdir(), "aquila-web-dispatch-"))
  const summary = path.join(directory, "summary")
  const calls = path.join(directory, "calls")
  const gh = path.join(directory, "gh")
  writeFileSync(summary, "")
  writeFileSync(calls, "")
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
[ "\${GH_TOKEN}" = "platform-token-fixture" ] || { echo "wrong token for Platform dispatch" >&2; exit 9; }
printf '%s\n' "$*" >> "${calls}"
`,
  )
  chmodSync(gh, 0o755)

  const result = spawnSync("bash", ["-c", dispatch.run], {
    encoding: "utf8",
    env: {
      ...process.env,
      GH_TOKEN: overrides.platformToken ?? fixture.platformToken,
      SCHEMA_VERSION: fixture.schemaVersion,
      SOURCE_REPOSITORY: fixture.sourceRepository,
      SOURCE_SHA: fixture.sourceSha,
      IMAGE_REF: fixture.imageRef,
      IMAGE_DIGEST: fixture.imageDigest,
      TARGET_REPOSITORY: fixture.targetRepository,
      TARGET_SHA: values.target_sha,
      DELIVERY_ID: values.delivery_id,
      PRODUCER_RUN_ID: fixture.producerRunId,
      PRODUCER_RUN_ATTEMPT: fixture.producerRunAttempt,
      PRODUCER_RUN_URL: fixture.producerRunUrl,
      GITHUB_STEP_SUMMARY: summary,
      PATH: `${directory}:${process.env.PATH}`,
    },
  })
  const callLog = readFileSync(calls, "utf8").trim().split("\n").filter(Boolean)
  const summaryText = readFileSync(summary, "utf8")
  rmSync(directory, { recursive: true, force: true })
  return { ...result, callLog, summaryText }
}

function runCiAndSecurityGate(overrides = {}) {
  const fixture = deliveryFixture(overrides)
  const gate = step(workflow().document.jobs.publish, "Require successful Web CI and Web Security for source SHA")
  const directory = mkdtempSync(path.join(tmpdir(), "aquila-web-ci-gate-"))
  const sleepCalls = path.join(directory, "sleep-calls")
  const apiCalls = path.join(directory, "api-calls")
  const gh = path.join(directory, "gh")
  const sleepBin = path.join(directory, "sleep")
  const responsesFile = path.join(directory, "responses.json")
  const countsFile = path.join(directory, "counts.json")
  const resolver = path.join(directory, "resolve.mjs")
  const withHeadSha = (batches) => batches.map((runs) => runs.map((run) => ({ head_sha: fixture.sourceSha, ...run })))
  writeFileSync(sleepCalls, "")
  writeFileSync(apiCalls, "")
  writeFileSync(countsFile, JSON.stringify({}))
  writeFileSync(responsesFile, JSON.stringify({
    recent: {
      "ci.yml": withHeadSha(overrides.ciRecentResponses ?? overrides.ciResponses ?? [[{ id: 101, event: "push", head_branch: "main", status: "completed", conclusion: "success" }]]),
      "security.yml": withHeadSha(overrides.securityRecentResponses ?? overrides.securityResponses ?? [[{ id: 201, event: "push", head_branch: "main", status: "completed", conclusion: "success" }]]),
    },
    indexed: {
      "ci.yml": withHeadSha(overrides.ciIndexedResponses ?? overrides.ciResponses ?? [[]]),
      "security.yml": withHeadSha(overrides.securityIndexedResponses ?? overrides.securityResponses ?? [[]]),
    },
    apiErrorOn: overrides.apiErrorOn ?? null,
  }))
  writeFileSync(resolver, `
    import fs from "node:fs"
    const [rPath, cPath, mode, wf] = process.argv.slice(2)
    const r = JSON.parse(fs.readFileSync(rPath, "utf8"))
    const c = JSON.parse(fs.readFileSync(cPath, "utf8"))
    const key = mode + ":" + wf
    const attempt = c[key] ?? 0
    c[key] = attempt + 1
    fs.writeFileSync(cPath, JSON.stringify(c))
    if (
      r.apiErrorOn &&
      r.apiErrorOn.wf === wf &&
      r.apiErrorOn.attempt === attempt &&
      (!r.apiErrorOn.mode || r.apiErrorOn.mode === mode)
    ) process.exit(22)
    const batches = r[mode][wf]
    const runs = batches[Math.min(attempt, batches.length - 1)]
    process.stdout.write(JSON.stringify({ total_count: runs.length, workflow_runs: runs }))
  `)
  writeFileSync(gh, `#!/usr/bin/env bash
set -euo pipefail
[ "\${GH_TOKEN:-}" = "web-token-fixture" ] || exit 9
[ "\${1:-}" = "api" ] || exit 1
printf '%s\n' "$*" >> "${apiCalls}"
case "\${2:-}" in
  "repos/AquilaXk/aquila-blog-web/actions/workflows/ci.yml/runs?per_page=100")
    [ "\${3:-}" = "--jq" ] || exit 1
    mode="recent"; wf="ci.yml"; jq_expr="\${4:-}"
    ;;
  "repos/AquilaXk/aquila-blog-web/actions/workflows/security.yml/runs?per_page=100")
    [ "\${3:-}" = "--jq" ] || exit 1
    mode="recent"; wf="security.yml"; jq_expr="\${4:-}"
    ;;
  "repos/AquilaXk/aquila-blog-web/actions/workflows/ci.yml/runs?head_sha=\${EXPECTED_SOURCE_SHA}&per_page=50")
    [ "\${3:-}" = "--paginate" ] && [ "\${4:-}" = "--jq" ] || exit 1
    mode="indexed"; wf="ci.yml"; jq_expr="\${5:-}"
    ;;
  "repos/AquilaXk/aquila-blog-web/actions/workflows/security.yml/runs?head_sha=\${EXPECTED_SOURCE_SHA}&per_page=50")
    [ "\${3:-}" = "--paginate" ] && [ "\${4:-}" = "--jq" ] || exit 1
    mode="indexed"; wf="security.yml"; jq_expr="\${5:-}"
    ;;
  *) exit 1 ;;
esac
node "${resolver}" "${responsesFile}" "${countsFile}" "\${mode}" "\${wf}" | jq -r "\${jq_expr}"
`)
  writeFileSync(sleepBin, `#!/usr/bin/env bash\nprintf '%s\n' "$*" >> "${sleepCalls}"\n`)
  chmodSync(gh, 0o755)
  chmodSync(sleepBin, 0o755)
  const syntaxCheck = spawnSync("bash", ["-n", gh], { encoding: "utf8" })
  assert.equal(syntaxCheck.status, 0, syntaxCheck.stderr || "mock gh script must be valid bash")
  const result = spawnSync("bash", ["-c", gate.run], {
    encoding: "utf8",
    env: {
      ...process.env,
      GH_TOKEN: overrides.webToken ?? fixture.webToken,
      SOURCE_REPOSITORY: overrides.sourceRepository ?? fixture.sourceRepository,
      SOURCE_SHA: overrides.sourceSha ?? fixture.sourceSha,
      EXPECTED_SOURCE_SHA: fixture.sourceSha,
      PATH: `${directory}:${process.env.PATH}`,
    },
  })
  const sleepLog = readFileSync(sleepCalls, "utf8").trim().split("\n").filter(Boolean)
  const callLog = readFileSync(apiCalls, "utf8").trim().split("\n").filter(Boolean)
  rmSync(directory, { recursive: true, force: true })
  return { ...result, sleepLog, callLog }
}

test("frontend image producer pins its immutable build, scan, and dispatch contract", () => {
  const { source, document } = workflow()
  const job = document.jobs.publish

  assert.deepEqual(document.true.push.branches, ["main"])
  assert.deepEqual(document.true.push["paths-ignore"], [
    "README.md",
    "CHANGELOG.md",
    "TODO.md",
    "SECURITY.md",
    "THIRD_PARTY_NOTICES.md",
    "docs/**",
  ])
  assert.deepEqual(document.permissions, {
    actions: "read",
    attestations: "write",
    contents: "read",
    "id-token": "write",
    packages: "write",
  })
  assert.deepEqual(document.concurrency, { group: "web-frontend-image-main", "cancel-in-progress": false })
  assert.equal(String(job.if), "github.repository == 'AquilaXk/aquila-blog-web' && github.ref == 'refs/heads/main'")

  const checkout = step(job, "Checkout Web main without persisted credentials")
  assert.match(checkout.uses, /^actions\/checkout@[a-f0-9]{40}$/)
  assert.equal(checkout.with["persist-credentials"], false)

  const sourceStep = step(job, "Validate canonical Web source SHA")
  assert.match(sourceStep.run, /^\s*if \[\[ ! "\$\{SOURCE_SHA\}" =~ \^\[a-f0-9\]\{40\}\$ \]\]; then/m)

  const handoffConfig = step(job, "Validate Platform handoff configuration")
  assert.equal(handoffConfig.env.REPO_SPLIT_SYNC_ENABLED, "${{ vars.REPO_SPLIT_SYNC_ENABLED }}")
  assert.equal(handoffConfig.env.REPO_SYNC_APP_CLIENT_ID, "${{ vars.REPO_SYNC_APP_CLIENT_ID }}")
  assert.equal(handoffConfig.env.REPO_SYNC_APP_PRIVATE_KEY, "${{ secrets.REPO_SYNC_APP_PRIVATE_KEY }}")
  assert.match(handoffConfig.run, /\[\[ "\$\{REPO_SPLIT_SYNC_ENABLED\}" == "true" \]\]/)
  assert.match(handoffConfig.run, /\[\[ -n "\$\{REPO_SYNC_APP_CLIENT_ID\}" \]\]/)
  assert.match(handoffConfig.run, /\[\[ -n "\$\{REPO_SYNC_APP_PRIVATE_KEY\}" \]\]/)
  assert.doesNotMatch(handoffConfig.run, /(?:echo|printf).*\$\{REPO_(?:SPLIT_SYNC_ENABLED|SYNC_APP_CLIENT_ID|SYNC_APP_PRIVATE_KEY)\}/)

  const setupNode = step(job, "Set up Node.js 20")
  assert.equal(setupNode.uses, "actions/setup-node@820762786026740c76f36085b0efc47a31fe5020")
  assert.match(source, /uses: actions\/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7\.0\.0/)
  assert.deepEqual(setupNode.with, { "node-version": "20" })
  assert.equal(setupNode.if, undefined)
  assert.equal(setupNode["continue-on-error"], undefined)
  assert.ok(job.steps.indexOf(checkout) < job.steps.indexOf(setupNode))
  assert.equal(job.steps.indexOf(setupNode), job.steps.indexOf(handoffConfig) + 1)

  const validateExceptions = step(job, "Validate Web vulnerability exceptions")
  assert.equal(validateExceptions.run.trim(), "node scripts/security/check-web-vulnerability-exceptions.mjs")
  assert.equal(validateExceptions.if, undefined)
  assert.equal(validateExceptions["continue-on-error"], undefined)
  assert.equal(job.steps.indexOf(validateExceptions), job.steps.indexOf(setupNode) + 1)

  const login = step(job, "Log in to GitHub Container Registry")
  assert.match(login.uses, /^docker\/login-action@[a-f0-9]{40}$/)
  assert.ok(job.steps.indexOf(validateExceptions) < job.steps.indexOf(login))

  const buildx = step(job, "Set up Docker Buildx")
  assert.equal(buildx.uses, "docker/setup-buildx-action@37fe631027851001ddb9b187196cc803df7f5f0e")
  assert.ok(job.steps.indexOf(login) < job.steps.indexOf(buildx))

  const build = step(job, "Build and push immutable Web image")
  assert.ok(job.steps.indexOf(validateExceptions) < job.steps.indexOf(build))
  assert.ok(job.steps.indexOf(buildx) < job.steps.indexOf(build))
  assert.match(build.uses, /^docker\/build-push-action@[a-f0-9]{40}$/)
  assert.equal(build.with.context, ".")
  assert.equal(build.with.file, "Dockerfile.runtime")
  assert.equal(build.with.push, true)
  assert.equal(build.with.tags, "ghcr.io/aquilaxk/aquila-blog-web-front:sha-${{ github.sha }}")
  assert.equal(build.with["build-args"], "NEXT_PUBLIC_AQUILA_BUILD_SHA=${{ steps.source.outputs.source_sha }}")
  assert.equal(build.with["cache-from"], "type=gha")
  assert.equal(build.with["cache-to"], "type=gha,mode=max")

  const digest = step(job, "Validate pushed image digest")
  assert.match(digest.run, /\^sha256:\[a-f0-9\]\{64\}\$/)
  assert.match(digest.run, /ghcr\.io\/aquilaxk\/aquila-blog-web-front@\$\{IMAGE_DIGEST\}/)
  assert.match(digest.run, /image_digest=%s/)
  assert.ok(job.steps.indexOf(build) < job.steps.indexOf(digest))

  const trivyInstall = step(job, "Install Trivy")
  assert.equal(trivyInstall.env.TRIVY_VERSION, "0.77.0")
  assert.equal(trivyInstall.env.TRIVY_SHA256, "c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6")
  assert.match(trivyInstall.run, /curl -fsSL --retry 8 --retry-all-errors --retry-max-time 180 -o \/tmp\/trivy\.tgz/)
  assert.match(trivyInstall.run, /"\$\{TRIVY_SHA256\}" \/tmp\/trivy\.tgz \| sha256sum --check -/)
  assert.ok(trivyInstall.run.indexOf("sha256sum --check") < trivyInstall.run.indexOf("tar -xzf"))
  assert.ok(job.steps.indexOf(digest) < job.steps.indexOf(trivyInstall))

  const scan = step(job, "Pull and scan pushed immutable Web image")
  assert.match(scan.run, /docker pull "\$\{IMAGE_REF\}"/)
  assert.match(scan.run, /trivy image[\s\S]*--ignorefile \.trivyignore\.yaml[\s\S]*--format cosign-vuln[\s\S]*--severity HIGH,CRITICAL[\s\S]*--exit-code 1[\s\S]*"\$\{IMAGE_REF\}"/)
  assert.match(scan.run, /--output \/tmp\/web-image-vulnerability\.json/)
  assert.match(scan.run, /trivy image[\s\S]*--ignorefile \.trivyignore\.yaml[\s\S]*--format spdx-json[\s\S]*--output \/tmp\/web-image\.spdx\.json[\s\S]*"\$\{IMAGE_REF\}"/)
  assert.ok(job.steps.indexOf(validateExceptions) < job.steps.indexOf(scan))
  assert.ok(job.steps.indexOf(trivyInstall) < job.steps.indexOf(scan))

  const provenance = step(job, "Attest Web image provenance")
  const sbom = step(job, "Attest Web image SBOM")
  const vulnerability = step(job, "Attest Web image vulnerability scan")
  for (const attestation of [provenance, sbom, vulnerability]) {
    assert.equal(attestation.uses, "actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6")
    assert.equal(attestation.with["subject-name"], "ghcr.io/aquilaxk/aquila-blog-web-front")
    assert.equal(attestation.with["subject-digest"], "${{ steps.image.outputs.image_digest }}")
    assert.equal(attestation.with["push-to-registry"], true)
  }
  assert.equal(sbom.with["predicate-type"], "https://spdx.dev/Document/v2.3")
  assert.equal(sbom.with["predicate-path"], "/tmp/web-image.spdx.json")
  assert.equal(vulnerability.with["predicate-type"], "https://cosign.sigstore.dev/attestation/vuln/v1")
  assert.equal(vulnerability.with["predicate-path"], "/tmp/web-image-vulnerability.json")
  assert.ok(job.steps.indexOf(scan) < job.steps.indexOf(provenance))
  assert.ok(job.steps.indexOf(provenance) < job.steps.indexOf(sbom))
  assert.ok(job.steps.indexOf(sbom) < job.steps.indexOf(vulnerability))

  assert.equal(job.steps.find((candidate) => candidate.name === "Verify exact Web image attestations"), undefined)
  assert.doesNotMatch(source, /native-image-evidence\.mjs|gh attestation verify/)

  const ciGate = step(job, "Require successful Web CI and Web Security for source SHA")
  assert.equal(ciGate.env.GH_TOKEN, "${{ github.token }}")
  assert.equal(ciGate.env.SOURCE_REPOSITORY, "AquilaXk/aquila-blog-web")
  assert.equal(ciGate.env.SOURCE_SHA, "${{ steps.source.outputs.source_sha }}")
  assert.ok(job.steps.indexOf(vulnerability) < job.steps.indexOf(ciGate))

  const freshness = step(job, "Check current Web source freshness")
  assert.equal(freshness.env.WEB_GH_TOKEN, "${{ github.token }}")
  assert.equal(freshness.env.PLATFORM_GH_TOKEN, undefined)
  assert.match(freshness.run, /repos\/\$\{SOURCE_REPOSITORY\}\/commits\/main/)
  assert.doesNotMatch(freshness.run, /AquilaXk\/aquila-blog\/commits\/main|PLATFORM_GH_TOKEN/)
  assert.ok(job.steps.indexOf(ciGate) < job.steps.indexOf(freshness))

  const token = step(job, "Create Platform dispatch token")
  assert.equal(token.if, "steps.freshness.outputs.should_dispatch == 'true'")
  assert.match(token.uses, /^actions\/create-github-app-token@bcd2ba49218906704ab6c1aa796996da409d3eb1$/)
  assert.equal(token.with["client-id"], "${{ vars.REPO_SYNC_APP_CLIENT_ID }}")
  assert.equal(token.with.owner, "AquilaXk")
  assert.equal(token.with.repositories, "aquila-blog")
  assert.equal(token.with["permission-contents"], "write")
  assert.ok(job.steps.indexOf(freshness) < job.steps.indexOf(token))

  const prepare = step(job, "Prepare immutable Web image delivery")
  assert.equal(prepare.if, "steps.freshness.outputs.should_dispatch == 'true'")
  assert.equal(prepare.env.WEB_GH_TOKEN, undefined)
  assert.equal(prepare.env.PLATFORM_GH_TOKEN, "${{ steps.app-token.outputs.token }}")
  assert.equal(prepare.env.SCHEMA_VERSION, "1")
  assert.equal(prepare.env.SOURCE_REPOSITORY, "AquilaXk/aquila-blog-web")
  assert.equal(prepare.env.TARGET_REPOSITORY, "AquilaXk/aquila-blog")
  assert.match(prepare.run, /repos\/\$\{TARGET_REPOSITORY\}\/commits\/main/)
  assert.doesNotMatch(prepare.run, /CURRENT_WEB_MAIN_SHA|WEB_GH_TOKEN|aquila-blog-web\/commits\/main/)
  assert.equal(prepare.env.PRODUCER_RUN_ID, "${{ github.run_id }}")
  assert.equal(prepare.env.PRODUCER_RUN_ATTEMPT, "${{ github.run_attempt }}")
  assert.equal(prepare.env.PRODUCER_RUN_URL, "${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}")
  assert.ok(job.steps.indexOf(token) < job.steps.indexOf(prepare))

  const dispatch = step(job, "Dispatch immutable Web image to Platform")
  assert.equal(dispatch.if, "steps.freshness.outputs.should_dispatch == 'true'")
  assert.equal(dispatch.env.GH_TOKEN, "${{ steps.app-token.outputs.token }}")
  assert.match(dispatch.run, /gh api --method POST "repos\/AquilaXk\/aquila-blog\/dispatches"/)
  assert.match(dispatch.run, /event_type="web_frontend_image_ready"/)
  const expectedPayloadFields = [
    "schema_version",
    "source_repository",
    "source_sha",
    "image_ref",
    "image_digest",
    "target_repository",
    "target_sha",
    "delivery_id",
    "producer_run_id",
    "producer_run_attempt",
  ]
  const payloadFields = [...dispatch.run.matchAll(/client_payload\[([^\]]+)\]/g)].map((match) => match[1])
  assert.deepEqual(payloadFields, expectedPayloadFields, "repository_dispatch client_payload must stay within 10 properties")
  for (const field of expectedPayloadFields) {
    assert.match(dispatch.run, new RegExp(`client_payload\\[${field}\\]`), `missing payload field ${field}`)
  }
  assert.doesNotMatch(dispatch.run, /client_payload\[producer_run_url\]/)
  assert.match(dispatch.run, /"client_payload\[image_ref\]=\$\{IMAGE_REF\}"/)
  assert.match(dispatch.run, /"client_payload\[source_sha\]=\$\{SOURCE_SHA\}"/)
  assert.ok(job.steps.indexOf(prepare) < job.steps.indexOf(dispatch))

  assert.doesNotMatch(source, /workflow_dispatch|personal access token|secrets\.[A-Z_]*PAT/i)
  for (const checkout of job.steps.filter((candidate) => String(candidate.uses ?? "").startsWith("actions/checkout@"))) {
    assert.equal(checkout.with?.repository, undefined, "producer must not checkout the Platform repository")
  }
  assert.equal((source.match(/web_frontend_image_ready/g) ?? []).length, 1)
  assert.equal((source.match(/gh api --method POST/g) ?? []).length, 1)
})

test("delivery preparation validates exact identities and emits one canonical payload", () => {
  const fresh = runFreshnessCheck()
  assert.equal(fresh.status, 0, fresh.stderr)
  assert.equal(fresh.values.should_dispatch, "true")
  assert.deepEqual(fresh.callLog, ["api repos/AquilaXk/aquila-blog-web/commits/main --jq .sha"])

  const prepared = runDeliveryPreparation()
  assert.equal(prepared.status, 0, prepared.stderr)
  assert.deepEqual(prepared.callLog, ["api repos/AquilaXk/aquila-blog/commits/main --jq .sha"])
  assert.equal(prepared.values.target_sha, prepared.fixture.targetSha)
  assert.equal(prepared.values.delivery_id, expectedDeliveryId(prepared.fixture))

  const dispatched = runDispatch(prepared.fixture, prepared.values)
  assert.equal(dispatched.status, 0, dispatched.stderr)
  assert.equal(dispatched.callLog.length, 1)
  const call = dispatched.callLog[0]
  for (const [field, value] of Object.entries({
    schema_version: prepared.fixture.schemaVersion,
    source_repository: prepared.fixture.sourceRepository,
    source_sha: prepared.fixture.sourceSha,
    image_ref: prepared.fixture.imageRef,
    image_digest: prepared.fixture.imageDigest,
    target_repository: prepared.fixture.targetRepository,
    target_sha: prepared.fixture.targetSha,
    delivery_id: prepared.values.delivery_id,
    producer_run_id: prepared.fixture.producerRunId,
    producer_run_attempt: prepared.fixture.producerRunAttempt,
  })) {
    assert.match(call, new RegExp(`client_payload\\[${field}\\]=${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`))
  }
  assert.doesNotMatch(call, /client_payload\[producer_run_url\]/)
  assert.match(dispatched.summaryText, new RegExp(prepared.values.delivery_id))
  assert.match(dispatched.summaryText, new RegExp(prepared.fixture.producerRunUrl.replaceAll("/", "\\/")))
  assert.doesNotMatch(dispatched.summaryText, /web-token-fixture|platform-token-fixture/)
})

test("stale Web source is a successful no-op before Platform lookup", () => {
  const freshness = runFreshnessCheck({ currentWebMainSha: "d".repeat(40) })
  assert.equal(freshness.status, 0, freshness.stderr)
  assert.equal(freshness.values.should_dispatch, "false")
  assert.deepEqual(freshness.callLog, ["api repos/AquilaXk/aquila-blog-web/commits/main --jq .sha"])
  assert.match(freshness.summaryText, /status: stale source; dispatch skipped/)
  assert.doesNotMatch(freshness.summaryText, /web-token-fixture|platform-token-fixture/)
})

test("Web freshness fails closed before App token creation", () => {
  for (const overrides of [
    { sourceRepository: "AquilaXk/aquila-blog-web.evil" },
    { sourceSha: "A".repeat(40), currentWebMainSha: "A".repeat(40) },
    { sourceSha: "a".repeat(39), currentWebMainSha: "a".repeat(39) },
    { webApiExitCode: 1 },
    { webToken: "platform-token-fixture" },
  ]) {
    const freshness = runFreshnessCheck(overrides)
    assert.notEqual(freshness.status, 0, JSON.stringify(overrides))
    assert.notEqual(freshness.values.should_dispatch, "true", JSON.stringify(overrides))
  }
})

test("delivery preparation fails closed on malformed identities and Platform API failures", () => {
  for (const overrides of [
    { schemaVersion: "2" },
    { sourceRepository: "AquilaXk/aquila-blog-web.evil" },
    { sourceSha: "A".repeat(40) },
    { sourceSha: "a".repeat(39) },
    { imageDigest: `sha256:${"B".repeat(64)}`, imageRef: `ghcr.io/aquilaxk/aquila-blog-web-front@sha256:${"B".repeat(64)}` },
    { imageDigest: `sha256:${"b".repeat(63)}`, imageRef: `ghcr.io/aquilaxk/aquila-blog-web-front@sha256:${"b".repeat(63)}` },
    { imageRef: "ghcr.io/aquilaxk/aquila-blog-web-front:latest" },
    { targetRepository: "AquilaXk/aquila-blog.evil" },
    { targetSha: "C".repeat(40) },
    { targetSha: "c".repeat(39) },
    { targetApiExitCode: 1 },
    { platformToken: "web-token-fixture" },
  ]) {
    const prepared = runDeliveryPreparation(overrides)
    assert.notEqual(prepared.status, 0, JSON.stringify(overrides))
    assert.equal(prepared.values.delivery_id, undefined, JSON.stringify(overrides))
  }

  const valid = runDeliveryPreparation()
  assert.equal(valid.status, 0, valid.stderr)
  const wrongDispatchToken = runDispatch(valid.fixture, valid.values, { platformToken: "web-token-fixture" })
  assert.notEqual(wrongDispatchToken.status, 0)
  assert.match(wrongDispatchToken.stderr, /wrong token for Platform dispatch/)
})

test("delivery identity is stable across attempts and changes with immutable inputs", () => {
  const first = runDeliveryPreparation()
  const retry = runDeliveryPreparation({
    producerRunId: "32551475385",
    producerRunAttempt: "2",
    producerRunUrl: "https://github.com/AquilaXk/aquila-blog-web/actions/runs/32551475385",
  })
  assert.equal(first.status, 0, first.stderr)
  assert.equal(retry.status, 0, retry.stderr)
  assert.equal(first.values.delivery_id, retry.values.delivery_id)

  const changedSource = runDeliveryPreparation({ sourceSha: "d".repeat(40), currentWebMainSha: "d".repeat(40) })
  const changedDigestValue = `sha256:${"e".repeat(64)}`
  const changedDigest = runDeliveryPreparation({
    imageDigest: changedDigestValue,
    imageRef: `ghcr.io/aquilaxk/aquila-blog-web-front@${changedDigestValue}`,
  })
  const changedTarget = runDeliveryPreparation({ targetSha: "f".repeat(40) })
  for (const changed of [changedSource, changedDigest, changedTarget]) {
    assert.equal(changed.status, 0, changed.stderr)
    assert.notEqual(changed.values.delivery_id, first.values.delivery_id)
  }
})

test("CI and Security gate polls active runs to success and fails closed on terminal failure, API error, or timeout", () => {
  const pushMain = (id, status, conclusion = null) => ({ id, event: "push", head_branch: "main", status, conclusion })
  const prFailure = { id: 99, event: "pull_request", head_branch: "feat/x", status: "completed", conclusion: "failure" }

  const polledSuccess = runCiAndSecurityGate({
    ciResponses: [[prFailure, pushMain(101, "completed", "success")]],
    securityResponses: [
      [pushMain(199, "completed", "failure"), pushMain(201, "in_progress")],
      [pushMain(199, "completed", "failure"), pushMain(202, "completed", "success")],
    ],
  })
  assert.equal(polledSuccess.status, 0, polledSuccess.stderr)
  assert.deepEqual(polledSuccess.sleepLog, ["15"])

  const failedRun = runCiAndSecurityGate({
    securityResponses: [[prFailure, pushMain(201, "completed", "failure")]],
  })
  assert.notEqual(failedRun.status, 0)
  assert.deepEqual(failedRun.sleepLog, [])

  const apiFailure = runCiAndSecurityGate({ apiErrorOn: { wf: "security.yml", attempt: 0 } })
  assert.notEqual(apiFailure.status, 0)
  assert.deepEqual(apiFailure.sleepLog, [])

  const timedOut = runCiAndSecurityGate({
    securityResponses: [[pushMain(201, "in_progress")]],
  })
  assert.notEqual(timedOut.status, 0)
  assert.equal(timedOut.sleepLog.length, 79)
  assert.equal(timedOut.sleepLog.every((d) => d === "15"), true)
})

test("CI and Security gate resists head_sha indexing lag, rejects other SHAs, and falls back to paginated head_sha lookup", () => {
  const pushMain = (id, status, conclusion = null, headSha = undefined) => ({
    id,
    event: "push",
    head_branch: "main",
    status,
    conclusion,
    ...(headSha ? { head_sha: headSha } : {}),
  })
  const otherSha = "f".repeat(40)

  const indexLagged = runCiAndSecurityGate({
    ciRecentResponses: [[pushMain(100, "completed", "failure", otherSha), pushMain(101, "completed", "success")]],
    securityRecentResponses: [[pushMain(200, "completed", "failure", otherSha), pushMain(201, "completed", "success")]],
    ciIndexedResponses: [[]],
    securityIndexedResponses: [[]],
  })
  assert.equal(indexLagged.status, 0, indexLagged.stderr)
  assert.deepEqual(indexLagged.sleepLog, [])
  assert.equal(indexLagged.callLog.some((call) => call.includes("head_sha=")), false)

  const otherShaOnly = runCiAndSecurityGate({
    ciRecentResponses: [[pushMain(101, "completed", "success")]],
    securityRecentResponses: [[pushMain(200, "completed", "success", otherSha)]],
    securityIndexedResponses: [[]],
  })
  assert.notEqual(otherShaOnly.status, 0)
  assert.equal(otherShaOnly.sleepLog.length, 79)

  const historicalFallback = runCiAndSecurityGate({
    ciRecentResponses: [[pushMain(100, "completed", "success", otherSha)]],
    ciIndexedResponses: [[pushMain(101, "completed", "success")]],
    securityRecentResponses: [[pushMain(200, "completed", "success", otherSha)]],
    securityIndexedResponses: [[pushMain(201, "completed", "success")]],
  })
  assert.equal(historicalFallback.status, 0, historicalFallback.stderr)
  assert.deepEqual(historicalFallback.sleepLog, [])
  assert.equal(historicalFallback.callLog.filter((call) => call.includes("head_sha=")).length, 2)

  const terminalRecentButIndexedSuccess = runCiAndSecurityGate({
    securityRecentResponses: [[pushMain(201, "completed", "failure")]],
    securityIndexedResponses: [[pushMain(202, "completed", "success")]],
  })
  assert.equal(terminalRecentButIndexedSuccess.status, 0, terminalRecentButIndexedSuccess.stderr)
  assert.deepEqual(terminalRecentButIndexedSuccess.sleepLog, [])

  const fallbackApiError = runCiAndSecurityGate({
    securityRecentResponses: [[]],
    apiErrorOn: { mode: "indexed", wf: "security.yml", attempt: 0 },
  })
  assert.notEqual(fallbackApiError.status, 0)
  assert.deepEqual(fallbackApiError.sleepLog, [])

  for (const badOverrides of [
    { sourceSha: "" },
    { sourceSha: "A".repeat(40) },
    { sourceSha: "a".repeat(39) },
    { sourceSha: `${"a".repeat(39)}"` },
    { sourceRepository: "AquilaXk/aquila-blog-web.evil" },
  ]) {
    const rejected = runCiAndSecurityGate(badOverrides)
    assert.notEqual(rejected.status, 0, `must reject malformed gate input: ${JSON.stringify(badOverrides)}`)
    assert.deepEqual(rejected.callLog, [], `must reject before calling gh api: ${JSON.stringify(badOverrides)}`)
    assert.deepEqual(rejected.sleepLog, [])
  }
})

test("pre-build vulnerability exception gate passes shipped configs and fails closed on missing, expired, or malformed configs", (t) => {
  const validateExceptions = step(workflow().document.jobs.publish, "Validate Web vulnerability exceptions")
  const MISSING = Symbol("missing")
  const runWithConfigs = ({ trivyIgnoreContent = null, osvConfigContent = null } = {}) => {
    const directory = mkdtempSync(path.join(tmpdir(), "aquila-web-exception-gate-"))
    t.after(() => rmSync(directory, { recursive: true, force: true }))
    mkdirSync(path.join(directory, "scripts/security"), { recursive: true })
    copyFileSync(
      path.join(root, "scripts/security/check-web-vulnerability-exceptions.mjs"),
      path.join(directory, "scripts/security/check-web-vulnerability-exceptions.mjs"),
    )
    if (osvConfigContent === null) {
      copyFileSync(path.join(root, "osv-scanner.toml"), path.join(directory, "osv-scanner.toml"))
    } else if (osvConfigContent !== MISSING) {
      writeFileSync(path.join(directory, "osv-scanner.toml"), osvConfigContent)
    }
    if (trivyIgnoreContent === null) {
      copyFileSync(path.join(root, ".trivyignore.yaml"), path.join(directory, ".trivyignore.yaml"))
    } else if (trivyIgnoreContent !== MISSING) {
      writeFileSync(path.join(directory, ".trivyignore.yaml"), trivyIgnoreContent)
    }
    return spawnSync("bash", ["-c", validateExceptions.run], {
      cwd: directory,
      encoding: "utf8",
    })
  }

  const shipped = runWithConfigs()
  assert.equal(shipped.status, 0, shipped.stderr)
  assert.match(shipped.stdout, /\[web-vulnerability-exceptions\] ok: trivy=0, osv=0/)

  const missingTrivy = runWithConfigs({ trivyIgnoreContent: MISSING })
  assert.notEqual(missingTrivy.status, 0)
  assert.match(missingTrivy.stderr, /ENOENT/)

  const expired = runWithConfigs({
    trivyIgnoreContent: [
      "vulnerabilities:",
      "  - id: CVE-2026-12345",
      "    expired_at: 2020-01-01",
      '    statement: "Expired allowance must fail before build and push"',
      "",
    ].join("\n"),
  })
  assert.notEqual(expired.status, 0)
  assert.match(expired.stderr, /expired_at: expired \(2020-01-01\)/)

  for (const malformed of [
    "vulnerabilities:\n  - id: CVE-2026-12345\n    statement: \"Missing expiry\"\n",
    "vulnerabilities:\n  - id: CVE-2026-12345\n    expired_at: \"2099-01-01\"\n    statement: \"Quoted date-only\"\n",
    "vulnerabilities: []\nmisconfigurations:\n  - id: DS-0002\n    statement: \"Trailing bypass\"\n",
    "vulnerabilities:\n  - id: CVE-2026-12345\n    paths: yarn.lock\n    expired_at: 2099-01-01\n    statement: \"Scalar paths\"\n",
    "vulnerabilities:\n  - id: CVE-2026-12345\n   expired_at: 2099-01-01\n   statement: \"Invalid indent\"\n",
    "vulnerabilities:\n  - id: CVE-2026-12345\n    __proto__: bypass\n    expired_at: 2099-01-01\n    statement: \"Prototype key\"\n",
  ]) {
    const result = runWithConfigs({ trivyIgnoreContent: malformed })
    assert.notEqual(result.status, 0, malformed)
  }

  const expiredOsv = runWithConfigs({
    osvConfigContent: [
      "[[IgnoredVulns]]",
      'id = "GHSA-fc5q-39xc-vjpf"',
      "ignoreUntil = 2020-01-01",
      'reason = "Expired OSV exception must also fail fast before build and push"',
      "",
    ].join("\n"),
  })
  assert.notEqual(expiredOsv.status, 0)
  assert.match(expiredOsv.stderr, /ignoreUntil: expired \(2020-01-01\)/)
})

test("Web CI executes the frontend image workflow contract test", () => {
  const ci = readFileSync(ciPath, "utf8")
  assert.match(ci, /node --test scripts\/contracts\/frontend-image-workflow\.test\.mjs/)
})

test("runtime image removes vulnerable Node tooling and upgrades the fixed OpenSSL packages", () => {
  const dockerfilePath = path.join(root, "Dockerfile.runtime")
  const source = readFileSync(dockerfilePath, "utf8")
  const runtimeStage = source.slice(source.lastIndexOf("FROM node:20-alpine"))

  assert.equal(existsSync(path.join(root, "Dockerfile")), false, "unused root Dockerfile must stay removed")
  assert.match(runtimeStage, /^[ \t]*&& apk upgrade --no-cache libcrypto3 libssl3(?: musl musl-utils zlib)? \\$/m)
  assert.match(runtimeStage, /^[ \t]*&& rm -rf \/usr\/local\/lib\/node_modules\/npm \/usr\/local\/bin\/npm \/usr\/local\/bin\/npx \\$/m)
})
