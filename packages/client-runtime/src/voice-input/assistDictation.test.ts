import { describe, expect, it } from "vite-plus/test";

import { createAssistDictationRequest, type AssistDictationReadiness } from "./assistDictation.ts";

const READY: AssistDictationReadiness = { appActive: true, canStart: true, busy: false };

describe("assist dictation request", () => {
  it("starts one dictation per gesture", () => {
    const request = createAssistDictationRequest();
    expect(request.claim(READY)).toBe(false);
    request.request();
    request.request();
    expect(request.claim(READY)).toBe(true);
    expect(request.claim(READY)).toBe(false);
  });

  it.each<[string, Partial<AssistDictationReadiness>]>([
    ["the app is not active", { appActive: false }],
    ["voice input is not ready", { canStart: false }],
  ])("waits while %s", (_, blocked) => {
    const request = createAssistDictationRequest();
    request.request();
    expect(request.claim({ ...READY, ...blocked })).toBe(false);
    expect(request.claim(READY)).toBe(true);
  });

  it("expires ten seconds after the latest gesture", () => {
    let time = 0;
    const request = createAssistDictationRequest(() => time);
    request.request();
    time = 8_000;
    request.request();
    time = 18_000;
    expect(request.claim({ ...READY, canStart: false })).toBe(false);
    expect(request.isPending()).toBe(true);
    time = 18_001;
    expect(request.claim(READY)).toBe(false);
    expect(request.isPending()).toBe(false);
  });

  it("leaves a running dictation alone and drops the request", () => {
    const request = createAssistDictationRequest();
    request.request();
    expect(request.claim({ ...READY, busy: true })).toBe(false);
    expect(request.claim(READY)).toBe(false);
  });

  it("drops the request once navigation leaves the new-thread screens", () => {
    const request = createAssistDictationRequest();
    request.request();
    request.observeNavigation(true);
    expect(request.isPending()).toBe(true);
    request.observeNavigation(false);
    request.observeNavigation(true);
    expect(request.claim(READY)).toBe(false);
  });
});
