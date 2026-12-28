import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { arrival } from '../Arrival'
import { heightAt, waterLevelAt } from '../world/heightfield'
import { rainUniforms } from '../world/rain'
import { NOT_REFLECTED } from '../world/mirror'
import { player } from './playerState'
import { flames, jetUniforms, sparks, thrust } from './thrust'

const was = new THREE.Vector3(), moving = new THREE.Vector3(), now = new THREE.Vector3()

// Drawn from the robot's middle joint, so the flames swing and tilt with him. Mounted after the clips have run.
export default function Thrusters({ scene }) {
  const parts = useMemo(() => ({ flames: flames(), sparks: sparks() }), [])
  const bones = useMemo(() => ({ root: scene.getObjectByName('root'), throttle: scene.getObjectByName('thrust') }), [scene])
  const meshes = useMemo(() => {
    const fire = new THREE.Mesh(...parts.flames), specks = new THREE.Points(parts.sparks.geometry, parts.sparks.material)
    fire.renderOrder = 3; specks.renderOrder = 4
    for (const m of [fire, specks]) { m.frustumCulled = false; m.layers.set(NOT_REFLECTED) }
    return { fire, specks }
  }, [parts])
  useEffect(() => {
    bones.root.add(meshes.fire)
    return () => { bones.root.remove(meshes.fire); [...parts.flames, parts.sparks.geometry, parts.sparks.material].forEach((p) => p.dispose()) }
  }, [bones, meshes, parts])

  useFrame(({ gl, camera: eye }, rawDt) => {
    const dt = Math.min(Math.max(rawDt, 0), 0.05)
    // The clips say how hard he's pushing. Flames answer quickly, and die back a little slower.
    const wants = player.sleeping ? 0 : arrival.active ? 1 + arrival.boost : bones.throttle.scale.y
    const jumped = wants > thrust.power + 0.45 && !arrival.active && player.anim === 'jump'
    thrust.power += (wants - thrust.power) * (1 - Math.exp(-dt * (wants > thrust.power ? 14 : 7)))
    now.copy(player.position).add(arrival.active ? arrival.offset : { x: 0, y: 0, z: 0 })
    if (dt > 0) moving.lerp(was.subVectors(now, was).divideScalar(dt).clampLength(0, 12), 1 - Math.exp(-dt * 9))
    was.copy(now)
    bones.root.updateWorldMatrix(true, false)
    bones.root.localToWorld(thrust.nozzle.set(0, -0.578, 0))
    thrust.floor = Math.max(heightAt(now.x, now.z), waterLevelAt(now.x, now.z), Math.min(player.position.y, now.y)) + player.raise
    if (player.anim === 'jump') thrust.floor = Math.max(heightAt(now.x, now.z), waterLevelAt(now.x, now.z)) + player.raise

    rainUniforms.uHim.value.set(now.x, now.y + player.raise, now.z, player.indoors ? 0 : thrust.power * (1 - THREE.MathUtils.smoothstep(now.y - heightAt(now.x, now.z), 0.4, 1.6)))
    jetUniforms.uPower.value = thrust.power
    jetUniforms.uFloor.value = thrust.floor
    jetUniforms.uDrag.value.copy(moving).multiplyScalar(-0.055)
    meshes.fire.visible = thrust.power > 0.03
    parts.sparks.uniforms.uPixels.value = gl.domElement.height * 0.5 * eye.projectionMatrix.elements[5]
    if (jumped) parts.sparks.burst(thrust.nozzle, moving, 10)
    parts.sparks.step(dt, thrust.nozzle, moving, player.indoors ? 0 : thrust.power, thrust.floor)
  })
  return <primitive object={meshes.specks} />
}
