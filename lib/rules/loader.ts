import rawRules from "@/rules/ke-mpesa-succession.v1.json";
import { Ruleset, RulesetSchema } from "./types";

let cachedRuleset: Ruleset | null = null;

export function loadRuleset(): Ruleset {
  if (cachedRuleset === null) {
    cachedRuleset = RulesetSchema.parse(rawRules);
  }
  return cachedRuleset;
}
