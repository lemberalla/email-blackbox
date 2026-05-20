# Security Policy

Email Black Box is currently pre-1.0 software intended for self-hosted use.

## Supported Versions

| Version | Supported |
| --- | --- |
| pre-1.0 | Best effort |

## Reporting A Vulnerability

Please do not open a public issue for a security vulnerability.

Use GitHub private vulnerability reporting or a private security advisory once the repository is hosted. If that is not available yet, contact the repository owner privately and include:

- A concise description of the issue
- Affected version or commit
- Reproduction steps
- Potential impact
- Any suggested fix or mitigation

## Current Security Model

- The API uses bearer-token authentication for `/v3/mail/send`.
- The admin API uses a bearer token for `/api/*`.
- The admin UI stores the admin token in browser `localStorage`.
- Secrets are configured through environment variables.
- Send, admin, and webhook endpoints use in-memory rate limiting by bearer token, falling back to IP address.
- SendGrid Event Webhook signature verification is available when `SENDGRID_WEBHOOK_PUBLIC_KEY` is configured.
- The default Docker Compose setup is intended for local/self-hosted deployment behind trusted network controls.

## Known Limitations

- SendGrid webhook signature verification is opt-in. Set `SENDGRID_WEBHOOK_REQUIRE_SIGNATURE=true` before exposing the webhook endpoint publicly.
- The built-in rate limiter is process-local and is not shared across multiple API instances.
- There is no tenant model.
- There is no SSO/RBAC.
- There is no automatic PII redaction for stored trace payloads.
- The admin token should be treated as sensitive because it can read trace data.

Before exposing Email Black Box publicly, put it behind TLS, restrict network access, use distinct strong send/admin tokens, configure SendGrid webhook signature verification, and rotate any provider credentials that may have been used during development.
