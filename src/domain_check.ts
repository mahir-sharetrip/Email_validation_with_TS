const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// A local part in double quotes, e.g. "john@work". Only this form may contain "@".
const QUOTED_LOCAL_PART = /^"(?:[^"\\\r\n]|\\[\x20-\x7E])*"$/;
const MAX_DOMAIN_LENGTH = 253;

export function getDomain(email: unknown): string | null {
    if (typeof email !== "string") {
        return null;
    }

    const address=email.trim();
    const parts = address.split("@");
    if (parts.length < 2) {
        return null; // no "@" at all
    }

    // A domain can never contain "@", so it is always the text after the LAST "@".
    // Everything before that is the local part.
    const domain = parts[parts.length - 1].toLowerCase();
    const localPart = parts.slice(0, -1).join("@");

    if (localPart.length === 0) {
        return null; // e.g. "@gmail.com"
    }
    // More than one "@" is only valid when the local part is quoted:
    //   "john@work"@gmail.com  -> valid, domain is gmail.com
    //   john@work@gmail.com    -> invalid
    if (parts.length > 2 && !QUOTED_LOCAL_PART.test(localPart)) {
        return null;
    }

    if (domain.length === 0 || domain.length > MAX_DOMAIN_LENGTH) {
        return null;
    }
    // DOMAIN_LABEL matches one label, so check each part between the dots.
    const labels = domain.split(".");
    if (labels.length < 2 || !labels.every((label) => DOMAIN_LABEL.test(label))) {
        return null;
    }
    return domain;
}


export function isEmailAllowed(email: unknown, allowList: readonly string[]): boolean {
    const domain = getDomain(email);
    if (!domain) {
        return false;
    }
    // Check if the domain is in the allow list
    return allowList.some((rule) =>
        rule.startsWith("*.") ? domain.endsWith(`.${rule.slice(2)}`) : domain === rule
    );
}