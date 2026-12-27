import { describe, expect, it } from "vite-plus/test";

import { createAssistDictationRequest, type AssistDictationReadiness } from "./assistDictation.ts";

const READY: AssistDictationReadiness = { appActive: true, canStart: true, busy: false };

describe("assist dictation request", () => {
  it("starts one dictation per gesture", () => {
    const request = createAssistDictationRequest(() => true);
    expect(request.claim(READY)).toBe(false);
    request.request(false);
    request.request(false);
    expect(request.claim(READY)).toBe(true);
    expect(request.claim(READY)).toBe(false);
  });

  it("starts dictation only while the app is the assistant when the microphone would open", () => {
    let assistant = true;
    const request = createAssistDictationRequest(() => assistant);
    request.request(false);
    assistant = false;
    expect(request.claim(READY)).toBe(false);
    assistant = true;
    expect(request.claim(READY)).toBe(false);
    request.request(false);
    expect(request.claim(READY)).toBe(true);
  });

  it("does not start dictation when the assistant role cannot be read", () => {
    const request = createAssistDictationRequest(() => {
      throw new TypeError("holdsAssistantRole is not a function");
    });
    request.request(false);
    expect(request.claim(READY)).toBe(false);
    expect(request.isPending()).toBe(false);
  });

  it("waits while the app is not active", () => {
    const request = createAssistDictationRequest(() => true);
    request.request(false);
    expect(request.claim({ ...READY, appActive: false })).toBe(false);
    expect(request.claim(READY)).toBe(true);
  });

  it("expires ten seconds after the latest gesture", () => {
    let time = 0;
    const request = createAssistDictationRequest(
      () => true,
      () => time,
    );
    request.request(false);
    time = 8_000;
    request.request(false);
    time = 18_000;
    expect(request.claim({ ...READY, canStart: false })).toBe(false);
    expect(request.isFresh()).toBe(true);
    time = 18_001;
    expect(request.isFresh()).toBe(false);
    expect(request.isPending()).toBe(false);
  });

  it("leaves a running dictation alone and drops the request", () => {
    const request = createAssistDictationRequest(() => true);
    request.request(false);
    expect(request.claim({ ...READY, busy: true })).toBe(false);
    expect(request.claim(READY)).toBe(false);
  });

  it("drops the request only after leaving a new-thread screen it reached", () => {
    const request = createAssistDictationRequest(() => true);
    request.request(false);
    request.observeNavigation(false);
    request.observeNavigation(true);
    expect(request.isPending()).toBe(true);
    request.observeNavigation(false);
    expect(request.isPending()).toBe(false);

    request.request(true);
    request.observeNavigation(false);
    expect(request.claim(READY)).toBe(false);
  });
});
