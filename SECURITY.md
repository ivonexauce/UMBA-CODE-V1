# Security policy

## Supported versions

UMBA CODE V1 is a development preview. Security fixes are made on the default
branch (`main`) and, when a release branch is active, on the latest release
branch. Older snapshots and forks are not supported.

## Reporting a vulnerability

Do not open a public issue with exploit details, credentials, or personal data.

1. Use GitHub's private vulnerability reporting for this repository:
   <https://github.com/ivonexauce/UMBA-CODE-V1/security/advisories/new>.
2. If private reporting is unavailable, open a minimal public issue asking the
   maintainer for a private channel. Do not include technical details in that
   issue.
3. Include the affected component (desktop, gateway, CLI, website), version or
   commit, reproduction steps, impact, and any suggested mitigation. Redact all
   real secrets and personal data.

We aim to acknowledge reports within 5 business days and to agree a disclosure
timeline with the reporter. Please allow a reasonable remediation window before
public disclosure.

## Scope

In scope:

- UMBA CODE source code under `packages/`, `services/`, `umba/`, and deployment
  manifests/scripts in this repository.
- The official website at `https://code.umbaconsulting.com` and its production
  server `services/website/server.mjs`.
- Authentication, session, API-key, workspace-isolation, and secret-storage
  code in `umba/gateway/` and the desktop account flow.

Out of scope:

- Third-party model providers, GitHub, Hostinger, or other infrastructure not
  controlled by this repository. Report those to the relevant provider.
- Vulnerabilities that require a compromised local machine, an already exposed
  administrator/root account, or unsupported self-modified builds.
- Model prompt output or content decisions that do not cross a security
  boundary.
- Automated reports that contain only generic scanner output and no reproducible
  impact. These will be closed without action; they are not a ban offence.

## Handling secrets

Never include live API keys, OAuth client secrets, session cookies, or private
keys in issues, pull requests, logs, screenshots, or test fixtures. If a secret
is committed, revoke and rotate it with the provider first, then contact the
maintainer so the repository and history can be cleaned up in a coordinated way.
See `docs/PHASE_7_CREDENTIAL_REMEDIATION_GUIDE.md` for the repository procedure.

## Safe harbour

We will not pursue legal action against researchers who act in good faith,
respect this policy, avoid privacy violations and service disruption, and give
us a reasonable opportunity to fix the issue before disclosure.
