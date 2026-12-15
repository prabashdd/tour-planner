/**
 * File storage for uploaded pictures (ADR 0024, 0025): the database keeps a file's key, never its bytes.
 *
 * - With `BLOB_READ_WRITE_TOKEN` set (UAT and production) the files go to Vercel Blob as private blobs, so nothing is public: they are read back only through
 *   our own routes, which check who may see them.
 * - Without it, local development keeps them in a folder on disk (`UPLOADS_DIR`, default `.data/uploads` inside the app folder, git-ignored). UAT and
 *   production refuse to use the disk (a serverless disk is not kept) and say that storage is not set up.
 *
 * Keys are made by the code (`images/<kind>/<id>/<random>.jpg`), never taken from a request; `fileKey` checks the shape anyway.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import { DomainError } from "@/modules/shared";
import { getEnv } from "./env";

const KEY = /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_.-]*)+$/;

/** A storage key, or an error: lower-case words, digits, dashes and dots, split by slashes, no `..`. */
export function fileKey(key: string): string {
  if (!KEY.test(key) || key.includes("..")) throw new Error("Invalid storage key");
  return key;
}

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.UPLOADS_DIR?.trim() || path.join(process.cwd(), ".data", "uploads"));

function unavailable(): never {
  throw new DomainError("storage_not_configured", "File storage is not set up for this environment: add the Vercel Blob token (BLOB_READ_WRITE_TOKEN).");
}

/** Whether files can be kept here: a Blob token, or local development with a folder on disk. */
export function storageReady(): boolean {
  return !!blobToken() || getEnv().APP_ENV === "local";
}

export async function putFile(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  fileKey(key);
  const token = blobToken();
  if (token) {
    await put(key, Buffer.from(bytes), { access: "private", token, contentType, addRandomSuffix: false, allowOverwrite: true });
    return;
  }
  if (getEnv().APP_ENV !== "local") unavailable();
  const file = path.join(/*turbopackIgnore: true*/ root(), key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

/** A file's bytes, or null when it is not there. */
export async function getFile(key: string): Promise<Buffer | null> {
  fileKey(key);
  const token = blobToken();
  if (token) {
    const found = await get(key, { access: "private", token });
    if (!found || found.statusCode !== 200) return null;
    return Buffer.from(await new Response(found.stream).arrayBuffer());
  }
  if (getEnv().APP_ENV !== "local") unavailable();
  try {
    return await readFile(path.join(/*turbopackIgnore: true*/ root(), key));
  } catch {
    return null;
  }
}

/** Remove files; one that is already gone is not an error. */
export async function deleteFiles(keys: readonly string[]): Promise<void> {
  const valid = keys.map(fileKey);
  if (valid.length === 0) return;
  const token = blobToken();
  if (token) {
    await del(valid, { token });
    return;
  }
  if (getEnv().APP_ENV !== "local") unavailable();
  await Promise.all(valid.map((key) => rm(path.join(/*turbopackIgnore: true*/ root(), key), { force: true })));
}
