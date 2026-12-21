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

Start in the repository root after completing the README setup. Run npm install first. For a local coverage report use `npm run test:coverage`.

```sh
npm test
```

Use fictional families. Check adjacent balance tiers, both languages and the printed checklist. Keep concept screens distinct from live integrations.

## Reviewing a change

Include the original behavior, a minimal example, the expected result and the command output in the pull request. Flag environment-specific checks you could not run. Use only public or synthetic examples and remove credentials from logs.

[Contribution notes](CONTRIBUTING.md) · [Report a security issue](SECURITY.md)
