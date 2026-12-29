import { getClientIp, subnetOf } from "./_lib/client-ip.js";
import {
  ALLOWED_COLORS,
  addLike,
  claimUniqueText,
  clamp,
  createNoteRecord,
  ensureMigration,
  fallbackPosition,
  getNote,
  listNotes,
  nextNoteId,
  removeLike,
  removeNoteRecord,
  sanitizeNoteForPublic,
  saveNote,
  saveNotesBatch,
  takePostSlot,
  takeSubnetSlot,
} from "./_lib/guestbook-store.js";
import {
  BOT_NAME_PATTERN,
  containsBannedContent,
  looksLikeToken,
} from "./_lib/moderation.js";
import { trollResponse } from "./_lib/troll.js";
import { verifyTurnstile } from "./_lib/turnstile.js";

export const config = { runtime: "edge" };

const IP_SALT = process.env.IP_HASH_SALT || "sqrilizz-guestbook";

async function hashKey(value) {
  const bytes = new TextEncoder().encode(`${IP_SALT}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function isSpam(name, text) {
  if (typeof name !== "string" || typeof text !== "string") return true;
  const cleanName = name.trim();
  const cleanText = text.trim();
  if (cleanName.length < 2 || cleanName.length > 30) return true;
  if (cleanText.length < 2 || cleanText.length > 160) return true;
  if (BOT_NAME_PATTERN.test(cleanName)) return true;
  if (looksLikeToken(cleanName) || looksLikeToken(cleanText)) return true;
  if (/<[^>]*>/.test(cleanText)) return true;
  if (/^(.)\1{4,}$/.test(cleanText.replace(/\s+/g, ""))) return true;
  const uniqueChars = new Set(cleanText.toLowerCase().replace(/\s/g, ""));
  if (uniqueChars.size < 2 && cleanText.length > 4) return true;
  return false;
}

export default async function handler(request) {
  try {
    if (request.method === "GET") {
      const allNotes = await listNotes();
      const updates = {};
      const publicNotes = [];

      allNotes.forEach((note, index) => {
        if (!note || !note.name || !note.text) return;
        if (containsBannedContent(note.name, note.text)) return;

        const fallback = fallbackPosition(index, note.id);
        let changed = false;

        let x = Number(note.x);
        let y = Number(note.y);
        if (!Number.isFinite(x)) {
          x = fallback.x;
          changed = true;
        }
        if (!Number.isFinite(y)) {
          y = fallback.y;
          changed = true;
        }

        const nextX = clamp(Math.round(x), 2, 92);
        const nextY = clamp(Math.round(y), 2, 94);
        if (nextX !== note.x || nextY !== note.y) {
          note.x = nextX;
          note.y = nextY;
          changed = true;
        }

        let rotation = Number(note.rotation);
        if (!Number.isFinite(rotation)) {
          rotation = fallback.rotation;
          changed = true;
        }
        const nextRotation = clamp(Math.round(rotation), -8, 8);
        if (nextRotation !== note.rotation) {
          note.rotation = nextRotation;
          changed = true;
        }

        if (!note.date) {
          note.date = new Date().toISOString();
          changed = true;
        }

        if (changed) updates[String(note.id)] = JSON.stringify(note);
        publicNotes.push(sanitizeNoteForPublic(note));
      });

      await saveNotesBatch(updates);

      return Response.json(
        { success: true, messages: publicNotes },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (request.method !== "POST") {
      return Response.json(
        { success: false, error: "Method not allowed" },
        { status: 405 },
      );
    }

    await ensureMigration();

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { success: false, error: "Invalid request body" },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object") {
      return Response.json(
        { success: false, error: "Invalid request body" },
        { status: 400 },
      );
    }

    const ip = getClientIp(request);
    const actor = await hashKey(ip);
    const subnet = await hashKey(subnetOf(ip));

    if (body.action === "move") {
      const id = Number(body.id);
      const secret = body.secret;
      const x = Number(body.x);
      const y = Number(body.y);

      if (
        !Number.isFinite(id) ||
        !secret ||
        !Number.isFinite(x) ||
        !Number.isFinite(y)
      ) {
        return Response.json(
          { success: false, error: "Missing required fields" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      note.x = clamp(Math.round(x), 2, 92);
      note.y = clamp(Math.round(y), 2, 94);
      await saveNote(note);

      return Response.json({
        success: true,
        id,
        x: note.x,
        y: note.y,
      });
    }

    if (body.action === "like" || body.action === "unlike") {
      const id = Number(body.id);
      if (!Number.isFinite(id)) {
        return Response.json(
          { success: false, error: "Invalid note ID" },
          { status: 400 },
        );
      }

      const result =
        body.action === "like"
          ? await addLike(id, actor)
          : await removeLike(id, actor);

      if (result.error) {
        return Response.json(
          { success: false, error: result.error },
          { status: result.status || 400 },
        );
      }

      return Response.json({ success: true, likes: result.likes });
    }

    if (body.action === "delete") {
      const id = Number(body.id);
      const secret = body.secret;

      if (!Number.isFinite(id) || !secret) {
        return Response.json(
          { success: false, error: "Missing note ID or secret" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      await removeNoteRecord(id);
      return Response.json({ success: true, id });
    }

    if (body.action === "edit") {
      const id = Number(body.id);
      const secret = body.secret;
      const newText = (body.text || "").trim();
      const newColor = ALLOWED_COLORS.includes(body.color)
        ? body.color
        : "yellow";

      if (!Number.isFinite(id) || !secret) {
        return Response.json(
          { success: false, error: "Missing note ID or secret" },
          { status: 400 },
        );
      }

      if (newText.length < 2 || newText.length > 160) {
        return Response.json(
          { success: false, error: "Invalid text length" },
          { status: 400 },
        );
      }

      if (containsBannedContent("", newText) || isSpam("user", newText)) {
        return Response.json(
          { success: false, error: "Content not allowed" },
          { status: 400 },
        );
      }

      const note = await getNote(id);
      if (!note) {
        return Response.json(
          { success: false, error: "Note not found" },
          { status: 404 },
        );
      }

      if (note.secret && note.secret !== secret) {
        return Response.json(
          { success: false, error: "Unauthorized" },
          { status: 403 },
        );
      }

      note.text = newText;
      note.color = newColor;
      note.editedAt = new Date().toISOString();

      await saveNote(note);

      return Response.json({
        success: true,
        message: sanitizeNoteForPublic(note),
      });
    }

    if (
      body.honeypot ||
      looksLikeToken(body.name) ||
      looksLikeToken(body.text)
    ) {
      return trollResponse(400, request.url);
    }

    if (
      isSpam(body.name, body.text) ||
      containsBannedContent(body.name, body.text)
    ) {
      return Response.json(
        { success: false, error: "Content not allowed" },
        { status: 400 },
      );
    }

    if (!(await verifyTurnstile(body.turnstileToken, ip, "guestbook"))) {
      return trollResponse(403, request.url);
    }

    if (!(await takePostSlot(actor))) {
      return Response.json(
        {
          success: false,
          error: "Please wait before posting again",
        },
        { status: 429 },
      );
    }

    if (!(await takeSubnetSlot(subnet))) {
      return trollResponse(429, request.url);
    }

    const normalizedText = body.text.trim().toLowerCase().replace(/\s+/g, " ");
    if (normalizedText.length >= 12) {
      const textHash = await hashKey(normalizedText);
      if (!(await claimUniqueText(`guestbook:text:${textHash}`))) {
        return trollResponse(429, request.url);
      }
    }

    const id = await nextNoteId();

    const noteSecret =
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)))
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
    const color = ALLOWED_COLORS.includes(body.color) ? body.color : "yellow";
    const x = clamp(
      Number.isFinite(Number(body.x))
        ? Math.round(Number(body.x))
        : Math.floor(Math.random() * 60) + 6,
      2,
      70,
    );
    const y = clamp(
      Number.isFinite(Number(body.y))
        ? Math.round(Number(body.y))
        : Math.floor(Math.random() * 50) + 8,
      2,
      66,
    );
    const rotation = clamp(
      Number.isFinite(Number(body.rotation))
        ? Math.round(Number(body.rotation))
        : Math.floor(Math.random() * 10) - 5,
      -8,
      8,
    );

    const newNote = {
      id,
      name: body.name.trim(),
      text: body.text.trim(),
      color,
      x,
      y,
      rotation,
      date: new Date().toISOString(),
      likes: 0,
      secret: noteSecret,
    };

    await createNoteRecord(newNote);

    return Response.json(
      {
        success: true,
        message: sanitizeNoteForPublic(newNote),
        secret: noteSecret,
      },
      { status: 201 },
    );
  } catch {
    return Response.json(
      { success: false, error: "Unable to save note" },
      { status: 500 },
    );
  }
}
