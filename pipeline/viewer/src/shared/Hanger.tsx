const WIRE_RADIUS_M = 0.0018;
const SHOULDER_HALF_WIDTH_M = 0.15;
const SHOULDER_DROP_M = 0.06;

type Props = {
  /** Height of the bar's centre line above the hook point (the garment origin). */
  hookRiseM: number;
};

function Wire({
  from,
  to,
}: {
  from: readonly [number, number];
  to: readonly [number, number];
}) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy);
  return (
    <mesh
      position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0]}
      rotation={[0, 0, Math.atan2(dy, dx) - Math.PI / 2]}
      castShadow
    >
      <cylinderGeometry args={[WIRE_RADIUS_M, WIRE_RADIUS_M, length, 8]} />
      <meshStandardMaterial color="#2b2b2e" metalness={0.8} roughness={0.4} />
    </mesh>
  );
}

/** Procedural wire hanger. Its origin is the hook point, where the garment's bounding-box top sits. */
export function Hanger({ hookRiseM }: Props) {
  return (
    <group>
      <Wire from={[0, 0]} to={[0, hookRiseM]} />
      <Wire from={[0, 0]} to={[SHOULDER_HALF_WIDTH_M, -SHOULDER_DROP_M]} />
      <Wire from={[0, 0]} to={[-SHOULDER_HALF_WIDTH_M, -SHOULDER_DROP_M]} />
    </group>
  );
}
