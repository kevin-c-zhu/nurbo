// The student's own rules for the emails Jetwork writes, from the Settings
// page, like "Sign off with 'Best,'". They're saved to the student's account
// (see lib/account-data.ts) and added to the prompts for drafting and revising
// (app/api/generate-email and app/api/revise-email). There they override
// Jetwork's default style, but never its rules for the reply's format or
// against inventing facts. With no rules, the prompts are Jetwork's own.

export const MAX_EMAIL_RULES = 10;
export const MAX_EMAIL_RULE_LENGTH = 200;

// Each rule is one line, so it can't break up the list in the prompt.
export function cleanEmailRule(rule: string): string {
  return rule.replace(/\s+/g, " ").trim();
}

// The rules, cleaned, or null if they aren't a list of at most
// MAX_EMAIL_RULES rules of at most MAX_EMAIL_RULE_LENGTH characters. Blank
// rules are dropped.
export function readEmailRules(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_EMAIL_RULES) return null;

  const rules: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const rule = cleanEmailRule(item);
    if (rule.length > MAX_EMAIL_RULE_LENGTH) return null;
    if (rule) rules.push(rule);
  }
  return rules;
}

// The rules as a list for a prompt.
export function formatEmailRules(rules: string[]): string {
  return rules.map((rule) => `- ${rule}`).join("\n");
}
