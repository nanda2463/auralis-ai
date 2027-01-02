# Auralis AI security policy

**[Report a vulnerability privately on GitHub](https://github.com/nanda2463/auralis-ai/security/advisories/new)**

Please keep security reports out of public issues, discussions and pull requests. If you cannot use the private form, ask [the maintainer](https://github.com/nanda2463) for a private channel without describing the vulnerability publicly.

## What to report

Report security issues affecting the hosted Auralis AI app or the current code on `main`. If you noticed the issue on an older version, include the commit or date if known. You do not need to reproduce it on production.

Examples include access to another account’s chats, notes or mood history, exposed provider credentials, authentication bypasses, and unintended sharing of documents with an AI provider.

For ordinary bugs such as layout problems or incorrect study answers, [open an issue](https://github.com/nanda2463/auralis-ai/issues/new) using sample data. If the answer reveals private information, use the private form instead.

## What to include

Copy this template into the private report. Leave out anything you cannot safely share.

```text
Affected page, component or API route
Version or commit, if known
Date, time and time zone
Expected behavior
Observed behavior and potential impact
Minimal steps using your own test data
Redacted evidence or request ID, if available
```

Never include passwords, API keys, cookies, session tokens, OTPs, recovery links, private documents or another person’s data. If a key was exposed, revoke or rotate it with the provider promptly. Report where it appeared without copying the key.

## Keep testing safe

- Use a local development environment, accounts you control and synthetic data.
- If you encounter another person’s information, stop immediately. Do not download, retain or share it. Report only where and when you encountered it.
- Do not disrupt production, flood endpoints, send unsolicited OTPs, consume other users’ AI allowances or modify data you do not own.
- This policy does not authorize testing third-party services or infrastructure.

## Follow-up

Use the private report thread for questions, updates and any coordinated disclosure. Please allow time for investigation and remediation before publishing details. There is no guaranteed response time or bounty under this policy.
