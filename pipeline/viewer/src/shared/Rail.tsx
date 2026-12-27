const BRACKET_INSET_M = 0.08;
const BRACKET_RADIUS_M = 0.008;

type Props = {
  lengthM: number;
  heightM: number;
  radiusM: number;
  /** Rail z and the wall z it is bracketed to. */
  z: number;
  wallZ: number;
};

/** Procedural rail: a bar with two wall brackets. */
export function Rail({ lengthM, heightM, radiusM, z, wallZ }: Props) {
  const bracketLength = Math.abs(z - wallZ);
  const bracketX = lengthM / 2 - BRACKET_INSET_M;
  return (
    <group>
      <mesh
        position={[0, heightM, z]}
        rotation={[0, 0, Math.PI / 2]}
        castShadow
      >
        <cylinderGeometry args={[radiusM, radiusM, lengthM, 24]} />
        <meshStandardMaterial color="#c9ccd1" metalness={1} roughness={0.35} />
      </mesh>
      {[-bracketX, bracketX].map((x) => (
        <mesh
          key={x}
          position={[x, heightM, (z + wallZ) / 2]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry
            args={[BRACKET_RADIUS_M, BRACKET_RADIUS_M, bracketLength, 16]}
          />
          <meshStandardMaterial
            color="#c9ccd1"
            metalness={1}
            roughness={0.35}
          />
        </mesh>
      ))}
    </group>
  );
}
