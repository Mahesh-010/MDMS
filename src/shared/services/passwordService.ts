const passwordHashPrefix = "pbkdf2-sha256";
const passwordIterations = 310_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new Error("Stored password hash is invalid.");
  }

  return Uint8Array.from(
    value.match(/.{2}/g) ?? [],
    (byte) => Number.parseInt(byte, 16),
  );
}

async function derivePasswordHash(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );

  return new Uint8Array(derivedBits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePasswordHash(password, salt, passwordIterations);

  return `${passwordHashPrefix}$${passwordIterations}$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [prefix, iterationsValue, saltValue, hashValue, extra] =
    storedHash.split("$");

  if (
    prefix !== passwordHashPrefix ||
    !iterationsValue ||
    !saltValue ||
    !hashValue ||
    extra !== undefined
  ) {
    throw new Error("Stored password hash is invalid or unsupported.");
  }

  const iterations = Number(iterationsValue);
  if (!Number.isSafeInteger(iterations) || iterations < 1) {
    throw new Error("Stored password hash is invalid or unsupported.");
  }

  const expectedHash = hexToBytes(hashValue);
  const actualHash = await derivePasswordHash(
    password,
    hexToBytes(saltValue),
    iterations,
  );

  if (actualHash.length !== expectedHash.length) return false;

  let difference = 0;
  for (let index = 0; index < actualHash.length; index += 1) {
    difference |= actualHash[index] ^ expectedHash[index];
  }

  return difference === 0;
}
