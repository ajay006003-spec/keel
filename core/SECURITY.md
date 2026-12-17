# Security policy

Keel 0.5 is a release candidate. It has not undergone an independent professional audit. Use only with trusted local inputs and review generated code before enabling it.

Before public launch the maintainer must enable GitHub private vulnerability reporting, test it and identify who will monitor it. Until that channel is available, keep sensitive details out of public issues. For a public repository with private reporting enabled, use Security → Report a vulnerability. Include the release, minimal synthetic reproduction, observed impact and expected result. Never attach secrets, private customer data, deployed tokens or private source maps.

## Trust boundaries

- Treat the build host, user-owned configuration, source checkout, signing key, access policy callbacks and deployment directory as trusted. Never run migration output from an untrusted repository on a privileged host.
- Use pinned verification keys stored outside both release and proof trees. Restrict writes to deployment state to the release operator. Revalidate the selected release when loading it.
- Do not serve a generated project root. Serve only the verified public assets. Enforce authentication, tenant membership, per-operation authorization, strict input bounds, quotas and request deadlines at the backend.
- Server execution can reduce disclosure of source. A user can still infer logic through outputs. Never remove mandatory itemization, accessibility information or disclosures.
- Run newly submitted AI code in disposable operating-system isolation. The included replay uses generated controls. Submitted code requires separate isolation.
