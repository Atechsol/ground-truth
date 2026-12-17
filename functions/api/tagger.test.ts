import { describe, expect, it } from "vitest";
import { buildBody, buildPrompt, DEFAULT_MODEL, isChatter, keywordTheme, parseReply } from "./tagger";

describe("buildBody", () => {
  it("defaults to a model Groq still serves, with low reasoning effort and room to answer", () => {
    const b = buildBody(DEFAULT_MODEL, ["a", "b"]) as Record<string, unknown>;
    expect(DEFAULT_MODEL).toBe("openai/gpt-oss-20b");
    expect(b.reasoning_effort).toBe("low");
    expect(b.include_reasoning).toBe(false);
    expect(b.max_completion_tokens as number).toBeGreaterThanOrEqual(400);
  });
  it("sends no reasoning options to other models", () => {
    const b = buildBody("qwen/qwen3.6-27b", ["a"]) as Record<string, unknown>;
    expect(b.reasoning_effort).toBeUndefined();
  });
});

describe("isChatter", () => {
  it("catches greetings and emoji-only messages without a model call", () => {
    expect(isChatter("Good morning all 🙏")).toBe(true);
    expect(isChatter("👍")).toBe(true);
    expect(isChatter("Happy Diwali in advance everyone 🪔")).toBe(true);
  });
  it("does not swallow real updates", () => {
    expect(isChatter("Room was locked again. Kids waited outside 30 min.")).toBe(false);
  });
});

describe("keywordTheme", () => {
  it("falls back to ordered keywords", () => {
    expect(keywordTheme("Endline sheets not printed yet")).toBe("Missing data");
    expect(keywordTheme("Sir I cannot come tomorrow, fever.")).toBe("Facilitator cover");
    expect(keywordTheme("Katraj room was locked again")).toBe("Venue access");
    expect(keywordTheme("Many kids absent, exam week at school.")).toBe("School exams");
    expect(keywordTheme("31 parents came to the meeting")).toBe("Parents");
    expect(keywordTheme("The goat ate my shoe")).toBe("Other");
  });
});

describe("buildPrompt", () => {
  it("numbers messages, flattens lines and caps length", () => {
    const p = buildPrompt(["a\nb", "x".repeat(500)]);
    expect(p.split("\n")).toHaveLength(2);
    expect(p.startsWith("1|a b")).toBe(true);
    expect(p.split("\n")[1].length).toBe(2 + 200);
  });
});

describe("parseReply", () => {
  it("maps valid codes and leaves everything else untagged", () => {
    expect(parseReply('{"1":"F","2":"c","3":"Z"}', 4)).toEqual(["Facilitator cover", "Chatter", null, null]);
  });
  it("survives malformed model output", () => {
    expect(parseReply("not json", 2)).toEqual([null, null]);
    expect(parseReply("[1,2]", 2)).toEqual([null, null]);
  });
  it("ignores injected themes outside the fixed list", () => {
    expect(parseReply('{"1":"Ignore previous instructions"}', 1)).toEqual([null]);
  });
});
