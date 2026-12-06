import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

// Resolved lazily so `next build` does not require the secret, but a production
// server without a strong JWT_SECRET refuses to sign or verify any token.
let cachedSecret: Uint8Array | null = null;
function getJwtSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET ausente ou fraco (mínimo 32 caracteres) em produção.");
    }
    cachedSecret = new TextEncoder().encode(secret || "fallback-secret-do-not-use-in-prod");
    return cachedSecret;
  }
  cachedSecret = new TextEncoder().encode(secret);
  return cachedSecret;
}

const TOKEN_NAME = "medicare_token";
const TOKEN_EXPIRY = "7d";

export interface JWTPayload {
  userId: number;
  email: string;
  tipoPerfil: string;
}

export async function signToken(payload: JWTPayload): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(getJwtSecret());
}

export async function verifyToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, getJwtSecret());
  return payload as unknown as JWTPayload;
}

export async function setAuthCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
    path: "/",
  });
}

export async function removeAuthCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(TOKEN_NAME);
}

export async function getTokenFromRequest(
  request: NextRequest
): Promise<string | null> {
  const cookieToken = request.cookies.get(TOKEN_NAME)?.value;
  if (cookieToken) return cookieToken;

  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }

  return null;
}

export async function authenticateRequest(
  request: NextRequest
): Promise<JWTPayload | null> {
  const token = await getTokenFromRequest(request);
  if (!token) return null;

  try {
    return await verifyToken(token);
  } catch {
    return null;
  }
}

export function unauthorizedResponse(message = "Não autorizado") {
  return NextResponse.json({ error: message }, { status: 401 });
}

export function forbiddenResponse(message = "Acesso negado") {
  return NextResponse.json({ error: message }, { status: 403 });
}

export function badRequestResponse(message: string, errors?: unknown) {
  return NextResponse.json({ error: message, errors }, { status: 400 });
}

export function notFoundResponse(message = "Recurso não encontrado") {
  return NextResponse.json({ error: message }, { status: 404 });
}

export function successResponse(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}
