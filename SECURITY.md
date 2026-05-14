# Security Policy

## Scope

This tool reads **public** on-chain data only. It does not hold private keys, manage funds, or communicate with any third party beyond the configured RPC endpoint and block explorer APIs.

## Sensitive data handled

| Data | Storage | Notes |
|------|---------|-------|
| API keys (`ETHERSCAN_API_KEY`, `BASESCAN_API_KEY`) | `.env` file only, never logged | Never commit `.env` |
| RPC URLs | `.env` file only | May contain auth tokens if using a private endpoint |
| Wallet addresses analyzed | In-memory only, session cache | Not persisted to disk unless `--export` is used |

## Reporting a vulnerability

If you discover a security issue (e.g. a way to exfiltrate API keys, command injection via address parsing, or a dependency with a known CVE that affects this tool), please **do not open a public GitHub issue**.

Email the maintainer directly or open a [GitHub private security advisory](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/creating-a-repository-security-advisory).

Include:
- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if you have one)

We aim to respond within 48 hours and patch within 7 days for critical issues.

## Dependencies

Run `npm audit` periodically. This project has no runtime dependencies with elevated system access — all packages are read-only network + terminal I/O.

## Out of scope

- "This analysis is wrong about a wallet" — classification accuracy is an issue, not a security vulnerability
- Rate limiting behavior from Etherscan/Basescan — controlled by the external API
