const JSON_HEADERS = { "Content-Type": "application/json" };

async function request(options = {}) {
  const response = await fetch("/api/guestbook", options);
  let data = null;

  try {
    data = await response.json();
  } catch {
    if (response.status === 403) {
      throw new Error("Verification failed");
    }
  }

  if (!response.ok || data?.success === false) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }

  return data;
}

function post(payload) {
  return request({
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
}

export function fetchNotes() {
  return request();
}

export function createNote(payload) {
  return post(payload);
}

export function editNote(payload) {
  return post({ action: "edit", ...payload });
}

export function moveNote(payload) {
  return post({ action: "move", ...payload });
}

export function deleteNote(payload) {
  return post({ action: "delete", ...payload });
}

export function likeNote(id) {
  return post({ action: "like", id });
}

export function unlikeNote(id) {
  return post({ action: "unlike", id });
}
