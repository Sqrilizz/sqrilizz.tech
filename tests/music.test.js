import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  LYRIC_LEAD_SECONDS,
  lyricStateAt,
  parseSyncedLyrics,
  pickTrack,
} from "../src/lib/music.js";

const RAW = `[ar:Artist]
[00:02.72] Sayonara boy
[00:07.18] 
[00:11.94] Second line
[00:15.78] <00:15.78>Third line
`;

describe("synced lyrics", () => {
  test("parses lines and keeps blank entries as end boundaries", () => {
    const lines = parseSyncedLyrics(RAW);
    assert.deepEqual(lines, [
      { t: 2.72, end: 7.18, text: "Sayonara boy" },
      { t: 11.94, end: 15.78, text: "Second line" },
      { t: 15.78, end: null, text: "Third line" },
    ]);
  });

  test("tracks the active line and fill progress", () => {
    const lines = parseSyncedLyrics(RAW);
    const start = 1_000_000;
    const at = (seconds) => start + seconds * 1000;

    assert.deepEqual(lyricStateAt(lines, start, at(2)), {
      index: -1,
      line: null,
      progress: 0,
      wordIndex: -1,
      wordProgress: 0,
    });

    const early = lyricStateAt(lines, start, at(3));
    assert.equal(early.index, 0);
    assert.equal(early.line.text, "Sayonara boy");
    assert.ok(early.progress > 0 && early.progress < 0.2);

    const gap = lyricStateAt(lines, start, at(8));
    assert.equal(gap.index, 0);
    assert.equal(gap.progress, 1);

    const second = lyricStateAt(lines, start, at(12));
    assert.equal(second.index, 1);
    assert.equal(second.line.text, "Second line");
    assert.ok(second.progress > 0 && second.progress < 0.1);

    const last = lyricStateAt(lines, start, at(16), at(180));
    assert.equal(last.index, 2);
    assert.equal(last.line.text, "Third line");
    assert.ok(last.progress > 0 && last.progress < 0.02);
  });

  test("uses the lyric lead offset consistently", () => {
    const lines = [{ t: 0, end: 4, text: "line" }];
    const start = 1_000_000;
    const state = lyricStateAt(lines, start, start + 1000, start + 180_000);
    assert.equal(state.index, 0);
    assert.ok(Math.abs(state.progress - (1 + LYRIC_LEAD_SECONDS) / 4) < 0.0001);
  });

  test("tracks exact word timings when a provider returns them", () => {
    const lines = [
      {
        t: 10,
        end: 12,
        text: "Look at the stars",
        words: [
          { text: "Look", start: 10, end: 10.5 },
          { text: "at", start: 10.5, end: 10.8 },
          { text: "the", start: 10.8, end: 11.1 },
          { text: "stars", start: 11.1, end: 12 },
        ],
      },
    ];
    const start = 1_000_000;
    const stateAt = (seconds) =>
      lyricStateAt(lines, start, start + seconds * 1000);

    const first = stateAt(10.25);
    assert.equal(first.index, 0);
    assert.equal(first.wordIndex, 0);
    assert.ok(first.wordProgress > 0.75 && first.wordProgress < 0.85);

    const third = stateAt(10.9);
    assert.equal(third.wordIndex, 2);
    assert.ok(third.wordProgress > 0.8 && third.wordProgress < 0.9);

    const done = stateAt(12.5);
    assert.equal(done.wordIndex, 3);
    assert.equal(done.wordProgress, 1);
  });

  test("pickTrack keeps the track end timestamp", () => {
    const spotifyTrack = pickTrack({
      listening_to_spotify: true,
      spotify: {
        song: "Song",
        artist: "Artist",
        timestamps: { start: 1000, end: 181000 },
      },
    });
    assert.equal(spotifyTrack.end, 181000);

    const youtubeTrack = pickTrack({
      activities: [
        {
          name: "YouTube Music",
          details: "Рваные джинсы",
          state: "Элджей",
          timestamps: { start: 2000, end: 182000 },
        },
      ],
    });
    assert.equal(youtubeTrack.song, "Рваные джинсы");
    assert.equal(youtubeTrack.artist, "Элджей");
    assert.equal(youtubeTrack.end, 182000);
  });
});
