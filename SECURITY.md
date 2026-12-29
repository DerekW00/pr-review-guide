# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a vulnerability

Please report security issues privately through GitHub Private Vulnerability Reporting:

https://github.com/DerekW00/pr-review-guide/security/advisories/new

Do not open a public issue for unpatched security vulnerabilities. Include a clear description, reproduction steps, and potential impact.

## Security model

`readyourdiff` (`prg`) is designed to run locally on the reviewer's machine:

- **Loopback only:** the HTTP server binds exclusively to `127.0.0.1` and enforces strict `Origin`/`Host` checks.
- **Authenticated API:** every API request requires the `x-prg-token` header, bootstrapped from the URL fragment (`#token=...`) and immediately stripped from browser history.
- **File permissions:** sensitive local files (`page-token`, study log, guides) are written with owner-only permissions (`0o600`, directories `0o700` where created for guides) on POSIX systems.
- **Strict CSP:** responses include `default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, and `Cache-Control: no-store`.
- **Child process isolation:** context commands strip model API credentials (`ANTHROPIC_*`, `OPENAI_API_KEY`, `CODEX_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`), and writer child processes receive an explicit environment allowlist.
- **Prompt-injection hardening:** diff text and PR descriptions are treated as untrusted data, guide outputs undergo citation and wording verification, and the server never executes commands derived from PR content.
