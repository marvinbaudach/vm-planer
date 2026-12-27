import { isIP } from "node:net";

const IPV4_PARTS = 4;
const IPV6_HEXTETS = 8;
const HEX = 16;
const BYTE = 256;

/** Host names that never lead to a public server. */
const LOCAL_SUFFIXES: readonly string[] = [".localhost", ".local", ".internal"];

/**
 * A host name that is an IP literal (IPv4, or IPv6 in brackets), `localhost`,
 * or ends in `.localhost`, `.local` or `.internal`. `hostname` is `URL.hostname`.
 */
export function isLocalOrLiteralHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || isIP(host) !== 0) return true;
  return (
    host === "localhost" ||
    LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))
  );
}

function ipv4Octets(address: string): readonly number[] | undefined {
  const octets = address.split(".").map(Number);
  return octets.length === IPV4_PARTS &&
    octets.every((n) => Number.isInteger(n) && n >= 0 && n < BYTE)
    ? octets
    : undefined;
}

function isNonPublicIPv4(octets: readonly number[]): boolean {
  const [a = 0, b = 0, c = 0] = octets;
  return (
    a === 0 || // 0.0.0.0/8, unspecified
    a === 10 ||
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10, carrier-grade NAT
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24, IETF protocol assignments
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15, benchmarking
    a >= 224 // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved, with 255.255.255.255
  );
}

/** Eight 16-bit groups of an IPv6 address, or undefined when it is malformed. */
function ipv6Hextets(address: string): readonly number[] | undefined {
  const bare = address.split("%")[0] ?? address; // drop a zone id
  const halves = bare.split("::");
  if (halves.length > 2) return undefined;
  const parse = (text: string): number[] | undefined => {
    if (text === "") return [];
    const groups = text.split(":");
    const out: number[] = [];
    for (const [index, group] of groups.entries()) {
      if (group.includes(".")) {
        // An embedded IPv4 address takes the place of the last two groups.
        const octets =
          index === groups.length - 1 ? ipv4Octets(group) : undefined;
        if (octets === undefined) return undefined;
        out.push(
          (octets[0] ?? 0) * BYTE + (octets[1] ?? 0),
          (octets[2] ?? 0) * BYTE + (octets[3] ?? 0),
        );
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(group)) return undefined;
        out.push(Number.parseInt(group, HEX));
      }
    }
    return out;
  };
  const head = parse(halves[0] ?? "");
  const tail = parse(halves[1] ?? "");
  if (head === undefined || tail === undefined) return undefined;
  if (halves.length === 1) {
    return head.length === IPV6_HEXTETS ? head : undefined;
  }
  const fill = IPV6_HEXTETS - head.length - tail.length;
  if (fill < 1) return undefined;
  return [...head, ...Array.from({ length: fill }, () => 0), ...tail];
}

/** The IPv4 address held by the two hextets starting at `index`. */
function ipv4At(hextets: readonly number[], index: number): readonly number[] {
  const high = hextets[index] ?? 0;
  const low = hextets[index + 1] ?? 0;
  return [high >> 8, high & 0xff, low >> 8, low & 0xff];
}

/**
 * True for an address an image must never be moved to or fetched from:
 * loopback, private (10/8, 172.16/12, 192.168/16), carrier-grade NAT
 * (100.64/10), link-local (169.254/16, fe80::/10), site-local (fec0::/10),
 * unique-local (fc00::/7), multicast (224/4, ff00::/8), reserved (192.0.0/24,
 * 198.18/15, 240/4) and unspecified ones, and IPv6 forms that embed an IPv4
 * address of those kinds (IPv4-mapped `::ffff:a.b.c.d`, IPv4-compatible,
 * translated `::ffff:0:a.b.c.d`, 6to4 `2002::/16`, NAT64 `64:ff9b::/96`), plus
 * the local-use NAT64 prefix `64:ff9b:1::/48`. Anything that is not a valid
 * address counts as non-public: the answer is "no" when in doubt.
 */
export function isNonPublicAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) {
    const octets = ipv4Octets(address);
    return octets === undefined || isNonPublicIPv4(octets);
  }
  if (kind !== 6) return true;
  const hextets = ipv6Hextets(address);
  if (hextets === undefined) return true;
  const [h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0] = hextets;
  const upperZero = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0;
  if (upperZero && h5 === 0 && hextets[6] === 0 && hextets[7] === 0) {
    return true; // ::
  }
  if (upperZero && h5 === 0 && hextets[6] === 0 && hextets[7] === 1) {
    return true; // ::1
  }
  if ((h0 & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((h0 & 0xffc0) === 0xfec0) return true; // fec0::/10, deprecated site-local
  if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((h0 & 0xff00) === 0xff00) return true; // ff00::/8, multicast
  if (h0 === 0x64 && h1 === 0xff9b && h2 === 1) return true; // 64:ff9b:1::/48
  if (h0 === 0x2002) return isNonPublicIPv4(ipv4At(hextets, 1)); // 6to4
  const mapped = upperZero && h5 === 0xffff;
  const compatible = upperZero && h5 === 0;
  const translated =
    h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0;
  const nat64 =
    h0 === 0x64 &&
    h1 === 0xff9b &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0;
  return (
    (mapped || compatible || translated || nat64) &&
    isNonPublicIPv4(ipv4At(hextets, 6))
  );
}
