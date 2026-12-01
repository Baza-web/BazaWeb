import "server-only";

const KNOWN_DEFAULT_PASSWORDS = new Set([
  "changeme123!",
  "password",
  "password123",
  "owner123",
  "admin123",
  "123456",
]);

export function assertStrongOwnerPassword(password: string | null | undefined): asserts password is string {
  if (!password || password.length < 10) {
    throw new Error("Password is missing or too short (minimum 10 characters).");
  }
  if (KNOWN_DEFAULT_PASSWORDS.has(password.toLowerCase())) {
    throw new Error("That's a known default/example password — set a unique one.");
  }
}

export function slugify(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "business";
}
