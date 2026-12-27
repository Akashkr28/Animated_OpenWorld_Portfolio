import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { NOT_REFLECTED } from '../../world/mirror'
import { snow } from '../cabin/materials'
import { boulder } from '../Yard'
import { buildColumns, fallsBoulders, ledgeSnow, placeCliff, shoulders, slab, SLABS } from './cliffShape'
import { foot } from './place'
import { cliffMaterial, columnIce } from './rock'
import { mistCards, mistMaterial, pixels, sheetGeometry, sheetMaterial, SHEETS, sprayMaterial, sprayPoints } from './water'

const color = new THREE.Color()
function Blocks({ geometry, items, material, ...rest }) {
  const mesh = useRef()
  useLayoutEffect(() => {
    items.forEach((q, i) => {
      mesh.current.setMatrixAt(i, q.matrix ?? q)
      if (q.tone) mesh.current.setColorAt(i, color.setScalar(q.tone))
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere() // so it's skipped when out of sight
  }, [items])
  return <instancedMesh ref={mesh} args={[geometry, material, items.length]} receiveShadow {...rest} />
}

export default function Falls() {
  const winter = useRef(), moving = useRef()
  const parts = useMemo(() => {
    const { slabs, snow: ledges, ledges: edges } = placeCliff()
    slabs[1].push(...shoulders())
    return {
      slabs, ledges, stones: fallsBoulders(),
      blocks: Array.from({ length: SLABS }, (_, i) => slab(31 + i * 17)), rock: boulder(58, 3), cap: ledgeSnow(), ice: buildColumns(edges),
      sheets: SHEETS.map(sheetGeometry), spray: sprayPoints(), mist: mistCards(),
    }
  }, [])
  useEffect(() => () => [...parts.blocks, ...parts.sheets, parts.rock, parts.cap, parts.ice, parts.spray, parts.mist].forEach((g) => g.dispose()), [parts])
  useFrame(({ gl, camera }) => {
    winter.current.visible = env.seasonMix.winter > 0.02
    // From far across the island the drops and mist are too small to see.
    const far = Math.hypot(camera.position.x - foot.x, camera.position.z - foot.z)
    moving.current.visible = far < 130
    pixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
  })
  return (
    <>
      {parts.blocks.map((geometry, i) => <Blocks key={i} geometry={geometry} items={parts.slabs[i]} material={cliffMaterial} castShadow />)}
      <Blocks geometry={parts.rock} items={parts.stones} material={cliffMaterial} castShadow />
      <group ref={winter}>
        <Blocks geometry={parts.cap} items={parts.ledges} material={snow} />
        <mesh geometry={parts.ice} material={columnIce} receiveShadow />
      </group>
      {parts.sheets.map((geometry, i) => <mesh key={i} geometry={geometry} material={sheetMaterial} renderOrder={1 + i} />)}
      <group ref={moving}>
        <points geometry={parts.spray} material={sprayMaterial} renderOrder={6} frustumCulled={false} layers={NOT_REFLECTED} />
        <mesh geometry={parts.mist} material={mistMaterial} renderOrder={7} frustumCulled={false} layers={NOT_REFLECTED} />
      </group>
    </>
  )
}
