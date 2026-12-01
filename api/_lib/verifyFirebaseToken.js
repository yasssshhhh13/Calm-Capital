import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Verifies a Firebase Authentication ID token sent as `Authorization: Bearer <token>`.
 *
 * Firebase ID tokens are RS256 JWTs signed by Google. We check the signature
 * against Google's published keys plus the issuer/audience for our project,
 * so a caller can only ever act as the Google account they actually signed in with.
 */

const PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  "calmcapital-b6c7b";

const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

export class AuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

function readBearer(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(String(header).trim());
  return match ? match[1].trim() : "";
}

/**
 * @returns {Promise<{ uid: string, email: string, name: string }>}
 * @throws {AuthError} when the token is missing, invalid, expired, or has no verified email.
 */
export async function requireFirebaseUser(req) {
  const token = readBearer(req);
  if (!token) throw new AuthError("Sign in with Google to continue.");

  let payload;
  try {
    ({ payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${PROJECT_ID}`,
      audience: PROJECT_ID,
      algorithms: ["RS256"],
    }));
  } catch {
    throw new AuthError("Your session has expired. Please sign in again.");
  }

  if (!payload.sub) throw new AuthError("Invalid session.");
  if (!payload.email || payload.email_verified !== true) {
    throw new AuthError("A verified Google email is required.", 403);
  }

  return {
    uid: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    name: typeof payload.name === "string" ? payload.name : "",
  };
}
