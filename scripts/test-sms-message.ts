 import assert from "node:assert/strict";

import {
  buildSecretSantaMessage,
  countGsm7Units,
  countUnicodeUnits,
  calculateSmsSegments,
  detectSmsEncoding,
  isGsm7Compatible,
} from "../lib/sms/message";

let passed = 0;
let failed = 0;

// ==================================================
// TEST RUNNER
// ==================================================

function test(
  name: string,
  execute: () => void
): void {
  try {
    execute();

    passed++;

    console.log(`[PASSED] ${name}`);
  } catch (error) {
    failed++;

    console.error(`[FAILED] ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

// ==================================================
// TEST SUITE
// ==================================================

function main(): void {
  console.log(
    "\n=== SMS MESSAGE V2 TEST SUITE ===\n"
  );

  // ================================================
  // ORIGINAL FUNCTIONAL TESTS
  // ================================================

  test("T01 - Personalized message", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Joao Silva",
    });

    assert.equal(
      result.body,
      "Ola, Maria! Seu amigo secreto e: Joao Silva. " +
        "Guarde o segredo! Meu Amigo Secreto."
    );
  });

  test("T02 - Recipient first name", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria Clara Santos",
      secretFriendName: "Joao Silva",
    });

    assert.ok(
      result.body.startsWith("Ola, Maria!")
    );

    assert.ok(
      !result.body.includes("Maria Clara Santos")
    );
  });

  test("T03 - Full secret friend name", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Joao Pedro da Silva",
    });

    assert.ok(
      result.body.includes(
        "Seu amigo secreto e: Joao Pedro da Silva."
      )
    );
  });

  test("T04 - Accent normalization", () => {
    const result = buildSecretSantaMessage({
      recipientName: "J\u00FAlia",
      secretFriendName: "Jo\u00E3o Gon\u00E7alves",
    });

    assert.ok(
      result.body.includes("Ola, Julia!")
    );

    assert.ok(
      result.body.includes("Joao Goncalves")
    );

    assert.ok(
      !result.body.includes("Jo\u00E3o")
    );

    assert.equal(result.encoding, "GSM-7");
  });

  test("T05 - Whitespace normalization", () => {
    const result = buildSecretSantaMessage({
      recipientName: "  Maria   Clara  ",
      secretFriendName: "  Joao   da \n Silva  ",
    });

    assert.ok(
      result.body.startsWith("Ola, Maria!")
    );

    assert.ok(
      result.body.includes("Joao da Silva.")
    );

    assert.ok(!result.body.includes("  "));
    assert.ok(!result.body.includes("\n"));
  });

  test("T06 - Empty recipient rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "",
          secretFriendName: "Joao",
        }),
      {
        message: "INVALID_SMS_PARTICIPANT_NAME",
      }
    );
  });

  test("T07 - Empty secret friend rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "Maria",
          secretFriendName: "   ",
        }),
      {
        message: "INVALID_SMS_PARTICIPANT_NAME",
      }
    );
  });

  test("T08 - Short name rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "A",
          secretFriendName: "Joao",
        }),
      {
        message: "INVALID_SMS_PARTICIPANT_NAME",
      }
    );
  });

  test("T09 - Oversized name rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "Maria",
          secretFriendName: "A".repeat(101),
        }),
      {
        message: "INVALID_SMS_PARTICIPANT_NAME",
      }
    );
  });

  test("T10 - Maximum name length accepted", () => {
    const name = "A".repeat(100);

    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: name,
    });

    assert.ok(result.body.includes(name));
    assert.ok(result.segments >= 2);
  });

  // ================================================
  // UPDATED UNICODE BEHAVIOR
  // ================================================

  test("T11 - Emoji supported through Unicode", () => {
    const name = "Joao \u{1F381}";

    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: name,
    });

    assert.equal(result.encoding, "Unicode");
    assert.ok(result.body.includes(name));
  });

  test("T12 - International name supported", () => {
    const name = "\u674E\u660E";

    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: name,
    });

    assert.equal(result.encoding, "Unicode");
    assert.ok(result.body.includes(name));
  });

  // ================================================
  // GSM-7 REGRESSION
  // ================================================

  test("T13 - Basic GSM-7 units", () => {
    assert.equal(countGsm7Units("ABC123"), 6);
  });

  test("T14 - Extended GSM-7 units", () => {
    assert.equal(
      countGsm7Units("^{}\\[~]|\u20AC"),
      18
    );
  });

  test("T15 - Empty message segments", () => {
    assert.equal(calculateSmsSegments(""), 0);
  });

  test("T16 - 160 units equal one segment", () => {
    assert.equal(
      calculateSmsSegments("A".repeat(160)),
      1
    );
  });

  test("T17 - 161 units equal two segments", () => {
    assert.equal(
      calculateSmsSegments("A".repeat(161)),
      2
    );
  });

  test("T18 - 306 units equal two segments", () => {
    assert.equal(
      calculateSmsSegments("A".repeat(306)),
      2
    );
  });

  test("T19 - 307 units equal three segments", () => {
    assert.equal(
      calculateSmsSegments("A".repeat(307)),
      3
    );
  });

  test("T20 - Extended character boundaries", () => {
    assert.equal(
      calculateSmsSegments("^".repeat(80)),
      1
    );

    assert.equal(
      calculateSmsSegments("^".repeat(81)),
      2
    );

    assert.equal(
      calculateSmsSegments("^".repeat(152)),
      2
    );

    assert.equal(
      calculateSmsSegments("^".repeat(153)),
      3
    );
  });

  test("T21 - Message metadata consistency", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Joao Silva",
    });

    assert.equal(result.encoding, "GSM-7");

    assert.equal(
      result.characters,
      Array.from(result.body).length
    );

    assert.equal(
      result.segments,
      calculateSmsSegments(result.body)
    );
  });

  test("T22 - Deterministic message generation", () => {
    const input = {
      recipientName: "Maria",
      secretFriendName: "Joao Silva",
    };

    assert.deepEqual(
      buildSecretSantaMessage(input),
      buildSecretSantaMessage(input)
    );
  });

  // ================================================
  // NEW UNICODE TESTS
  // ================================================

  test("T23 - Smart apostrophe normalization", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Ana D\u2019\u00C1vila",
    });

    assert.equal(result.encoding, "GSM-7");

    assert.ok(
      result.body.includes("Ana D'Avila")
    );
  });

  test("T24 - Unicode dash normalization", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Ana \u2013 Beatriz",
    });

    assert.equal(result.encoding, "GSM-7");

    assert.ok(
      result.body.includes("Ana - Beatriz")
    );
  });

  test("T25 - Smart quote normalization", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "Ana \u201CLu\u201D",
    });

    assert.equal(result.encoding, "GSM-7");

    assert.ok(
      result.body.includes('Ana "Lu"')
    );
  });

  test("T26 - Cyrillic name preserved", () => {
    const name = "\u041C\u0430\u0440\u0438\u044F";

    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: name,
    });

    assert.equal(result.encoding, "Unicode");
    assert.ok(result.body.includes(name));
  });

  test("T27 - GSM encoding detection", () => {
    assert.equal(
      detectSmsEncoding("Maria Silva"),
      "GSM-7"
    );

    assert.equal(
      isGsm7Compatible("Maria Silva"),
      true
    );
  });

  test("T28 - Unicode encoding detection", () => {
    const value = "\u674E\u660E";

    assert.equal(
      detectSmsEncoding(value),
      "Unicode"
    );

    assert.equal(
      isGsm7Compatible(value),
      false
    );
  });

  test("T29 - Unicode BMP unit count", () => {
    assert.equal(
      countUnicodeUnits("\u674E\u660E"),
      2
    );
  });

  test("T30 - Emoji UTF-16 unit count", () => {
    assert.equal(
      countUnicodeUnits("\u{1F381}"),
      2
    );
  });

  test("T31 - Unicode 70 units", () => {
    assert.equal(
      calculateSmsSegments("\u674E".repeat(70)),
      1
    );
  });

  test("T32 - Unicode 71 units", () => {
    assert.equal(
      calculateSmsSegments("\u674E".repeat(71)),
      2
    );
  });

  test("T33 - Unicode 134 units", () => {
    assert.equal(
      calculateSmsSegments("\u674E".repeat(134)),
      2
    );
  });

  test("T34 - Unicode 135 units", () => {
    assert.equal(
      calculateSmsSegments("\u674E".repeat(135)),
      3
    );
  });

  test("T35 - Emoji segment boundaries", () => {
    const emoji = "\u{1F381}";

    assert.equal(
      calculateSmsSegments(emoji.repeat(35)),
      1
    );

    assert.equal(
      calculateSmsSegments(emoji.repeat(36)),
      2
    );

    assert.equal(
      calculateSmsSegments(emoji.repeat(66)),
      2
    );

    assert.equal(
      calculateSmsSegments(emoji.repeat(67)),
      3
    );
  });

  test("T36 - Unicode metadata consistency", () => {
    const result = buildSecretSantaMessage({
      recipientName: "Maria",
      secretFriendName: "\u674E\u660E \u{1F381}",
    });

    assert.equal(result.encoding, "Unicode");

    assert.equal(
      result.characters,
      Array.from(result.body).length
    );

    assert.equal(
      result.segments,
      calculateSmsSegments(result.body)
    );
  });

  test("T37 - Control character rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "Maria",
          secretFriendName: "Joao\u0000Silva",
        }),
      {
        message: "UNSUPPORTED_SMS_CHARACTER",
      }
    );
  });

  test("T38 - Unpaired surrogate rejected", () => {
    assert.throws(
      () =>
        buildSecretSantaMessage({
          recipientName: "Maria",
          secretFriendName: "Joao\uD800",
        }),
      {
        message: "UNSUPPORTED_SMS_CHARACTER",
      }
    );
  });

  test("T39 - Strict GSM counter rejects Unicode", () => {
    assert.throws(
      () => countGsm7Units("\u674E"),
      {
        message: "UNSUPPORTED_SMS_CHARACTER",
      }
    );
  });

  test("T40 - Unicode recipient supported", () => {
    const name = "\u674E\u660E";

    const result = buildSecretSantaMessage({
      recipientName: name,
      secretFriendName: "Maria Silva",
    });

    assert.equal(result.encoding, "Unicode");

    assert.ok(
      result.body.startsWith(`Ola, ${name}!`)
    );
  });

  // ================================================
  // SUMMARY
  // ================================================

  console.log(
    "\n=== MESSAGE V2 TEST SUMMARY ===\n"
  );

  console.table({
    total: passed + failed,
    passed,
    failed,
    realSmsSent: 0,
  });

  if (failed > 0) {
    console.error("SMS MESSAGE V2: FAILED");

    process.exitCode = 1;

    return;
  }

  console.log("SMS MESSAGE V2: PASSED");
}

main();