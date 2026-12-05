import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";

describe("CSV", () => {
  it("maskiert Trennzeichen, Anführungszeichen und Zeilenumbrüche", () => {
    expect(csvCell('Müller; "Söhne"')).toBe('"Müller; ""Söhne"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(10001)).toBe("10001");
  });

  it("entschärft Formeln", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+49 221 123")).toBe("'+49 221 123");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("beginnt mit BOM und nutzt CRLF", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["1", "2"],
      ]),
    ).toBe("﻿a;b\r\n1;2\r\n");
  });
});
