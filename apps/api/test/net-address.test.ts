import { describe, expect, it } from "vitest";
import {
  isLocalOrLiteralHost,
  isNonPublicAddress,
} from "../src/net/address.ts";

describe("isNonPublicAddress", () => {
  it.each([
    "0.0.0.0",
    "0.1.2.3",
    "10.0.0.1",
    "10.255.255.255",
    "127.0.0.1",
    "127.8.8.8",
    "169.254.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "::",
    "::1",
    "0:0:0:0:0:0:0:1",
    "fe80::1",
    "febf::1",
    "fe80::1%eth0",
    "fc00::1",
    "fd00:abcd::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:c0a8:0101",
    "::ffff:169.254.169.254",
    "::10.0.0.1",
    "64:ff9b::7f00:1",
    "fec0::1",
    "not an address",
    "",
  ])("%s is not public", (address) => {
    expect(isNonPublicAddress(address)).toBe(true);
  });

  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "172.15.255.255",
    "172.32.0.1",
    "169.253.0.1",
    "192.169.0.1",
    "11.0.0.1",
    "2606:2800:220:1:248:1893:25c8:1946",
    "2001:4860:4860::8888",
    "fb00::1",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
  ])("%s is public", (address) => {
    expect(isNonPublicAddress(address)).toBe(false);
  });
});

/**
 * One row per range: the last address below it, the first and last inside it
 * and the first above it (`undefined` where that neighbour is the end of the
 * space, or is itself non-public and so says nothing about the edge).
 */
describe("the range edges", () => {
  it.each([
    [
      "100.64.0.0/10",
      "100.63.255.255",
      "100.64.0.0",
      "100.127.255.255",
      "100.128.0.0",
    ],
    [
      "192.0.0.0/24",
      "191.255.255.255",
      "192.0.0.0",
      "192.0.0.255",
      "192.0.1.0",
    ],
    [
      "198.18.0.0/15",
      "198.17.255.255",
      "198.18.0.0",
      "198.19.255.255",
      "198.20.0.0",
    ],
    // 240/4 follows at once, and is non-public too: no public address above 224/4.
    [
      "224.0.0.0/4",
      "223.255.255.255",
      "224.0.0.0",
      "239.255.255.255",
      undefined,
    ],
    // Below it is 224/4, above it the space ends at 255.255.255.255.
    ["240.0.0.0/4", undefined, "240.0.0.0", "255.255.255.255", undefined],
    [
      "64:ff9b:1::/48",
      "64:ff9b:0:ffff:ffff:ffff:ffff:ffff",
      "64:ff9b:1::",
      "64:ff9b:1:ffff:ffff:ffff:ffff:ffff",
      "64:ff9b:2::",
    ],
  ] as const)(
    "%s",
    (_range, lastOutside, firstInside, lastInside, firstOutside) => {
      if (lastOutside !== undefined) {
        expect(isNonPublicAddress(lastOutside)).toBe(false);
      }
      expect(isNonPublicAddress(firstInside)).toBe(true);
      expect(isNonPublicAddress(lastInside)).toBe(true);
      if (firstOutside !== undefined) {
        expect(isNonPublicAddress(firstOutside)).toBe(false);
      }
    },
  );

  // fe80::/10, fec0::/10 and ff00::/8 are adjacent, so every edge between
  // them has a non-public neighbour; the only edges are the ones listed here.
  it.each([
    "febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff", // last of fe80::/10
    "fec0::", // first of fec0::/10
    "feff:ffff:ffff:ffff:ffff:ffff:ffff:ffff", // last of fec0::/10
    "ff00::", // first of ff00::/8
    "ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff", // last of ff00::/8, end of the space
  ])("%s is not public", (address) => {
    expect(isNonPublicAddress(address)).toBe(true);
  });

  it("unwraps the IPv4 address of a 6to4 address", () => {
    expect(isNonPublicAddress("2001:ffff:ffff:ffff:ffff:ffff:ffff:ffff")).toBe(
      false,
    );
    expect(isNonPublicAddress("2002:7f00:1::")).toBe(true);
    expect(isNonPublicAddress("2002:a00:1::")).toBe(true);
    expect(isNonPublicAddress("2002:6440:1::")).toBe(true);
    expect(isNonPublicAddress("2002:808:808::")).toBe(false);
    expect(isNonPublicAddress("2003::")).toBe(false);
  });

  it("unwraps the IPv4 address of ::ffff:0:a.b.c.d and of a mapped dotted tail", () => {
    expect(isNonPublicAddress("::ffff:0:7f00:1")).toBe(true);
    expect(isNonPublicAddress("::ffff:0:100.64.0.1")).toBe(true);
    expect(isNonPublicAddress("::ffff:0:808:808")).toBe(false);
    expect(isNonPublicAddress("::ffff:100.64.0.1")).toBe(true);
    expect(isNonPublicAddress("::ffff:224.0.0.1")).toBe(true);
    expect(isNonPublicAddress("::ffff:100.128.0.1")).toBe(false);
  });
});

describe("isLocalOrLiteralHost", () => {
  it.each([
    "localhost",
    "LOCALHOST",
    "localhost.",
    "a.localhost",
    "printer.local",
    "svc.internal",
    "1.2.3.4",
    "[::1]",
    "[2606:2800::1]",
  ])("%s is local or a literal", (host) => {
    expect(isLocalOrLiteralHost(host)).toBe(true);
  });

  it.each([
    "cdn.example",
    "localhost.example.com",
    "mylocal.com",
    "internal.example",
  ])("%s is an ordinary name", (host) => {
    expect(isLocalOrLiteralHost(host)).toBe(false);
  });
});
