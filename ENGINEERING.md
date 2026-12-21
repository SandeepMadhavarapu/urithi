# Urithi engineering guide

Fintech · English and Kiswahili · [Project overview](README.md) · [Review the evidence](README.md#test-it)

## How can a family prepare for an inheritance appointment?

Use balance bands to generate a checklist without collecting exact financial details. This independent prototype moves no money.

```mermaid
flowchart LR
 A["Six questions"] --> B["Balance rules"] --> C["Visit pack"]
```

Urithi Verify simulates a seven-day family objection window and two-person approval. A relative can object through a link. The absence of an objection does not establish affirmative consent from every family member. All checks are simulated and no money moves.

## Evidence and scope

The guided flow produces a checklist and letters locally. The proposed online claim is a simulation. This is a project snapshot. Use the repository’s Actions history for recent automated checks.

## Reproduce a check

[Configure a Codespace](https://codespaces.new/SandeepMadhavarapu/urithi) · [Clean runner logs](https://github.com/SandeepMadhavarapu/SandeepMadhavarapu/actions/workflows/reproduce.yml)

From the repository root, use Node 24 and a Bash shell. Codespaces runs the installation line during setup. Check your account quota before starting a workspace.

```sh
npm ci
npm test
```

Tests use simulated cases. Live financial systems are outside this check.

Use fictional families. Check adjacent balance tiers, both languages and the printed checklist. Keep concept screens distinct from live integrations.

## Reviewing a change

Include the original behavior, a minimal example, the expected result and the command output in the pull request. Flag environment-specific checks you could not run. Use only public or synthetic examples and remove credentials from logs.

[Contribution notes](CONTRIBUTING.md) · [Report a security issue](SECURITY.md)
